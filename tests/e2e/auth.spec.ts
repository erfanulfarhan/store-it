import { test, expect, issueOtp, deleteUserRow } from "./fixtures";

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

test("a profile row deleted out from under an active session redirects to sign in instead of crashing", async ({
  signedInPage,
  user,
}) => {
  // Mirrors the reviewer's repro: the auth account (and its session) is
  // still perfectly valid, but Slate's own profile row for it is gone.
  await deleteUserRow(user.userId);

  await signedInPage.goto("/");
  await expect(signedInPage).toHaveURL(/sign-in/);
});
