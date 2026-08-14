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
      // files table has rowSecurity on but its table-wide permissions are
      // still exactly read("users") + create("users"): there is
      // deliberately no table-wide update or delete, since Role.users()
      // is any signed-in user and would let anyone mutate anyone else's
      // row. Role.user() takes the Appwrite Auth user id, not the
      // users-table row id, so this is user.accountId (the id
      // getCurrentUser reads back off the users row's own accountId
      // column, which is itself the auth id createAccount received from
      // account.createEmailToken), not user.id (the users-table row's
      // own $id, which is what `owner` above points at). Row permissions
      // are additive on top of the table-wide ones, never a replacement,
      // so this cannot narrow the existing read("users") that getFiles's
      // isolation query relies on.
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
    // Session client: this is the ONLY client allowed to run the
    // isolation query below. The files table has rowSecurity off and a
    // table-wide read("users") permission, so nothing at the database
    // layer stops one signed-in user from reading every other user's
    // rows; the Query.or filter two lines down is the entire tenant
    // boundary. Using the admin client here, even for convenience or
    // debugging, would silently return every row in the table for every
    // caller. There is no "admin" or "all files" branch, ever.
    const { tables } = await createSessionClient();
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

    // Admin client, deliberately, but only for minting tokens: confirmed
    // live against the real project that a session-authenticated user's
    // role is missing the "tokens.write" scope outright, even for a file
    // that user owns ("... (role: users) missing scopes
    // [\"tokens.write\"]"). This client is never used to read the files
    // table, so it cannot widen which rows a caller can see; the
    // isolation filter above still runs entirely through the session
    // client's tables.listRows.
    const { tokens } = createAdminClient();

    // One token per file. This is the first thing to optimise if listing
    // becomes slow: batch or cache by bucketFileId.
    const files = await Promise.all(
      rows.rows.map(async (row) =>
        rowToSlateFile(
          row as unknown as Record<string, unknown>,
          await mintUrl(tokens, env, row.bucketFileId as string),
          user.accountId
        )
      )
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
 * All three actions below use the session client, never the admin client,
 * for exactly the reason getFiles's isolation comment gives above: only
 * the session client actually exercises the permission that enforces the
 * rule. Table-wide permissions on the files table are read("users") and
 * create("users") ONLY (scripts/setup-appwrite.ts); there is no
 * table-wide update or delete. Instead, rowSecurity is on and uploadFile
 * grants each row's update and delete to Role.user(accountId) for its
 * owner alone. So a session client acting for anyone else gets a 401 from
 * Appwrite itself, before this code ever runs a business rule, and a
 * session client acting for the owner succeeds. Confirmed live against
 * the real project (a throwaway probe script, not committed): the owner
 * can update and delete their own row, a different signed-in user is
 * rejected on both, and read stays table-wide and unaffected either way.
 */

export const renameFile = wrapAction(
  async ({ fileId, name }: { fileId: string; name: string }) => {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("A file needs a name.");

    const env = appwriteEnv();
    const { tables } = await createSessionClient();

    await tables.updateRow({
      databaseId: env.databaseId,
      tableId: env.filesTableId,
      rowId: fileId,
      data: { name: trimmed, extension: getExtension(trimmed) },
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
  async ({ fileId, bucketFileId }: { fileId: string; bucketFileId: string }) => {
    const env = appwriteEnv();
    const { tables, storage } = await createSessionClient();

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
    try {
      await storage.deleteFile({
        bucketId: env.bucketId,
        fileId: bucketFileId,
      });
    } catch (error) {
      console.error(
        "[deleteFile] row deleted but bucket object delete failed; orphaned bucket file",
        { bucketId: env.bucketId, fileId: bucketFileId },
        error
      );
      throw error;
    }

    revalidatePath("/", "layout");
    return null;
  }
);
