import { test, expect } from "./fixtures";

// Uses the real signedInPage fixture (full OTP flow), not the brief's
// inline six-line sign-in: tests/e2e/fixtures.ts already exports one and
// every other e2e spec in this project shares it.
test.beforeEach(async ({ signedInPage }) => {
  for (const name of ["invoice.txt", "holiday.txt"]) {
    await signedInPage.setInputFiles('input[type="file"]', {
      name,
      mimeType: "text/plain",
      buffer: Buffer.from(name),
    });
    // Same rationale as sort.spec.ts / upload.spec.ts: wait for the
    // header's upload status entry to appear and clear before uploading
    // the next file, so both rows are guaranteed to exist server side
    // before either test searches for them.
    //
    // Scoped to <header>: Task 12's Recent uploads grid on "/" (this test
    // never navigates away first) renders the same file name once
    // router.refresh() catches up, and an unscoped getByText(name) would
    // then keep matching that persistent card instead of ever reporting
    // the header's own transient entry as hidden. See sort.spec.ts for
    // the identical fix and full rationale.
    const statusEntry = signedInPage.locator("header").getByText(name);
    await expect(statusEntry).toBeVisible({ timeout: 15_000 });
    await expect(statusEntry).toBeHidden({ timeout: 15_000 });
  }
});

test("searching narrows results to matching names", async ({
  signedInPage,
}) => {
  await signedInPage.getByRole("searchbox").fill("invoice");

  const results = signedInPage.getByTestId("search-result");
  await expect(results).toHaveCount(1, { timeout: 10_000 });
  await expect(results.first()).toContainText("invoice.txt");
});

test("clearing the search closes the results", async ({ signedInPage }) => {
  await signedInPage.getByRole("searchbox").fill("invoice");
  await expect(signedInPage.getByTestId("search-result")).toHaveCount(1, {
    timeout: 10_000,
  });

  await signedInPage.getByRole("searchbox").clear();
  await expect(signedInPage.getByTestId("search-result")).toHaveCount(0);
});

// Search lives in Header, which lives in app/(root)/layout.tsx, so a
// route change does NOT remount it. Before the pathname reset in
// components/search.tsx, the open z-40 panel and its results therefore
// followed the visitor onto every page they navigated to, covering the
// file grid, with no way to dismiss it but going back to the input and
// clearing it by hand (clicking a result opens a new tab, so it never
// closed itself). Remove that reset and this test fails.
test("the results panel does not survive a navigation", async ({
  signedInPage,
}) => {
  await signedInPage.getByRole("searchbox").fill("invoice");
  await expect(signedInPage.getByTestId("search-result")).toHaveCount(1, {
    timeout: 10_000,
  });

  await signedInPage.locator("aside").getByRole("link", { name: "Documents" }).click();
  await expect(signedInPage).toHaveURL(/\/documents$/);

  await expect(signedInPage.getByTestId("search-result")).toHaveCount(0);
  // The input is cleared too, not just the panel: leaving the term in
  // place would let the debounced effect reopen the panel on its own.
  await expect(signedInPage.getByRole("searchbox")).toHaveValue("");
});
