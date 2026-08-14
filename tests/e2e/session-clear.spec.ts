import { test, expect, SESSION_COOKIE_NAME } from "./fixtures";
import type { Page } from "@playwright/test";

async function sessionCookie(page: Page) {
  const cookies = await page.context().cookies();
  return cookies.find((cookie) => cookie.name === SESSION_COOKIE_NAME);
}

/**
 * /api/session/clear is an unauthenticated GET that deletes the session
 * cookie, which makes it a forced-logout CSRF unless something stops a
 * third-party page from linking to it. That was dormant while the cookie
 * was sameSite "strict" (the browser simply never sent it on an
 * externally initiated navigation, so there was nothing to delete). The
 * cookie is now "lax", so the guard has to be explicit. These two specs
 * are the pair: the route must still work for the redirect it exists to
 * serve, and must not work for a stranger.
 */

test("a same-origin navigation to the clear route really clears the cookie", async ({
  signedInPage,
}) => {
  expect(await sessionCookie(signedInPage)).toBeDefined();

  // A real link click from a Slate page, so the browser reports
  // Sec-Fetch-Site: same-origin, exactly like the redirect getCurrentUser
  // issues when it finds a dead session. Same shape as the cross-site
  // spec below, so the ONLY difference between the two is the origin the
  // navigation starts from.
  await signedInPage.evaluate(() => {
    const link = document.createElement("a");
    link.id = "clear";
    link.href = "/api/session/clear";
    link.textContent = "clear";
    document.body.append(link);
  });
  await signedInPage.click("#clear");

  await expect(signedInPage).toHaveURL(/sign-in/);
  expect(await sessionCookie(signedInPage)).toBeUndefined();
});

test("a cross-site navigation to the clear route leaves the cookie alone", async ({
  signedInPage,
}) => {
  const before = await sessionCookie(signedInPage);
  expect(before).toBeDefined();

  // A genuine third-party origin, fulfilled locally so no real network
  // is involved. The browser itself computes Sec-Fetch-Site: cross-site
  // for the navigation this page initiates, which is the header the
  // route handler checks; it cannot be forged from page script, since
  // Sec-Fetch-* are forbidden header names.
  await signedInPage.route("http://attacker.test/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<a id="logout" href="http://localhost:3000/api/session/clear">click</a>`,
    })
  );
  await signedInPage.goto("http://attacker.test/");
  await signedInPage.click("#logout");

  // The visitor is still sent on to /sign-in (nothing about the response
  // changes), but the cookie must survive: this is the whole difference
  // between an annoyance and a working forced-logout attack.
  await expect(signedInPage).toHaveURL(/sign-in/);
  const after = await sessionCookie(signedInPage);
  expect(after).toBeDefined();
  expect(after?.value).toBe(before?.value);
});
