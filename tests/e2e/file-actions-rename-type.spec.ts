import { test, expect } from "./fixtures";

// Review round 1, I3: renameFile updated `extension` but never `type`,
// even though type is derived from extension everywhere else in the app.
// Verified live before the fix: renaming typeprobe.txt to typeprobe.png
// kept type "document", stayed under /documents, and never appeared
// under /images. The inverse is worse, since file-card.tsx trusts
// `file.type === "image"` to choose the <img> branch: an image renamed
// to a document extension would keep rendering <img src="...pdf">, a
// permanently broken tile. Both directions are covered here, in separate
// files rather than file-actions.spec.ts, since that file's beforeEach
// always uploads an unrelated notes.txt first, which these tests don't
// need.

test("renaming a document to an image extension moves it from Documents to Images", async ({
  signedInPage: page,
}) => {
  const originalName = `typeprobe-${Date.now()}.txt`;
  const renamedName = originalName.replace(/\.txt$/, ".png");

  await page.setInputFiles('input[type="file"]', {
    name: originalName,
    mimeType: "text/plain",
    buffer: Buffer.from(originalName),
  });
  await expect(page.getByText(originalName)).toBeVisible({ timeout: 15_000 });

  // Scoped to <aside>: Task 12's dashboard TypeSummary also renders a
  // "Documents" link on "/", where this click happens right after upload.
  await page.locator("aside").getByRole("link", { name: "Documents" }).click();
  await expect(page).toHaveURL("/documents");
  const main = page.locator("main");
  await expect(main.getByText(originalName)).toBeVisible();

  await main
    .getByRole("button", { name: new RegExp(`actions for ${originalName}`, "i") })
    .click();
  await page.getByRole("menuitem", { name: /rename/i }).click();
  await page.getByLabel(/new name/i).fill(renamedName);
  await page.getByRole("button", { name: /save/i }).click();

  // Gone from Documents...
  await expect(main.getByText(renamedName)).toHaveCount(0);
  await expect(main.getByText(originalName)).toHaveCount(0);

  // ...and now under Images, not stuck under its old type. Still on
  // /documents here (no TypeSummary card on this route), so this one link
  // is already unambiguous without scoping.
  await page.getByRole("link", { name: "Images" }).click();
  await expect(page).toHaveURL("/images");
  await expect(main.getByText(renamedName)).toBeVisible();
});

test("renaming an image to a document extension moves it from Images to Documents", async ({
  signedInPage: page,
}) => {
  const originalName = `photoprobe-${Date.now()}.png`;
  const renamedName = originalName.replace(/\.png$/, ".pdf");

  await page.setInputFiles('input[type="file"]', {
    name: originalName,
    mimeType: "image/png",
    buffer: Buffer.from(originalName),
  });
  await expect(page.getByText(originalName)).toBeVisible({ timeout: 15_000 });

  // Scoped to <aside>: Task 12's dashboard TypeSummary also renders an
  // "Images" link on "/", where this click happens right after upload.
  await page.locator("aside").getByRole("link", { name: "Images" }).click();
  await expect(page).toHaveURL("/images");
  const main = page.locator("main");
  await expect(main.getByText(originalName)).toBeVisible();

  await main
    .getByRole("button", { name: new RegExp(`actions for ${originalName}`, "i") })
    .click();
  await page.getByRole("menuitem", { name: /rename/i }).click();
  await page.getByLabel(/new name/i).fill(renamedName);
  await page.getByRole("button", { name: /save/i }).click();

  // Gone from Images...
  await expect(main.getByText(renamedName)).toHaveCount(0);
  await expect(main.getByText(originalName)).toHaveCount(0);

  // ...and now under Documents. If type were left stale at "image",
  // file-card.tsx would additionally still try to render this as an
  // <img>, a broken tile pointed at a .pdf.
  await page.getByRole("link", { name: "Documents" }).click();
  await expect(page).toHaveURL("/documents");
  await expect(main.getByText(renamedName)).toBeVisible();
});
