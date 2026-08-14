"use server";

import { revalidatePath } from "next/cache";
// ID and InputFile have no factory in lib/appwrite/client.ts, so this file
// is an unavoidable node-appwrite import site, same as user.actions.ts for
// ID and Query. InputFile is not re-exported from the package root in this
// SDK version, it ships from its own subpath.
import { ID } from "node-appwrite";
import { InputFile } from "node-appwrite/file";
import { createSessionClient } from "@/lib/appwrite/client";
import { appwriteEnv } from "@/lib/appwrite/env";
import { wrapAction } from "@/lib/result";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { getExtension, getFileType, isFileTooLarge, formatBytes } from "@/lib/utils";
import { MAX_FILE_SIZE_BYTES } from "@/lib/constants";

/**
 * Both the client guard (file-uploader.tsx) and this one derive their
 * limit text from formatBytes(MAX_FILE_SIZE_BYTES) rather than a hardcoded
 * literal, so the number shown to the user can never drift from the real
 * cap the bucket enforces.
 */
function tooLargeMessage(fileName: string): string {
  return `${fileName} is too large. The limit is ${formatBytes(MAX_FILE_SIZE_BYTES)}.`;
}

// rowToSlateFile (row, url) -> SlateFile is deliberately NOT defined here
// yet. uploadFile only ever returns { id }, so nothing in this task calls
// it, and this module has a top level "use server" directive: every
// *exported* function in a "use server" file is treated as a Server
// Action, which Next requires to be async, while a defined-but-unused
// module-private function trips the project's own zero-new-lint-output
// bar. Task 9 adds getFiles to this same file and defines the mapper
// there, right where its first caller lives.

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
