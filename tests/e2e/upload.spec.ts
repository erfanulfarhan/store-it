import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, expect } from "./fixtures";

// The small file's buffer is built inline rather than read from a fixture
// on disk: this project is ESM, so __dirname is not available the way the
// brief's draft test assumed, and setInputFiles already accepts an
// in-memory file object directly.
test("uploading a document makes it appear under Documents", async ({
  signedInPage,
}) => {
  await signedInPage.setInputFiles('input[type="file"]', {
    name: "sample.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("slate test document\n"),
  });

  await expect(signedInPage.getByText("sample.txt")).toBeVisible({
    timeout: 15_000,
  });

  // Scoped to <aside> (Sidebar's own element): Task 12's dashboard adds
  // its own "Documents" link via TypeSummary, whose accessible name also
  // starts with "Documents", and this click happens while still on "/".
  await signedInPage
    .locator("aside")
    .getByRole("link", { name: "Documents" })
    .click();
  await expect(signedInPage).toHaveURL("/documents");
  // Scoped to <main>, not the whole page: the header (and its upload
  // status widget) is part of the root layout and stays mounted across
  // this navigation, so an unscoped getByText("sample.txt") can pass on a
  // stale status entry alone, without the Documents page ever having
  // rendered the file itself. Task 9 is what makes this assertion real.
  await expect(
    signedInPage.locator("main").getByText("sample.txt")
  ).toBeVisible();
});

test("a file over the size limit is rejected before uploading", async ({
  signedInPage,
}) => {
  // Playwright rejects an in-memory buffer over 50MB for setInputFiles
  // ("Cannot set buffer larger than 50Mb, please write it to a file and
  // pass its path instead"), so unlike the file above, this one has to be
  // written to disk first and passed by path.
  const hugeFilePath = path.join(os.tmpdir(), `slate-huge-${Date.now()}.bin`);
  fs.writeFileSync(hugeFilePath, Buffer.alloc(51 * 1024 * 1024));

  try {
    await signedInPage.setInputFiles('input[type="file"]', hugeFilePath);
    await expect(signedInPage.getByText(/too large|50 MB/i)).toBeVisible();
  } finally {
    fs.rmSync(hugeFilePath, { force: true });
  }
});
