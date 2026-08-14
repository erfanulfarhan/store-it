import { test as base, expect, type Page } from "@playwright/test";
import {
  Client,
  Users,
  TablesDB,
  Storage,
  ID,
  Query,
  AppwriteException,
  Permission,
  Role,
} from "node-appwrite";
import { readEnv } from "@/lib/appwrite/env";

const env = readEnv(process.env);

const admin = new Client()
  .setEndpoint(env.endpoint)
  .setProject(env.projectId)
  .setKey(env.apiKey);

const users = new Users(admin);
const tables = new TablesDB(admin);
const storage = new Storage(admin);

export interface TestUser {
  userId: string;
  email: string;
  fullName: string;
}

/**
 * Creates both the auth user and the matching users row, because sign in
 * looks the account up by row and would otherwise reject the test user.
 */
export async function createTestUser(): Promise<TestUser> {
  const email = `slate-test-${Date.now()}@example.com`;
  const fullName = "Slate Tester";

  const user = await users.create({
    userId: ID.unique(),
    email,
    name: fullName,
  });

  await tables.createRow({
    databaseId: env.databaseId,
    tableId: env.usersTableId,
    rowId: ID.unique(),
    // Mirrors createAccount (lib/actions/user.actions.ts). The users
    // table has no table-level permissions and rowSecurity is on, and a
    // users row that grants its own user nothing makes every upload by
    // that user fail on the files table's `owner` relationship. A test
    // user created without this would not behave like a real one.
    permissions: [Permission.read(Role.user(user.$id))],
    data: {
      fullName,
      email,
      accountId: user.$id,
    },
  });

  return { userId: user.$id, email, fullName };
}

/**
 * The auth user and the users row are separate records with no relationship
 * between them, so deleting the auth user alone would leave an orphan row
 * and its unique email would block the next run.
 */
export async function deleteTestUser(userId: string): Promise<void> {
  const rows = await tables.listRows({
    databaseId: env.databaseId,
    tableId: env.usersTableId,
    queries: [Query.equal("accountId", [userId])],
  });
  for (const row of rows.rows) {
    // The owner relationship cascades: deleting this row deletes that
    // user's files rows too. But a files row only points at a bucket
    // file, it does not own its lifecycle, so the cascade leaves the
    // underlying storage object behind. Since Task 9 hasn't wired up
    // delete yet, an upload test has no other way to reach it, so it is
    // fetched and removed here, before the row (and its bucketFileId)
    // disappears, or every upload test run would leak one bucket file
    // forever.
    const fileRows = await tables.listRows({
      databaseId: env.databaseId,
      tableId: env.filesTableId,
      queries: [Query.equal("owner", [row.$id])],
    });
    for (const fileRow of fileRows.rows) {
      const bucketFileId = fileRow.bucketFileId as string | undefined;
      if (!bucketFileId) continue;
      try {
        await storage.deleteFile({ bucketId: env.bucketId, fileId: bucketFileId });
      } catch (error) {
        if (!(error instanceof AppwriteException) || error.code !== 404) {
          throw error;
        }
      }
    }

    await tables.deleteRow({
      databaseId: env.databaseId,
      tableId: env.usersTableId,
      rowId: row.$id,
    });
  }
  try {
    await users.delete({ userId });
  } catch (error) {
    // A test that exercises deleteAuthUser() itself (simulating an auth
    // user deleted out from under an active session) has already removed
    // this user by the time teardown runs here. Anything other than
    // "already gone" is a real failure and should still fail the test.
    if (!(error instanceof AppwriteException) || error.code !== 404) {
      throw error;
    }
  }
}

/** Returns the OTP secret without going anywhere near an inbox. */
export async function issueOtp(userId: string): Promise<string> {
  const token = await users.createToken({ userId, length: 6, expire: 300 });
  return token.secret;
}

/**
 * Name of the cookie Slate's own session lives in (lib/appwrite/client.ts's
 * SESSION_COOKIE). Duplicated as a literal, not imported: that module
 * starts with `import "server-only"`, which unconditionally throws when
 * required outside a Next.js server request (confirmed by reading
 * node_modules/server-only/index.js, the same reason every other client
 * factory in this file is hand rolled instead of imported from there).
 */
export const SESSION_COOKIE_NAME = "slate-session";

/**
 * Builds a TablesDB scoped to one browser's real, already-established
 * session, from the raw cookie value Playwright can read straight off
 * that browser's cookie jar. lib/appwrite/client.ts's createSessionClient
 * does exactly the same `setSession(cookieValue)` with the same cookie's
 * value; this lets a test attempt the identical mutation Slate's own
 * renameFile/deleteFile actions would perform, using a session an actual
 * sign in produced, without needing to invoke a Server Action's RSC
 * transport directly (its action id is a build-time hash, not something
 * a spec file can address).
 */
export function tablesForSession(sessionCookieValue: string): TablesDB {
  const client = new Client()
    .setEndpoint(env.endpoint)
    .setProject(env.projectId)
    .setSession(sessionCookieValue);
  return new TablesDB(client);
}

/**
 * Looks up the most recently created files-table row owned by the given
 * auth user id (SlateUser.accountId), via the admin client. Used by the
 * cross-user mutation security test to get at a row id without adding any
 * test-only DOM hook to the real UI.
 */
export async function findLatestFileRowByAccountId(
  accountId: string
): Promise<{ id: string; bucketFileId: string } | null> {
  const rows = await tables.listRows({
    databaseId: env.databaseId,
    tableId: env.filesTableId,
    queries: [
      Query.equal("accountId", [accountId]),
      Query.orderDesc("$createdAt"),
      Query.limit(1),
    ],
  });
  const row = rows.rows[0];
  if (!row) return null;
  return { id: row.$id, bucketFileId: row.bucketFileId as string };
}

/**
 * Creates a files-table row for the given test user directly via the
 * admin client (never through uploadFile), whose bucketFileId points at
 * an object that was never actually put in the bucket. Used by
 * getfiles-resilience.spec.ts to reproduce, live, a row that getFiles's
 * per-file token mint (lib/actions/file.actions.ts) will fail on (Task 10
 * review round 1, I1(b)) without needing to first exploit I1(a) or wait
 * on any other real failure mode. Row permissions still grant the owner
 * update/delete, exactly like uploadFile would, so the resulting card
 * behaves like a genuine (if broken) owned file, not a fixture-only
 * special case.
 */
export async function createOrphanFileRow(
  user: TestUser,
  name: string
): Promise<string> {
  const usersRows = await tables.listRows({
    databaseId: env.databaseId,
    tableId: env.usersTableId,
    queries: [Query.equal("accountId", [user.userId])],
  });
  const usersRow = usersRows.rows[0];
  if (!usersRow) {
    throw new Error(`createOrphanFileRow: no users row for accountId ${user.userId}`);
  }

  const row = await tables.createRow({
    databaseId: env.databaseId,
    tableId: env.filesTableId,
    rowId: ID.unique(),
    permissions: [
      Permission.update(Role.user(user.userId)),
      Permission.delete(Role.user(user.userId)),
    ],
    data: {
      name,
      type: "document",
      extension: "txt",
      size: 5,
      bucketFileId: `does-not-exist-${ID.unique()}`,
      accountId: user.userId,
      users: [],
      owner: usersRow.$id,
    },
  });
  return row.$id;
}

export interface RowMutationAttempt {
  ok: boolean;
  /** Appwrite's HTTP-style error code, e.g. 401, when ok is false. */
  errorCode?: number;
}

/**
 * Attempts the exact mutation renameFile (lib/actions/file.actions.ts)
 * performs, but through the given browser session's own cookie value
 * rather than through the Server Action itself, since a spec file cannot
 * address a Server Action's build-time action id directly. Never throws:
 * an AppwriteException is the expected shape of a "row security rejected
 * this" result, reported as { ok: false, errorCode }, so the security test
 * can assert on it directly instead of wrapping every call in try/catch
 * itself.
 */
export async function attemptRenameRow(
  sessionCookieValue: string,
  rowId: string,
  name: string
): Promise<RowMutationAttempt> {
  try {
    await tablesForSession(sessionCookieValue).updateRow({
      databaseId: env.databaseId,
      tableId: env.filesTableId,
      rowId,
      data: { name },
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof AppwriteException) {
      return { ok: false, errorCode: error.code };
    }
    throw error;
  }
}

/** The deleteFile equivalent of attemptRenameRow above. */
export async function attemptDeleteRow(
  sessionCookieValue: string,
  rowId: string
): Promise<RowMutationAttempt> {
  try {
    await tablesForSession(sessionCookieValue).deleteRow({
      databaseId: env.databaseId,
      tableId: env.filesTableId,
      rowId,
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof AppwriteException) {
      return { ok: false, errorCode: error.code };
    }
    throw error;
  }
}

/**
 * Deletes only the profile row, leaving the auth user (and any active
 * session) intact. Used to reproduce a session that outlives its own
 * profile row, e.g. an admin deleting a user record out from under a
 * visitor who is still signed in.
 */
export async function deleteUserRow(userId: string): Promise<void> {
  const rows = await tables.listRows({
    databaseId: env.databaseId,
    tableId: env.usersTableId,
    queries: [Query.equal("accountId", [userId])],
  });
  for (const row of rows.rows) {
    await tables.deleteRow({
      databaseId: env.databaseId,
      tableId: env.usersTableId,
      rowId: row.$id,
    });
  }
}

/**
 * Deletes only the auth user, leaving the profile row behind. The mirror
 * image of deleteUserRow(): reproduces a session whose underlying
 * Appwrite account has been deleted while the row Slate reads still
 * exists.
 */
export async function deleteAuthUser(userId: string): Promise<void> {
  await users.delete({ userId });
}

export const test = base.extend<{ user: TestUser; signedInPage: Page }>({
  user: async ({}, use) => {
    const user = await createTestUser();
    // This `use` is Playwright's fixture teardown helper, not the React hook.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use(user);
    await deleteTestUser(user.userId);
  },

  /**
   * Runs the real sign in flow (not a cookie shortcut) so the resulting
   * page is indistinguishable from an actual signed in visitor. Depends
   * on `user` so the two always refer to the same test account.
   */
  signedInPage: async ({ page, user }, use) => {
    await page.goto("/sign-in");
    await page.getByLabel(/email/i).fill(user.email);
    await page.getByRole("button", { name: /send code/i }).click();
    await expect(page.getByText(/enter the code/i)).toBeVisible();

    const secret = await issueOtp(user.userId);
    await page.getByRole("textbox", { name: /code/i }).fill(secret);
    await page.getByRole("button", { name: /verify/i }).click();

    await expect(page).toHaveURL("/");
    // This `use` is Playwright's fixture teardown helper, not the React hook.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use(page);
  },
});

export { expect };
