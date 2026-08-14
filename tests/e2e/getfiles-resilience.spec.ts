import { test, expect, createOrphanFileRow } from "./fixtures";

// Review round 1, I1(b): getFiles minted every row's download URL inside
// one unguarded Promise.all (lib/actions/file.actions.ts). A single row
// whose bucket object no longer exists rejected that one mintUrl call,
// which rejected the whole Promise.all, which rejected the whole
// getFiles call, which took down the ENTIRE listing for that user,
// permanently, with no UI path left to even see the broken row in order
// to delete it. This reproduces that condition live: a row is created
// directly (bypassing uploadFile) whose bucketFileId points at an object
// that was never actually put in the bucket, exactly the shape I1(a)'s
// bug could produce (though this test needs no exploit chain to trigger
// it, since any cause of a missing object hits the same code path).
test("a file whose bucket object no longer exists does not take the rest of the listing down, and stays visible so it can be deleted", async ({
  signedInPage: page,
  user,
}) => {
  const goodName = `resilience-good-${Date.now()}.txt`;
  await page.setInputFiles('input[type="file"]', {
    name: goodName,
    mimeType: "text/plain",
    buffer: Buffer.from(goodName),
  });
  await expect(page.getByText(goodName)).toBeVisible({ timeout: 15_000 });

  // Scoped to <aside>: Task 12's dashboard TypeSummary also renders a
  // "Documents" link on "/", where this click happens right after upload.
  await page.locator("aside").getByRole("link", { name: "Documents" }).click();
  await expect(page).toHaveURL("/documents");
  const main = page.locator("main");
  await expect(main.getByText(goodName)).toBeVisible();

  const ghostName = `resilience-ghost-${Date.now()}.txt`;
  await createOrphanFileRow(user, ghostName);

  await page.reload();
  await expect(page).toHaveURL("/documents");

  // The real proof: the OTHER, perfectly good file still renders. Before
  // the fix, one unmintable URL rejected the whole listing and every
  // card, including this one, disappeared.
  await expect(main.getByText(goodName)).toBeVisible();

  // The ghost row itself must still be visible and reachable, never
  // silently hidden: hiding it would leave no way to ever delete it.
  await expect(main.getByText(ghostName)).toBeVisible();
  await expect(main.getByText(/link unavailable/i)).toBeVisible();

  await main
    .getByRole("button", { name: new RegExp(`actions for ${ghostName}`, "i") })
    .click();
  // Owner actions that don't depend on a working URL are still offered.
  await expect(page.getByRole("menuitem", { name: /delete/i })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /rename/i })).toBeVisible();
  // Nothing to open or download for a file with no usable link.
  await expect(
    page.getByRole("menuitem", { name: /download/i })
  ).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: /^open$/i })).toHaveCount(
    0
  );

  // Clean up the ghost row through the real UI (delete), proving it was
  // genuinely reachable, not just visible.
  await page.getByRole("menuitem", { name: /delete/i }).click();
  await page.getByRole("button", { name: /^delete$/i }).click();
  await expect(main.getByText(ghostName)).toHaveCount(0);
});
