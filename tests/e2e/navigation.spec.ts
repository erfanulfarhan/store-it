import { test, expect } from "./fixtures";

test("the sidebar links to every file type route", async ({ signedInPage }) => {
  // Scoped to <aside> (Sidebar's own top level element, components/sidebar.tsx):
  // Task 12's dashboard now renders its own "Documents"/"Images"/... links
  // via TypeSummary (components/type-summary.tsx), each card's accessible
  // name starting with the same word as the sidebar's nav link (e.g.
  // "Documents 0 B, 0 files"). getByRole's default substring, case
  // insensitive name matching means an unscoped query for "Documents"
  // resolves to both while sitting on "/", so the very first iteration
  // here (starting on the dashboard) needs the sidebar's own landmark to
  // stay unambiguous. Harmless to keep for every iteration, even the ones
  // that run from a [type] route where TypeSummary is not present.
  const sidebar = signedInPage.locator("aside");
  for (const [label, path] of [
    ["Documents", "/documents"],
    ["Images", "/images"],
    ["Media", "/media"],
    ["Others", "/others"],
  ] as const) {
    await sidebar.getByRole("link", { name: label }).click();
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
  // Scoped to the sidebar's own <aside>, same reason as the test above:
  // this starts on "/", where TypeSummary's own "Documents" link also
  // exists.
  await signedInPage
    .locator("aside")
    .getByRole("link", { name: "Documents" })
    .click();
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

// A bare object literal's SLUG_TO_TYPES["__proto__"] resolves through the
// prototype chain instead of returning undefined, so before
// typeSlugToFileTypes started using Object.hasOwn this slug slipped past
// the [type] route's notFound() guard and rendered a bogus "__proto__"
// listing (of the caller's own files, since the type filter it produced
// had no .length and was silently dropped too). This is the end-to-end
// proof that the fixed guard actually 404s a real request, not just a
// unit-level return value.
//
// The copy asserted here is Slate's own app/not-found.tsx (Task 13), not
// Next's built in 404 text: this test only cares that the guard still
// produces a real 404 status and a real not found page, not which exact
// words that page uses.
test("a prototype chain slug like __proto__ 404s instead of rendering a bogus listing", async ({
  signedInPage,
}) => {
  const response = await signedInPage.goto("/__proto__");
  expect(response?.status()).toBe(404);
  await expect(
    signedInPage.getByText(/not found|no such page/i)
  ).toBeVisible();
});
