import { test as base, expect } from "@playwright/test";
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

export const test = base.extend<{ user: TestUser }>({
  user: async ({}, use) => {
    const user = await createTestUser();
    await use(user);
    await deleteTestUser(user.userId);
  },
});

export { expect };
