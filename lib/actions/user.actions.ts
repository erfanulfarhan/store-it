"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
// Query and ID have no factory in lib/appwrite/client.ts, so this file is an
// unavoidable fourth node-appwrite import site alongside client.ts,
// scripts/setup-appwrite.ts and tests/e2e/fixtures.ts.
import { ID, Query, Permission, Role } from "node-appwrite";
import {
  createAdminClient,
  createSessionClient,
  redeemEmailToken,
  SESSION_COOKIE,
} from "@/lib/appwrite/client";
import { appwriteEnv } from "@/lib/appwrite/env";
import { wrapAction } from "@/lib/result";
import type { SlateUser } from "@/types";

// There is deliberately no avatar placeholder constant here any more. It
// pointed at /assets/avatar.svg, an asset that does not exist in public/,
// and nothing in the app ever rendered a user's avatar, so it was a
// broken path written into every new row and read back out of every one.
// Shipping a real placeholder image would have added an asset with no
// consumer; dropping it removes the only thing that referenced a missing
// file. The users table keeps its optional `avatar` column
// (scripts/setup-appwrite.ts) so existing rows are untouched and the
// script stays idempotent, it is simply no longer written or read.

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
 * getCurrentUser is called from a plain Server Component (the auth guard
 * in app/(root)/layout.tsx, which every route under it shares), not just
 * Server Actions, and Next.js only allows cookie mutation from a Server Action
 * or Route Handler. A stale session (rejected by Appwrite, or pointing at
 * a profile row that no longer exists) still needs its cookie cleared,
 * not just a null returned, or the visitor is stuck bouncing off a
 * cookie that can never resolve. Route Handlers ARE allowed to clear
 * cookies, so this redirects there instead of trying to clear the cookie
 * itself: /api/session/clear deletes it and then redirects on to
 * /sign-in. redirect() has a `never` return type, so every call site
 * below is unreachable after it, same as a throw.
 */
function redirectToClearSession(): never {
  redirect("/api/session/clear");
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
        // Read, for this one user, and nothing else. The users table has
        // no table-level permissions at all and rowSecurity is on
        // (scripts/setup-appwrite.ts), so without this the row is
        // readable only by the server key. That would be fine for the
        // app's own reads, which all use the admin client, but the files
        // table's `owner` column is a relationship into this table, and
        // Appwrite rejects a session client creating a files row that
        // points at a users row it cannot read: uploads fail with 401
        // AND still persist a row, so the failure is not even clean.
        // This is the narrowest grant that fixes that. It exposes the
        // user's own name and email to the user themselves, nothing
        // more: verified live that a signed-in account listing this
        // table unfiltered gets back exactly its own row, and 404s on
        // anyone else's.
        permissions: [Permission.read(Role.user(token.userId))],
        data: {
          fullName: fullName.trim(),
          email: normalised,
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

    // sameSite "lax", not "strict". Under "strict" the browser withholds
    // this cookie on every top-level navigation that originated
    // somewhere else, so a signed-in visitor arriving from an email, a
    // chat message or a portfolio link is served as a stranger and lands
    // on /sign-in, which is statically prerendered and so cannot even
    // detect the session it is being shown instead of. The only way back
    // is to redo the whole OTP flow. "lax" still withholds the cookie on
    // cross-site subrequests and non-GET cross-site form posts, which is
    // the CSRF protection that actually matters here; the one route that
    // "strict" was incidentally protecting is /api/session/clear, and it
    // now carries its own explicit same-origin check (see that route).
    (await cookies()).set(SESSION_COOKIE, sessionSecret, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });

    return null;
  }
);

export async function getCurrentUser(): Promise<SlateUser | null> {
  let session;
  try {
    session = await createSessionClient();
  } catch (error) {
    if (error instanceof Error && error.message === "No session") {
      // No session cookie at all: the one legitimate "not signed in" case.
      return null;
    }
    // Anything else here (a misconfigured deployment throwing out of
    // appwriteEnv(), for instance) is not "not signed in", it is a real
    // failure, and should surface as one rather than quietly rendering
    // every visitor as logged out.
    throw error;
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
    // underlying auth user was deleted. Genuinely signed out, and the
    // cookie needs to actually go, not just be treated as absent.
    redirectToClearSession();
  }

  const env = appwriteEnv();
  // Admin client, not the session client. The users table has no
  // table-level permissions at all (scripts/setup-appwrite.ts), so a
  // session client cannot read it: a table-level read grant could only
  // have named Role.users(), which on Appwrite Cloud means any account
  // on this project, and self-signup against the public project id is
  // open, so it exposed every user's name and email to any stranger
  // (proved by live attack). The identity that scopes this read is
  // current.$id, which comes from session.account.get() just above and
  // therefore from the caller's own cookie, never from an argument. The
  // accountId filter is unchanged.
  const { tables: adminTables } = createAdminClient();
  const rows = await adminTables.listRows({
    databaseId: env.databaseId,
    tableId: env.usersTableId,
    queries: [Query.equal("accountId", [current.$id])],
  });

  const row = rows.rows[0];
  if (!row) {
    // The auth account is valid but its profile row is gone (deleted out
    // from under an active session). There is no identity left to serve,
    // and the cookie needs to actually go here too, not just be dropped
    // from this one response.
    redirectToClearSession();
  }

  return {
    id: row.$id,
    fullName: row.fullName as string,
    email: row.email as string,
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
