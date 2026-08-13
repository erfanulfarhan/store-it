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
