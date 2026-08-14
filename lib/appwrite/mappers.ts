// Deliberately NOT "use server". Every export in a "use server" module
// must be an async Server Action (Next.js requirement, confirmed by a
// real build failure in Task 8: "Server Actions must be async
// functions"), and rowToSlateFile is a synchronous mapper. Splitting both
// helpers out into this plain module lets file.actions.ts's getFiles
// (Task 9) and the storage summary action (Task 12) share them without
// either tripping that constraint.
//
// mintUrl takes an already-constructed tokens service as an argument
// instead of building an Appwrite client itself, so this file never
// needs `import { Tokens } from "node-appwrite"` (node-appwrite may only
// be imported in lib/appwrite/client.ts, scripts/setup-appwrite.ts,
// tests/e2e/fixtures.ts, and for ID/Query/InputFile inside action
// files). A structural interface below describes only the one method
// this module calls, so callers can pass either client's `tokens`
// getter and TypeScript still checks the shape.
import { buildFileUrl } from "@/lib/utils";
import { FILE_TOKEN_TTL_SECONDS } from "@/lib/constants";
import type { SlateFile } from "@/types";

interface TokenService {
  createFileToken(args: {
    bucketId: string;
    fileId: string;
    expire?: string;
  }): Promise<{ secret: string }>;
}

/**
 * Mints a short lived, signed URL the browser can load directly from
 * Appwrite. Deliberately never stored: a persisted URL would embed a
 * token that later expires, and the files table has no url column for
 * exactly that reason.
 *
 * Confirmed live against the real project (a throwaway verification
 * script, not committed) that this can only be minted with an API key
 * client: a session-authenticated user's role is missing the
 * "tokens.write" scope outright ("... (role: users) missing scopes
 * ([\"tokens.write\"])"), regardless of that user owning the file being
 * tokenised. So the caller here is expected to pass the tokens service
 * from createAdminClient(). Reads of the files table itself also go
 * through the admin client now (getFiles, getStorageSummary, and
 * deleteFile's getRow), because the table has no table-level read
 * grant at all: the server is the authorization boundary for reads,
 * not the database. mintUrl never touches the files table itself, so
 * it cannot widen which rows a caller can see; getFiles's own tenant
 * isolation filter (accountId or shared email) still runs, unchanged,
 * as part of that same admin-client read.
 */
export async function mintUrl(
  tokens: TokenService,
  env: { endpoint: string; projectId: string; bucketId: string },
  bucketFileId: string
): Promise<string> {
  const expire = new Date(
    Date.now() + FILE_TOKEN_TTL_SECONDS * 1000
  ).toISOString();

  const token = await tokens.createFileToken({
    bucketId: env.bucketId,
    fileId: bucketFileId,
    expire,
  });

  return buildFileUrl({
    endpoint: env.endpoint,
    projectId: env.projectId,
    bucketId: env.bucketId,
    fileId: bucketFileId,
    token: token.secret,
  });
}

/**
 * Appwrite row -> the shape the UI is allowed to see. Typed as
 * Record<string, unknown>, not `any`: this project's lint config treats
 * @typescript-eslint/no-explicit-any as an error (confirmed in Task 8),
 * so every field is cast individually instead.
 *
 * row.owner is the ManyToOne relationship column to the users table
 * (scripts/setup-appwrite.ts), but Appwrite returns it here as a bare
 * related-row id string, not an expanded nested row. The `owner` cast
 * below therefore never actually holds fullName/email, so
 * ownerName/ownerEmail have always resolved to "". Nothing in the app
 * renders either field, so this has no user-visible effect, but the
 * fields are kept for shape compatibility with SlateFile.
 *
 * viewerAccountId is the Appwrite auth user id (SlateUser.accountId) of
 * whoever is asking, i.e. the caller of getFiles, not a value read off
 * the row. It only ever produces isOwner, a display hint the UI uses to
 * hide rename/share/delete for a file the viewer was merely shared on
 * (Task 10); it grants nothing by itself, since the row's own
 * accountId/owner never change and the real gate is Appwrite's row-level
 * update/delete permission set at upload time.
 */
export function rowToSlateFile(
  row: Record<string, unknown>,
  url: string | null,
  viewerAccountId: string
): SlateFile {
  const owner = row.owner as Record<string, unknown> | null | undefined;

  return {
    id: row.$id as string,
    name: row.name as string,
    type: row.type as SlateFile["type"],
    extension: (row.extension as string) ?? "",
    size: row.size as number,
    bucketFileId: row.bucketFileId as string,
    accountId: row.accountId as string,
    users: (row.users as string[]) ?? [],
    ownerName: (owner?.fullName as string) ?? "",
    ownerEmail: (owner?.email as string) ?? "",
    createdAt: row.$createdAt as string,
    updatedAt: row.$updatedAt as string,
    url,
    isOwner: row.accountId === viewerAccountId,
  };
}
