import { test as base, expect, type Page } from "@playwright/test";
import { Client, Users, TablesDB, ID, Query } from "node-appwrite";
import { readEnv } from "@/lib/appwrite/env";

const env = readEnv(process.env);

const admin = new Client()
  .setEndpoint(env.endpoint)
  .setProject(env.projectId)
  .setKey(env.apiKey);

const users = new Users(admin);
const tables = new TablesDB(admin);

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
    data: {
      fullName,
      email,
      avatar: "/assets/avatar.svg",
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
    // Cascades to that user's files rows via the owner relationship.
    await tables.deleteRow({
      databaseId: env.databaseId,
      tableId: env.usersTableId,
      rowId: row.$id,
    });
  }
  await users.delete({ userId });
}

/** Returns the OTP secret without going anywhere near an inbox. */
export async function issueOtp(userId: string): Promise<string> {
  const token = await users.createToken({ userId, length: 6, expire: 300 });
  return token.secret;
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

export const test = base.extend<{ user: TestUser; signedInPage: Page }>({
  user: async ({}, use) => {
    const user = await createTestUser();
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
