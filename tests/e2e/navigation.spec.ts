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

test("the sidebar marks the active nav item, and only that one, with aria-current", async ({
  signedInPage,
}) => {
  await signedInPage.getByRole("link", { name: "Documents" }).click();
  await expect(signedInPage).toHaveURL("/documents");

  await expect(
    signedInPage.getByRole("link", { name: "Documents" })
  ).toHaveAttribute("aria-current", "page");
  // Exact match only: "/" must not read as active while on "/documents".
  await expect(
    signedInPage.getByRole("link", { name: "Dashboard" })
  ).not.toHaveAttribute("aria-current");
});

test("the mobile drawer lists every destination, navigates, and closes", async ({
  signedInPage,
}) => {
  await signedInPage.setViewportSize({ width: 375, height: 812 });
  await signedInPage.getByRole("button", { name: /open navigation/i }).click();

  for (const label of ["Dashboard", "Documents", "Images", "Media", "Others"]) {
    await expect(signedInPage.getByRole("link", { name: label })).toBeVisible();
  }

  await signedInPage.getByRole("link", { name: "Documents" }).click();
  await expect(signedInPage).toHaveURL("/documents");
  await expect(signedInPage.getByRole("dialog")).not.toBeVisible();
});

test("the mobile drawer marks the active nav item, and only that one, with aria-current", async ({
  signedInPage,
}) => {
  await signedInPage.setViewportSize({ width: 375, height: 812 });
  await signedInPage.goto("/documents");
  await signedInPage.getByRole("button", { name: /open navigation/i }).click();

  await expect(
    signedInPage.getByRole("link", { name: "Documents" })
  ).toHaveAttribute("aria-current", "page");
  await expect(
    signedInPage.getByRole("link", { name: "Dashboard" })
  ).not.toHaveAttribute("aria-current");
});
