import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/appwrite/client";

/**
 * Values of Sec-Fetch-Site this route will act on. The header is set by
 * the browser itself and is on the forbidden-header list, so page script
 * cannot forge it.
 *
 * "same-origin" is the ordinary case: the visitor was already on a Slate
 * page when getCurrentUser found a dead session and redirected here.
 *
 * "none" means the navigation had no initiator at all, which a browser
 * only reports for a user typing the address, opening a bookmark, or
 * restoring a session. A third-party page cannot produce it, so it is
 * just as trustworthy here as "same-origin" (and it is what a direct
 * page.goto in the e2e specs produces).
 */
const SAME_ORIGIN_FETCH_SITES = new Set(["same-origin", "none"]);

/**
 * The one place a stale session cookie actually gets cleared. Server
 * Components (every page under app/(root)) are not allowed to mutate
 * cookies, so getCurrentUser redirects here instead of straight to
 * /sign-in whenever it finds a session Appwrite has already rejected, or
 * one that points at a profile row which no longer exists. Route
 * Handlers, unlike Server Components, are permitted to set cookies on the
 * response, so this is a real HTTP round trip: the browser follows the
 * redirect here, gets the cookie genuinely cleared, then follows the
 * second redirect on to /sign-in.
 *
 * CROSS-SITE GUARD. This is an unauthenticated GET whose whole job is to
 * delete the session cookie, so on its own it is a forced-logout CSRF:
 * any third-party page linking here signs the visitor out and orphans
 * their Appwrite session. That was dormant while the cookie was
 * sameSite "strict", because "strict" withheld it on any externally
 * initiated navigation and there was nothing to send. The cookie is now
 * "lax" (see verifyOtp: "strict" stranded every visitor arriving from an
 * external link on a /sign-in page that cannot see their session), which
 * means the cookie IS sent on a top-level cross-site GET, so the guard
 * has to be explicit rather than incidental. The two changes belong
 * together and neither is safe without the other.
 *
 * Known, accepted limitation: a visitor who follows an external link
 * straight into a Slate page while holding a dead session reaches this
 * route with the external initiator still in the redirect chain, so the
 * browser reports "cross-site" and the cookie is not cleared on that
 * first hop. They are still sent to /sign-in, and signing in overwrites
 * the stale cookie, so nothing is stuck. Preferring that over
 * distinguishing it from a real attack, which is not possible from the
 * request alone.
 */
export async function GET(request: NextRequest) {
  // Absent header: a browser too old to send it (pre-Chrome 76,
  // pre-Firefox 90, pre-Safari 16.4). Clearing anyway, deliberately.
  // Refusing would leave exactly the visitors who cannot be protected
  // here also unable to escape a dead session, and the attack this
  // guards against costs an unwanted sign-out, not access to anything.
  const fetchSite = request.headers.get("sec-fetch-site");
  const sameOrigin = fetchSite === null || SAME_ORIGIN_FETCH_SITES.has(fetchSite);

  if (sameOrigin) {
    (await cookies()).delete(SESSION_COOKIE);
  }

  // request.nextUrl.origin, not request.url: behind a proxy (Vercel's
  // included) request.url carries the internal origin the function was
  // invoked on, while nextUrl reflects the forwarded host the visitor
  // actually asked for.
  return NextResponse.redirect(new URL("/sign-in", request.nextUrl.origin));
}
