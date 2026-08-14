import "server-only";
import { cookies } from "next/headers";
import {
  Client,
  Account,
  TablesDB,
  Storage,
  Tokens,
  Users,
} from "node-appwrite";
import { appwriteEnv } from "./env";

export const SESSION_COOKIE = "slate-session";

function baseClient(): Client {
  const env = appwriteEnv();
  return new Client().setEndpoint(env.endpoint).setProject(env.projectId);
}

/**
 * Full privilege client. Only for work that happens before a session exists:
 * account creation and OTP exchange, plus provisioning in tests.
 */
export function createAdminClient() {
  const client = baseClient().setKey(appwriteEnv().apiKey);
  return {
    get account() { return new Account(client); },
    get tables() { return new TablesDB(client); },
    get storage() { return new Storage(client); },
    get tokens() { return new Tokens(client); },
    get users() { return new Users(client); },
  };
}

/**
 * Exchanges an email OTP for a session exactly the way an anonymous
 * browser would: no API key, so Appwrite's own abuse protection (rate
 * limiting, lockout) governs this exchange instead of a privileged key
 * bypassing it. This is the one call in the whole app that turns a
 * guessed six digit code into a live session, so it must never go
 * through createAdminClient().
 *
 * This cannot be done with node-appwrite's typed Account.createSession():
 * Appwrite only includes Session.secret in the JSON body for API-key
 * requests (confirmed against the live project; a keyless SDK call gets
 * secret: ""). For a keyless request the usable session token is only
 * delivered via Set-Cookie, as `a_session_<projectId>=<opaque value>`,
 * which the SDK's call() discards along with every other response
 * header. So this makes the identical unauthenticated REST call the SDK
 * would make and reads that cookie value back out of the header itself.
 *
 * The cookie's value (not some field decoded out of it) is exactly what
 * Client.setSession() needs: confirmed against the live project that
 * passing the full raw value through, unparsed, authenticates, the same
 * way a real browser never inspects its own cookie either, it just
 * resends the bytes it was given. Kept here, alongside the other client
 * factories, so nothing else needs to know Appwrite's SDK cannot do this
 * and reaches for the admin key instead.
 */
export async function redeemEmailToken({
  userId,
  secret,
}: {
  userId: string;
  secret: string;
}): Promise<string> {
  const env = appwriteEnv();
  const response = await fetch(`${env.endpoint}/account/sessions/token`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-appwrite-project": env.projectId,
    },
    body: JSON.stringify({ userId, secret }),
  });

  const body = (await response.json()) as { message?: string };
  if (!response.ok) {
    // Appwrite reports both a wrong code and a rate-limited request as a
    // failure here; wrapAction will surface body.message either way, and
    // the OTP modal shows its own generic copy regardless.
    throw new Error(body.message ?? "Invalid or expired code.");
  }

  const cookieName = `a_session_${env.projectId}`;
  const match = response.headers
    .getSetCookie()
    .map((entry) => entry.slice(0, entry.indexOf(";")))
    .find((pair) => pair.slice(0, pair.indexOf("=")) === cookieName);

  if (!match) {
    throw new Error("Could not establish a session.");
  }

  return match.slice(match.indexOf("=") + 1);
}

/**
 * Acts as the signed in user. Throws when there is no session so callers
 * fail loudly rather than silently querying as nobody.
 */
export async function createSessionClient() {
  const session = (await cookies()).get(SESSION_COOKIE);
  if (!session?.value) {
    throw new Error("No session");
  }
  const client = baseClient().setSession(session.value);
  return {
    get account() { return new Account(client); },
    get tables() { return new TablesDB(client); },
    get storage() { return new Storage(client); },
    get tokens() { return new Tokens(client); },
  };
}
