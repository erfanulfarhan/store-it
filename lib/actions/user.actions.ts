"use server";

import { cookies } from "next/headers";
// Query and ID have no factory in lib/appwrite/client.ts, so this file is an
// unavoidable fourth node-appwrite import site alongside client.ts,
// scripts/setup-appwrite.ts and tests/e2e/fixtures.ts.
import { ID, Query } from "node-appwrite";
import {
  createAdminClient,
  createSessionClient,
  redeemEmailToken,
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

/**
 * True only for an Appwrite rejection (session invalid, user not found:
 * always reported as HTTP 401). A network failure or an Appwrite-side
 * outage carries no such code (or a non-numeric one from Node's own
 * networking stack), so it fails this check and is left to propagate
 * instead of being mistaken for a routine "not signed in".
 */
function isUnauthorizedRejection(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: unknown }).code === 401
  );
}

/**
 * getCurrentUser is called from plain Server Components (every page that
 * guards itself, starting with app/(root)/page.tsx), not just Server
 * Actions. Next.js only allows cookie mutation from a Server Action or
 * Route Handler, so clearing a stale cookie mid-render would otherwise
 * crash the very page trying to find out whether anyone is signed in.
 * Best effort: when it can be cleared, it is; when it can't, the caller
 * still gets null for this request, and the stale cookie is simply
 * overwritten the next time verifyOtp (a real Server Action) runs.
 */
async function clearSessionCookieIfPossible(): Promise<void> {
  try {
    (await cookies()).delete(SESSION_COOKIE);
  } catch {
    // Not a Server Action or Route Handler: nothing to do here.
  }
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

    // The client only needs to know the code was sent, never the raw
    // Appwrite account id. verifyOtp resolves it itself, from the email.
    return null;
  }
);

export const signIn = wrapAction(async ({ email }: { email: string }) => {
  const { account } = createAdminClient();
  const normalised = email.trim().toLowerCase();

  const existing = await findUserByEmail(normalised);
  if (!existing) {
    throw new Error("No account with that email. Sign up instead.");
  }

  await account.createEmailToken({
    userId: existing.accountId as string,
    email: normalised,
  });

  return null;
});

export const verifyOtp = wrapAction(
  async ({ email, otp }: { email: string; otp: string }) => {
    const normalised = email.trim().toLowerCase();
    const existing = await findUserByEmail(normalised);
    if (!existing) {
      throw new Error("Invalid or expired code.");
    }

    // Keyless on purpose: this is the one call that turns a guessed OTP
    // into a live session, so it must run through Appwrite's own abuse
    // protection instead of the unthrottled admin key.
    const sessionSecret = await redeemEmailToken({
      userId: existing.accountId as string,
      secret: otp,
    });

    (await cookies()).set(SESSION_COOKIE, sessionSecret, {
      path: "/",
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
    });

    return null;
  }
);

export async function getCurrentUser(): Promise<SlateUser | null> {
  let session;
  try {
    session = await createSessionClient();
  } catch {
    // No session cookie at all: the one legitimate "not signed in" case.
    return null;
  }

  let current;
  try {
    current = await session.account.get();
  } catch (error) {
    if (!isUnauthorizedRejection(error)) {
      // Not Appwrite saying "no": a network failure or an outage. Let it
      // surface rather than telling a signed-in user they are logged out.
      throw error;
    }
    // The cookie is set but Appwrite rejects it: expired session or the
    // underlying auth user was deleted. Genuinely signed out, so drop the
    // stale cookie instead of stranding the visitor with one that can
    // never resolve.
    await clearSessionCookieIfPossible();
    return null;
  }

  const env = appwriteEnv();
  // Session client, not admin: this filters by the caller's own
  // accountId, but reading it as the signed-in user (rather than with the
  // admin key) is the pattern later tasks will copy onto the files table,
  // where the distinction actually matters.
  const rows = await session.tables.listRows({
    databaseId: env.databaseId,
    tableId: env.usersTableId,
    queries: [Query.equal("accountId", [current.$id])],
  });

  const row = rows.rows[0];
  if (!row) {
    // The auth account is valid but its profile row is gone (deleted out
    // from under an active session). There is no identity left to serve,
    // and keeping the cookie would strand the visitor on a session that
    // can never resolve, so clear it here too.
    await clearSessionCookieIfPossible();
    return null;
  }

  return {
    id: row.$id,
    fullName: row.fullName as string,
    email: row.email as string,
    avatar: (row.avatar as string) ?? AVATAR_PLACEHOLDER,
    accountId: row.accountId as string,
  };
}

export const signOut = wrapAction(async () => {
  try {
    const { account } = await createSessionClient();
    await account.deleteSession({ sessionId: "current" });
  } catch {
    // No session, an already expired one, or a hiccup talking to
    // Appwrite: none of that changes what sign out needs to do below.
  } finally {
    (await cookies()).delete(SESSION_COOKIE);
  }
  return null;
});
