import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/appwrite/client";

/**
 * The one place a stale session cookie actually gets cleared. Server
 * Components (app/(root)/page.tsx, and any page later tasks add) are not
 * allowed to mutate cookies, so getCurrentUser redirects here instead of
 * straight to /sign-in whenever it finds a session Appwrite has already
 * rejected, or one that points at a profile row which no longer exists.
 * Route Handlers, unlike Server Components, are permitted to set cookies
 * on the response, so this is a real HTTP round trip: the browser follows
 * the redirect here, gets the cookie genuinely cleared, then follows the
 * second redirect on to /sign-in.
 */
export async function GET(request: Request) {
  (await cookies()).delete(SESSION_COOKIE);
  return NextResponse.redirect(new URL("/sign-in", request.url));
}
