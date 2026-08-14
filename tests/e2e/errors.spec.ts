import { test, expect } from "./fixtures";

// /nonsense-type matches (root)/[type], whose layout redirects an
// unauthenticated visitor to /sign-in before the route ever gets a chance
// to notFound(). Signing in first (via the shared signedInPage fixture)
// is the only way to actually reach the 404 this test means to check, so
// the redirect never has a chance to fire in place of it.
test("an unknown file type route shows the not found page", async ({
  signedInPage,
}) => {
  const response = await signedInPage.goto("/nonsense-type");
  expect(response?.status()).toBe(404);
  await expect(
    signedInPage.getByText(/not found|no such page/i)
  ).toBeVisible();
});

test("the not found page links back to your files", async ({
  signedInPage,
}) => {
  await signedInPage.goto("/nonsense-type");
  await signedInPage.getByRole("link", { name: /back to your files/i }).click();
  await expect(signedInPage).toHaveURL("/");
});

// The highest risk part of this task: an error boundary that accidentally
// swallows Next's own control-flow throws would silently break both
// session clearing and every notFound() in the app. These two prove
// redirect() and notFound() still behave exactly as they did before
// app/(root)/error.tsx and app/(auth)/error.tsx existed.
test("signing out still redirects to sign in rather than hitting the error boundary", async ({
  signedInPage,
}) => {
  await signedInPage.getByRole("button", { name: /sign out/i }).click();
  await expect(signedInPage).toHaveURL(/sign-in/);
  await expect(
    signedInPage.getByRole("heading", { name: /sign in/i })
  ).toBeVisible();
});

test("a prototype chain slug still 404s rather than hitting the error boundary", async ({
  signedInPage,
}) => {
  const response = await signedInPage.goto("/__proto__");
  expect(response?.status()).toBe(404);
  await expect(
    signedInPage.getByText(/not found|no such page/i)
  ).toBeVisible();
});

// The other half of the highest risk check (a stale session's redirect()
// to /api/session/clear surviving app/(root)/error.tsx) is not repeated
// here: tests/e2e/auth.spec.ts already covers it directly ("a profile row
// deleted out from under an active session redirects to sign in and
// actually clears the cookie", "an auth user deleted out from under an
// active session..."), asserting both the redirect and that the cookie
// is genuinely gone afterward. Both of those pass unmodified with
// app/(root)/error.tsx in place, which is exactly the proof needed:
// duplicating them here would only be the same repro under a second
// name.
