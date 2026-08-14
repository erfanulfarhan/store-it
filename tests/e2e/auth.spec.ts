import {
  test,
  expect,
  issueOtp,
  deleteUserRow,
  deleteAuthUser,
} from "./fixtures";
import type { Page } from "@playwright/test";

/**
 * A test that only asserts the redirect would still pass with the
 * cookie left behind, since redirecting to /sign-in with a stale cookie
 * still set is exactly the bug I1 was about. This checks the cookie
 * itself is actually gone, not just that the browser ended up somewhere
 * that looks right.
 */
async function expectSessionCookieCleared(page: Page) {
  const cookies = await page.context().cookies();
  expect(cookies.find((cookie) => cookie.name === "slate-session")).toBeUndefined();
}

test("an existing user signs in with an OTP and lands on the dashboard", async ({
  page,
  user,
}) => {
  await page.goto("/sign-in");
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByRole("button", { name: /send code/i }).click();

  await expect(page.getByText(/enter the code/i)).toBeVisible();

  const secret = await issueOtp(user.userId);
  await page.getByRole("textbox", { name: /code/i }).fill(secret);
  await page.getByRole("button", { name: /verify/i }).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByText(user.email)).toBeVisible();
});

test("an unauthenticated visitor is redirected away from the dashboard", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/sign-in/);
});

test("a wrong OTP shows an error and keeps the user on the modal", async ({
  page,
  user,
}) => {
  await page.goto("/sign-in");
  await page.getByLabel(/email/i).fill(user.email);
  await page.getByRole("button", { name: /send code/i }).click();
  await page.getByRole("textbox", { name: /code/i }).fill("000000");
  await page.getByRole("button", { name: /verify/i }).click();

  await expect(page.getByText(/invalid|expired/i)).toBeVisible();
  await expect(page).not.toHaveURL("/");
});

test("signedInPage fixture lands an authenticated user on the dashboard", async ({
  signedInPage,
  user,
}) => {
  await expect(signedInPage.getByText(user.email)).toBeVisible();
});

test("a profile row deleted out from under an active session redirects to sign in and actually clears the cookie", async ({
  signedInPage,
  user,
}) => {
  // Mirrors the reviewer's repro: the auth account (and its session) is
  // still perfectly valid, but Slate's own profile row for it is gone.
  await deleteUserRow(user.userId);

  await signedInPage.goto("/");
  await expect(signedInPage).toHaveURL(/sign-in/);
  await expectSessionCookieCleared(signedInPage);
});

test("an auth user deleted out from under an active session redirects to sign in and actually clears the cookie", async ({
  signedInPage,
  user,
}) => {
  // The other half of the reviewer's repro: the profile row is still
  // there, but the underlying Appwrite auth account (and so the session
  // itself) is gone, which Appwrite reports as a 401 on account.get().
  await deleteAuthUser(user.userId);

  await signedInPage.goto("/");
  await expect(signedInPage).toHaveURL(/sign-in/);
  await expectSessionCookieCleared(signedInPage);
});
