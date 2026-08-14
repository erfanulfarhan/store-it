import { test, expect } from "./fixtures";

// Uses the real signedInPage fixture (full OTP flow), not the brief's
// inline six-line sign-in: the brief's draft signs in manually inside
// beforeEach, but tests/e2e/fixtures.ts already exports a signedInPage
// fixture that does the identical real flow and is shared by every other
// e2e spec in this project.
test.beforeEach(async ({ signedInPage }) => {
  for (const name of ["alpha.txt", "zulu.txt"]) {
    await signedInPage.setInputFiles('input[type="file"]', {
      name,
      mimeType: "text/plain",
      buffer: Buffer.from(name),
    });
    // The header's status widget is a client side signal only: it
    // appears the instant the drop handler starts tracking the file,
    // before the upload Server Action has even been called, let alone
    // finished. Waiting for it to disappear again (a successful upload
    // removes its own entry immediately, file-uploader.tsx) proves the
    // row actually landed before the next file uploads or the test
    // navigates away. Without this, two uploads issued back to back can
    // race the real server side write, and /documents can render before
    // either row exists.
    //
    // Scoped to <header>: Task 12's dashboard now shows a "Recent
    // uploads" grid on "/" itself (this test never navigates away before
    // reaching this check), so once the upload actually lands and
    // router.refresh() re-renders that grid, an unscoped getByText(name)
    // stops resolving to the header's own (now removed) status entry and
    // starts resolving to the new, persistent Recent uploads card
    // instead, which never goes away, and the toBeHidden assertion below
    // would time out waiting for something that is not the widget this
    // test actually cares about.
    const statusEntry = signedInPage.locator("header").getByText(name);
    await expect(statusEntry).toBeVisible({ timeout: 15_000 });
    await expect(statusEntry).toBeHidden({ timeout: 15_000 });
  }
});

test("sorting by name is reflected in the URL and survives a reload", async ({
  signedInPage,
}) => {
  await signedInPage.goto("/documents");
  await signedInPage.getByLabel(/sort/i).selectOption("name-asc");

  await expect(signedInPage).toHaveURL(/sort=name-asc/);

  const names = signedInPage.getByTestId("file-name");
  await expect(names.first()).toHaveText("alpha.txt");

  await signedInPage.reload();
  await expect(names.first()).toHaveText("alpha.txt");
});

test("an invalid sort in the URL falls back rather than erroring", async ({
  signedInPage,
}) => {
  await signedInPage.goto("/documents?sort=nonsense");
  await expect(signedInPage.getByTestId("file-name").first()).toBeVisible();
});

test("the sort control stays in sync with the URL on back and forward", async ({
  signedInPage,
}) => {
  const select = signedInPage.getByLabel(/sort/i);

  await signedInPage.goto("/documents");
  await select.selectOption("name-asc");
  await expect(signedInPage).toHaveURL(/sort=name-asc/);

  await select.selectOption("name-desc");
  await expect(signedInPage).toHaveURL(/sort=name-desc/);

  // Same route, two history entries differing only in the sort query
  // param: an uncontrolled select (defaultValue) keeps showing whatever
  // it last rendered, so it would desync from the URL here even though
  // the listing itself re-renders correctly.
  await signedInPage.goBack();
  await expect(signedInPage).toHaveURL(/sort=name-asc/);
  await expect(select).toHaveValue("name-asc");

  await signedInPage.goForward();
  await expect(signedInPage).toHaveURL(/sort=name-desc/);
  await expect(select).toHaveValue("name-desc");
});
