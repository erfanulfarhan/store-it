import { test, expect } from "./fixtures";

test("the sidebar links to every file type route", async ({ signedInPage }) => {
  for (const [label, path] of [
    ["Documents", "/documents"],
    ["Images", "/images"],
    ["Media", "/media"],
    ["Others", "/others"],
  ] as const) {
    await signedInPage.getByRole("link", { name: label }).click();
    await expect(signedInPage).toHaveURL(path);
  }
});

test("signing out returns to sign in and clears the session", async ({
  signedInPage,
}) => {
  await signedInPage.getByRole("button", { name: /sign out/i }).click();
  await expect(signedInPage).toHaveURL(/sign-in/);
  await signedInPage.goto("/");
  await expect(signedInPage).toHaveURL(/sign-in/);
});
