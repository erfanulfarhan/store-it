"use server";

import { cookies } from "next/headers";
// Query and ID have no factory in lib/appwrite/client.ts, so this file is an
// unavoidable fourth node-appwrite import site alongside client.ts,
// scripts/setup-appwrite.ts and tests/e2e/fixtures.ts.
import { ID, Query } from "node-appwrite";
import {
  createAdminClient,
  createSessionClient,
  SESSION_COOKIE,
} from "@/lib/appwrite/client";
import { appwriteEnv } from "@/lib/appwrite/env";
import { wrapAction } from "@/lib/result";
import type { SlateUser } from "@/types";

const AVATAR_PLACEHOLDER = "/assets/avatar.svg";

async function findUserByEmail(email: string) {
  const env = appwriteEnv();
  const { tables } = createAdminClient();
  const rows = await tables.listRows({
    databaseId: env.databaseId,
    tableId: env.usersTableId,
    queries: [Query.equal("email", [email])],
  });
  return rows.rows[0] ?? null;
}

export const createAccount = wrapAction(
  async ({ fullName, email }: { fullName: string; email: string }) => {
    const env = appwriteEnv();
    const { account, tables } = createAdminClient();
    const normalised = email.trim().toLowerCase();

    // createEmailToken creates the auth user when the email is new and
    // ignores the supplied id when it already exists.
    const token = await account.createEmailToken({
      userId: ID.unique(),
      email: normalised,
    });

    const existing = await findUserByEmail(normalised);
    if (!existing) {
      await tables.createRow({
        databaseId: env.databaseId,
        tableId: env.usersTableId,
        rowId: ID.unique(),
        data: {
          fullName: fullName.trim(),
          email: normalised,
          avatar: AVATAR_PLACEHOLDER,
          accountId: token.userId,
        },
      });
    }

    return { accountId: token.userId };
  }
);

export const signIn = wrapAction(async ({ email }: { email: string }) => {
  const { account } = createAdminClient();
  const normalised = email.trim().toLowerCase();

  const existing = await findUserByEmail(normalised);
  if (!existing) {
    throw new Error("No account with that email. Sign up instead.");
  }

  const token = await account.createEmailToken({
    userId: existing.accountId as string,
    email: normalised,
  });
  return { accountId: token.userId };
});

export const verifyOtp = wrapAction(
  async ({ accountId, otp }: { accountId: string; otp: string }) => {
    const { account } = createAdminClient();
    const session = await account.createSession({
      userId: accountId,
      secret: otp,
    });

    (await cookies()).set(SESSION_COOKIE, session.secret, {
      path: "/",
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
    });

    return null;
  }
);

export async function getCurrentUser(): Promise<SlateUser | null> {
  try {
    const env = appwriteEnv();
    const { account } = await createSessionClient();
    const { tables } = createAdminClient();

    const current = await account.get();
    const rows = await tables.listRows({
      databaseId: env.databaseId,
      tableId: env.usersTableId,
      queries: [Query.equal("accountId", [current.$id])],
    });

    const row = rows.rows[0];
    if (!row) return null;

    return {
      id: row.$id,
      fullName: row.fullName as string,
      email: row.email as string,
      avatar: (row.avatar as string) ?? AVATAR_PLACEHOLDER,
      accountId: row.accountId as string,
    };
  } catch {
    // No session, expired session, or deleted user all mean "not signed in".
    return null;
  }
}

export const signOut = wrapAction(async () => {
  try {
    const { account } = await createSessionClient();
    await account.deleteSession({ sessionId: "current" });
  } finally {
    (await cookies()).delete(SESSION_COOKIE);
  }
  return null;
});
