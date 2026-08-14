"use server";

import { revalidatePath } from "next/cache";
// ID, Query and InputFile have no factory in lib/appwrite/client.ts, so
// this file is an unavoidable node-appwrite import site, same as
// user.actions.ts for ID and Query. InputFile is not re-exported from the
// package root in this SDK version, it ships from its own subpath.
import { ID, Query, Permission, Role } from "node-appwrite";
import { InputFile } from "node-appwrite/file";
import { createSessionClient, createAdminClient } from "@/lib/appwrite/client";
import { appwriteEnv } from "@/lib/appwrite/env";
import { wrapAction } from "@/lib/result";
import { getCurrentUser } from "@/lib/actions/user.actions";
import {
  getExtension,
  getFileType,
  isFileTooLarge,
  formatBytes,
  parseSort,
  sortToOrder,
  parseShareEmails,
  summariseFiles,
} from "@/lib/utils";
import { MAX_FILE_SIZE_BYTES } from "@/lib/constants";
import { mintUrl, rowToSlateFile } from "@/lib/appwrite/mappers";
import type { FileType, SortKey } from "@/types";

/**
 * Both the client guard (file-uploader.tsx) and this one derive their
 * limit text from formatBytes(MAX_FILE_SIZE_BYTES) rather than a hardcoded
 * literal, so the number shown to the user can never drift from the real
 * cap the bucket enforces.
 */
function tooLargeMessage(fileName: string): string {
  return `${fileName} is too large. The limit is ${formatBytes(MAX_FILE_SIZE_BYTES)}.`;
}

/**
 * True only for Appwrite's own "not found" rejection (always HTTP 404).
 * Duck-typed rather than `instanceof AppwriteException`, the same way
 * user.actions.ts's isUnauthorizedRejection checks for 401: AppwriteException
 * is not one of the names this file is allowed to import from node-appwrite
 * (only ID, Query, Permission, Role are). Used by deleteFile to tell "the
 * bucket object was already gone" apart from a real failure worth
 * reporting as an orphan.
 */
function isNotFoundRejection(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: unknown }).code === 404
  );
}

// rowToSlateFile and mintUrl live in lib/appwrite/mappers.ts, not here:
// this module has a top level "use server" directive, and every
// *exported* function in a "use server" file is treated as a Server
// Action, which Next requires to be async (confirmed by a real build
// failure in Task 8). rowToSlateFile is synchronous, so it cannot live in
// this file at all if it needs to be reusable (Task 12's
// getStorageSummary imports it too, same as getFiles below does).

export const uploadFile = wrapAction(async (formData: FormData) => {
  const file = formData.get("file");
  if (!(file instanceof File)) {
    throw new Error("No file received.");
  }
  // The client already checks this before any network activity; this is
  // the real guard, since a client check alone is only ever advisory.
  if (isFileTooLarge(file.size)) {
    throw new Error(tooLargeMessage(file.name));
  }

  // Not wrapped in try/catch: getCurrentUser() can throw a Next redirect
  // when the session is stale, and wrapAction re-throws that via
  // unstable_rethrow rather than reporting it as a failed action.
  const user = await getCurrentUser();
  if (!user) throw new Error("You are not signed in.");

  const env = appwriteEnv();
  // Session client, not admin: the bucket grants create only to
  // Role.users(), and uploading through the admin key here would bypass
  // that check instead of exercising it.
  const { storage, tables } = await createSessionClient();

  const buffer = Buffer.from(await file.arrayBuffer());
  const uploaded = await storage.createFile({
    bucketId: env.bucketId,
    fileId: ID.unique(),
    file: InputFile.fromBuffer(buffer, file.name),
  });

  const extension = getExtension(file.name);
  let row;
  try {
    row = await tables.createRow({
      databaseId: env.databaseId,
      tableId: env.filesTableId,
      rowId: ID.unique(),
      // Row-level permissions, granted to the OWNER only (Task 10). The
      // files table has rowSecurity on and its only table-wide
      // permission is create("users"): there is no table-wide read, and
      // no table-wide update or delete either, since Role.users() is any
      // signed-in user and a table-wide grant would let anyone read or
      // mutate anyone else's row. Role.user() takes the Appwrite Auth
      // user id, not the users-table row id, so this is user.accountId
      // (the id getCurrentUser reads back off the users row's own
      // accountId column, which is itself the auth id createAccount
      // received from account.createEmailToken), not user.id (the
      // users-table row's own $id, which is what `owner` above points
      // at). Row permissions here only ever grant update/delete to the
      // owner, never read: every read of this table (getFiles,
      // getStorageSummary, getCurrentUser, deleteFile's getRow) goes
      // through the admin client instead, with its own filter intact,
      // because the server is the authorization boundary for reads, not
      // the database. A table-wide read grant must never be added back:
      // Appwrite allows open self-signup against this project's public
      // project id, so read("users") is equivalent to read by anyone on
      // the internet, not just this app's users.
      permissions: [
        Permission.update(Role.user(user.accountId)),
        Permission.delete(Role.user(user.accountId)),
      ],
      data: {
        name: file.name,
        type: getFileType(extension),
        extension,
        size: file.size,
        bucketFileId: uploaded.$id,
        accountId: user.accountId,
        users: [],
        owner: user.id,
      },
    });
  } catch (error) {
    // The row is the only thing that makes this bucket file visible or
    // deletable anywhere in the app. If it can't be created, the file it
    // would have pointed to must not survive as an orphan nothing can
    // ever reach, so it is removed here rather than left to leak storage.
    //
    // This delete has its own try/catch, deliberately: it is a best
    // effort cleanup, not the reason the request failed. If it also
    // throws (network blip, transient 5xx, rate limit), that failure is
    // only logged, with the bucket and file id needed to find the orphan
    // later, and the ORIGINAL createRow error is what gets rethrown
    // either way. Letting the rollback's own error propagate instead
    // would report the wrong failure to the caller (masking why the
    // upload actually failed) while still leaving the orphan behind, the
    // exact bug this rollback exists to prevent.
    try {
      await storage.deleteFile({ bucketId: env.bucketId, fileId: uploaded.$id });
    } catch (cleanupError) {
      console.error(
        "[uploadFile] failed to roll back orphaned bucket file",
        { bucketId: env.bucketId, fileId: uploaded.$id },
        cleanupError
      );
    }
    throw error;
  }

  revalidatePath("/", "layout");
  return { id: row.$id };
});

export const getFiles = wrapAction(
  async (
    input: {
      types?: FileType[];
      searchText?: string;
      sort?: SortKey;
      limit?: number;
    } = {}
  ) => {
    // Not wrapped in try/catch: see the identical note on uploadFile
    // above, getCurrentUser() can throw a Next redirect that must
    // propagate, not be reported as a failed action.
    const user = await getCurrentUser();
    if (!user) throw new Error("You are not signed in.");

    const env = appwriteEnv();
    // Admin client, deliberately. The files table has NO table-level
    // read grant at all (scripts/setup-appwrite.ts), so a session client
    // cannot read it: reads happen here, on the server, behind the
    // Server Action boundary, with the Query.or filter below as the
    // entire read side of the tenant boundary.
    //
    // This inverts the "admin client only where forced" rule the earlier
    // tasks followed, and the inversion is the point. That rule existed
    // to make the database the authorization boundary. The database
    // could not be one: the only role a browser can hold on this project
    // is Role.users(), which on Appwrite Cloud means any account on the
    // project, and self-signup against the public project id is open. A
    // table-wide read("users") was therefore readable by any stranger,
    // out of band from this app entirely (proved by live attack: an
    // outsider account with no Slate account listed every row). Removing
    // that grant closes the door, and this server-side read is what
    // stays behind it.
    //
    // The filter below is now the ONLY thing separating tenants on read,
    // with nothing underneath it. It must run on every call and must
    // never be widened. There is no "admin" or "all files" branch, ever.
    // (Writes are isolated separately, and still by Appwrite itself: the
    // row-level update/delete permission uploadFile grants the owner
    // alone, exercised through the session client. See the comment above
    // renameFile/updateFileUsers/deleteFile below.)
    const { tables, tokens } = createAdminClient();
    const { field, direction } = sortToOrder(parseSort(input.sort));

    const queries = [
      // Owned by me, or shared with my email. This must run on every
      // call, including when types, searchText and sort are all absent.
      Query.or([
        Query.equal("accountId", [user.accountId]),
        Query.contains("users", [user.email]),
      ]),
      direction === "asc" ? Query.orderAsc(field) : Query.orderDesc(field),
    ];

    if (input.types?.length) {
      queries.push(Query.equal("type", input.types));
    }
    if (input.searchText) {
      queries.push(Query.search("name", input.searchText));
    }
    if (input.limit) {
      queries.push(Query.limit(input.limit));
    }

    const rows = await tables.listRows({
      databaseId: env.databaseId,
      tableId: env.filesTableId,
      queries,
    });

    // Tokens come off the same admin client the listRows above used
    // (destructured together at the top of this function). Minting has
    // always required it: confirmed live against the real project that a
    // session-authenticated user's role is missing the "tokens.write"
    // scope outright, even for a file that user owns ("... (role: users)
    // missing scopes [\"tokens.write\"]"). It stays bounded the same way
    // it always was, and that bound is what matters: every bucketFileId
    // handed to mintUrl comes from a row the filtered query above
    // already returned, never from a caller, so there is no
    // token-minting oracle.
    //
    // One token per file. This is the first thing to optimise if listing
    // becomes slow: batch or cache by bucketFileId.
    //
    // Each mint is caught individually, not left to reject the whole
    // Promise.all. Review round 1, I1(b): a row whose bucket object no
    // longer exists (the I1(a) bug above could cause this, but so could
    // any other cause) used to reject mintUrl, which rejected this
    // Promise.all, which rejected the whole getFiles call, which took
    // down the ENTIRE listing for that user, permanently: every card
    // disappeared, with no UI path left to even see the bad row in order
    // to delete it. A single unmintable file must degrade only that one
    // card (SlateFile.url: null; see rowToSlateFile and file-card.tsx /
    // file-actions.tsx for how a null url renders), never the rest of
    // the listing.
    const files = await Promise.all(
      rows.rows.map(async (row) => {
        let url: string | null = null;
        try {
          url = await mintUrl(tokens, env, row.bucketFileId as string);
        } catch (error) {
          console.error(
            "[getFiles] failed to mint a URL for a file; it will render without a usable link",
            { fileId: row.$id, bucketFileId: row.bucketFileId },
            error
          );
        }
        return rowToSlateFile(
          row as unknown as Record<string, unknown>,
          url,
          user.accountId
        );
      })
    );

    // rows.total is Appwrite's server-reported count for the whole
    // filtered query, independent of how many rows this page's
    // Query.limit actually returned. Reporting it alongside files (not
    // dropping it) is what lets a caller tell the visitor the truth when
    // there are more rows than were fetched, instead of silently
    // truncating at whatever page size the query used, which is exactly
    // what happened before this field existed: Appwrite's default page
    // size of 25 won silently whenever a caller forgot to pass a limit,
    // with nothing on screen indicating any files were missing.
    return { files, total: rows.total };
  }
);

/**
 * All three actions below use the session client, never the admin client.
 * Unlike the reads above, writes ARE enforced by Appwrite itself, and
 * only the session client actually exercises that enforcement.
 *
 * The files table's only table-wide permission is create("users")
 * (scripts/setup-appwrite.ts): no table-wide read, and no table-wide
 * update or delete. Instead rowSecurity is on and uploadFile grants each
 * row's update and delete to Role.user(accountId) for its owner alone.
 * So a session client acting for anyone else gets a 401 from Appwrite
 * before this code runs a single business rule, and a session client
 * acting for the owner succeeds. Confirmed live against the real project
 * (throwaway probe scripts, not committed): the owner can update and
 * delete their own row, a different signed-in user is rejected on both.
 * Switching any of these three to the admin client would replace a real
 * database-enforced check with no check at all, so none of them may move.
 */

export const renameFile = wrapAction(
  async ({ fileId, name }: { fileId: string; name: string }) => {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("A file needs a name.");

    const env = appwriteEnv();
    const { tables } = await createSessionClient();

    // type is derived from extension everywhere else in the app
    // (uploadFile above, lib/utils.ts's getFileType), so a rename that
    // changes the extension must recompute type alongside it, not just
    // extension on its own. Review round 1, I3: verified live that
    // updating extension without type left a renamed
    // typeprobe.txt -> typeprobe.png stuck under /documents (type
    // "document") and never showing under /images, and the inverse is
    // worse: an image renamed to a document extension keeps type
    // "image", so file-card.tsx's `file.type === "image"` check still
    // takes the <img> branch and renders a permanently broken tile.
    const extension = getExtension(trimmed);
    const type = getFileType(extension);

    await tables.updateRow({
      databaseId: env.databaseId,
      tableId: env.filesTableId,
      rowId: fileId,
      data: { name: trimmed, extension, type },
    });

    revalidatePath("/", "layout");
    return null;
  }
);

export const updateFileUsers = wrapAction(
  async ({ fileId, emails }: { fileId: string; emails: string[] }) => {
    // The share dialog already runs parseShareEmails client side and
    // blocks the submit on anything invalid (lib/utils.ts), but a Server
    // Action is a public endpoint independent of which UI called it, so
    // the same rule is re-checked here rather than trusted from the
    // caller. Re-joining and re-parsing, rather than validating each
    // entry ad hoc, keeps exactly one definition of "valid email" for
    // this feature.
    const { invalid } = parseShareEmails(emails.join(","));
    if (invalid.length) {
      throw new Error(`Not valid emails: ${invalid.join(", ")}`);
    }

    const env = appwriteEnv();
    const { tables } = await createSessionClient();

    // The full list, replacing whatever was there before, not appended
    // to it: sharing sets who has access, it does not accumulate it.
    await tables.updateRow({
      databaseId: env.databaseId,
      tableId: env.filesTableId,
      rowId: fileId,
      data: { users: emails },
    });

    revalidatePath("/", "layout");
    return null;
  }
);

export const deleteFile = wrapAction(
  async ({ fileId }: { fileId: string }) => {
    const env = appwriteEnv();
    const { tables, storage } = await createSessionClient();
    // A fourth read site, alongside getFiles, getStorageSummary and
    // getCurrentUser. The files table grants no table-level read, so the
    // session client below cannot getRow even on a row it owns
    // (verified live: 404 row_not_found, since uploadFile grants the
    // owner update and delete but not read). This lookup therefore runs
    // on the admin client. It changes nothing about who may delete
    // what: the deleteRow further down is still the session client's,
    // still enforced by Appwrite's row-level delete permission, so a
    // caller who is not the owner reads a row here and is then rejected
    // having changed nothing, and no field of it is ever returned to
    // them.
    const { tables: adminTables } = createAdminClient();

    // The bucket object to delete is read off the row itself, never
    // trusted from the caller. Review round 1, I1(a): the previous
    // signature took bucketFileId straight from the client alongside
    // fileId. Cross-tenant was already safe (another user's bucket
    // object still rejects with 401), but nothing stopped fileId and
    // bucketFileId from naming two DIFFERENT rows the same caller owns:
    // that deleted the wrong row's real bucket object while leaving the
    // targeted row's own bucketFileId dangling, and getFiles then fails
    // to mint a URL for that row forever (see the resilience fix on
    // getFiles below, which stops that from taking down the whole
    // listing, but the row itself is still permanently broken). Reading
    // bucketFileId off the row fetched by fileId closes that off
    // entirely: whatever a caller passes for anything other than fileId
    // is simply never consulted.
    const row = await adminTables.getRow({
      databaseId: env.databaseId,
      tableId: env.filesTableId,
      rowId: fileId,
    });
    const bucketFileId = row.bucketFileId as string;

    // Row first, bucket second. If the row delete itself is rejected
    // (not this row's owner, the exact case the cross-user security test
    // exercises) nothing has changed yet, so there is nothing to clean up.
    await tables.deleteRow({
      databaseId: env.databaseId,
      tableId: env.filesTableId,
      rowId: fileId,
    });

    // Past this point the row is gone, so this file can never be listed
    // or reached again. If the bucket delete below fails, the object
    // left behind is a true orphan, same shape as uploadFile's rollback
    // concern in reverse: there the row create failing left an orphaned
    // bucket object, so it deleted it and re-threw the original error;
    // here the row delete already succeeded, so cleanup is impossible and
    // this instead logs the orphan's ids for someone to find later and
    // re-throws the real failure, rather than swallowing it and reporting
    // success to a caller who would otherwise believe the file was fully
    // gone.
    //
    // A 404 here is not that case, though: it means the object was
    // already gone (a row created directly against the table rather than
    // through uploadFile, per getfiles-resilience.spec.ts's fixture, or a
    // previous delete that removed the bucket object but was interrupted
    // before this row could be removed too). There is nothing to orphan
    // and nothing to roll back, so this is the one failure that does not
    // get re-thrown: the row is correctly gone either way, and treating
    // an already-missing object as a hard failure would block the one
    // path (deleting through the UI) that gets a row stuck in that state
    // off the listing at all.
    try {
      await storage.deleteFile({
        bucketId: env.bucketId,
        fileId: bucketFileId,
      });
    } catch (error) {
      if (isNotFoundRejection(error)) {
        console.warn(
          "[deleteFile] bucket object was already gone; nothing to clean up",
          { bucketId: env.bucketId, fileId: bucketFileId }
        );
      } else {
        console.error(
          "[deleteFile] row deleted but bucket object delete failed; orphaned bucket file",
          { bucketId: env.bucketId, fileId: bucketFileId },
          error
        );
        throw error;
      }
    }

    revalidatePath("/", "layout");
    return null;
  }
);

/**
 * Powers the dashboard's storage chart and per type breakdown
 * (summariseFiles, lib/utils.ts). Deliberately filters on accountId
 * alone, not the accountId-or-shared-email Query.or getFiles above uses:
 * a user's quota counts what they OWN, not what has been shared with
 * them, so a file shared by someone else must never inflate the
 * viewer's own usage. This runs through the ADMIN client, same as
 * getFiles, because the files table has no table-level read grant at
 * all; the accountId filter below is the entire tenant boundary for
 * this query and must never be widened.
 *
 * No token is minted here. mintUrl (lib/appwrite/mappers.ts) needs the
 * admin client's tokens.write scope and exists to let the browser load a
 * file's bytes; the chart only needs size and createdAt off each row, so
 * rowToSlateFile is called with url: null rather than paying for up to
 * 5000 admin-client token mints just to immediately discard every one of
 * them.
 *
 * Query.limit(5000) is a bounded ceiling, not "no limit": passing no
 * limit at all would silently fall back to Appwrite's default page size
 * of 25, the exact bug getFiles's own LISTING_LIMIT comment (and
 * tests/e2e/getfiles-resilience.spec.ts) already had to guard against.
 * 5000 is generous enough that no real account on this project is
 * expected to hit it, but if one ever does, this now surfaces that the
 * same way getFiles does: rows.total (Appwrite's real server-side row
 * count for this accountId) is returned alongside the summary as
 * `total`, separate from the summary's own StorageSummary.total (the
 * account's storage quota, an unrelated number), so the caller can pair
 * it with `shown` via truncationNotice and render an honest notice
 * instead of a chart that silently looks complete past the ceiling. No
 * pagination added, this only makes an eventual truncation discoverable.
 */
export const getStorageSummary = wrapAction(async () => {
  // Not wrapped in try/catch: see the identical note on uploadFile above,
  // getCurrentUser() can throw a Next redirect that must propagate, not
  // be reported as a failed action.
  const user = await getCurrentUser();
  if (!user) throw new Error("You are not signed in.");

  const env = appwriteEnv();
  // Admin client, same as getFiles and for the same reason: the files
  // table has no table-level read grant, so a session client cannot read
  // it at all. The accountId filter below is the whole tenant boundary
  // for this query and must never be widened.
  const { tables } = createAdminClient();

  const rows = await tables.listRows({
    databaseId: env.databaseId,
    tableId: env.filesTableId,
    queries: [Query.equal("accountId", [user.accountId]), Query.limit(5000)],
  });

  const files = rows.rows.map((row) =>
    rowToSlateFile(row as unknown as Record<string, unknown>, null, user.accountId)
  );

  return {
    summary: summariseFiles(files),
    shown: files.length,
    total: rows.total,
  };
});
