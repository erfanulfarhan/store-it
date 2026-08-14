import { test, expect } from "./fixtures";

// signedInPage already runs the real sign in flow (see fixtures.ts); no
// need to duplicate that six-line block here. Upload lands on whichever
// page signedInPage starts on (the dashboard, "/", which Task 12 owns and
// currently has no file grid at all), so this also navigates to
// Documents before each test, the same way upload.spec.ts does, so the
// card (and its actions button) actually exists on the page.
test.beforeEach(async ({ signedInPage }) => {
  await signedInPage.setInputFiles('input[type="file"]', {
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("hello"),
  });
  await expect(signedInPage.getByText("notes.txt")).toBeVisible({
    timeout: 15_000,
  });

  // Scoped to <aside>: Task 12's dashboard TypeSummary also renders a
  // "Documents" link on "/", where this beforeEach's upload lands.
  await signedInPage
    .locator("aside")
    .getByRole("link", { name: "Documents" })
    .click();
  await expect(signedInPage).toHaveURL("/documents");
  // Scoped to <main>: the header's upload status widget (upload.spec.ts)
  // persists across this navigation and would otherwise let this pass on
  // a stale status entry alone, without the grid ever rendering the card.
  await expect(
    signedInPage.locator("main").getByText("notes.txt")
  ).toBeVisible();
});

test("renaming a file updates the card", async ({ signedInPage: page }) => {
  const main = page.locator("main");
  await main.getByRole("button", { name: /actions for notes.txt/i }).click();
  await page.getByRole("menuitem", { name: /rename/i }).click();
  await page.getByLabel(/new name/i).fill("renamed.txt");
  await page.getByRole("button", { name: /save/i }).click();

  await expect(main.getByText("renamed.txt")).toBeVisible();
  await expect(main.getByText("notes.txt")).toHaveCount(0);
});

test("sharing rejects an invalid email instead of silently dropping it", async ({
  signedInPage: page,
}) => {
  const main = page.locator("main");
  await main.getByRole("button", { name: /actions for notes.txt/i }).click();
  await page.getByRole("menuitem", { name: /share/i }).click();
  await page.getByLabel(/emails/i).fill("not-an-email");
  await page.getByRole("button", { name: /share/i }).click();

  await expect(page.getByText(/not-an-email/)).toBeVisible();
});

test("deleting a file removes it", async ({ signedInPage: page }) => {
  const main = page.locator("main");
  await main.getByRole("button", { name: /actions for notes.txt/i }).click();
  await page.getByRole("menuitem", { name: /delete/i }).click();
  await page.getByRole("button", { name: /^delete$/i }).click();

  await expect(main.getByText("notes.txt")).toHaveCount(0);
});

test("abandoning a rename and reopening the dialog shows the file's current name, not the abandoned edit", async ({
  signedInPage: page,
}) => {
  const main = page.locator("main");
  await main.getByRole("button", { name: /actions for notes.txt/i }).click();
  await page.getByRole("menuitem", { name: /rename/i }).click();

  const nameInput = page.getByLabel(/new name/i);
  await expect(nameInput).toHaveValue("notes.txt");
  await nameInput.fill("abandoned-edit.txt");

  // Abandon rather than save: close via Escape, not the Save button.
  await page.keyboard.press("Escape");
  await expect(nameInput).toHaveCount(0);

  // notes.txt is unchanged, since the edit was never saved.
  await expect(main.getByText("notes.txt")).toBeVisible();

  // Reopening must show the file's real current name again, not the text
  // abandoned above (name/emails are seeded once with useState and were
  // never reset on open).
  await main.getByRole("button", { name: /actions for notes.txt/i }).click();
  await page.getByRole("menuitem", { name: /rename/i }).click();
  await expect(page.getByLabel(/new name/i)).toHaveValue("notes.txt");
});
