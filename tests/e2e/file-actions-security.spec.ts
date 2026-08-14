import {
  test,
  expect,
  createTestUser,
  deleteTestUser,
  issueOtp,
  findLatestFileRowByAccountId,
  attemptRenameRow,
  attemptDeleteRow,
  SESSION_COOKIE_NAME,
} from "./fixtures";

// The files table has rowSecurity on, and the ONLY row-level grant is
// update/delete for the owner's own accountId (uploadFile, Task 10).
// The table's own permissions are exactly create("users") and nothing
// else (scripts/setup-appwrite.ts): no table-wide update or delete, on
// purpose, and since the final review fix no table-wide read either.
// Role.users() is any account on this project, so granting it update or
// delete there would let anyone rename or delete anyone else's file, or
// write their own email into another user's `users` array to mint
// themselves a signed token for a file they do not own. This test
// proves the row-level grant is genuinely what stands between a second,
// unrelated account and someone else's file: it uses that second
// account's own session cookie, produced by a real sign in, to attempt
// the identical tables.updateRow / tables.deleteRow call renameFile and
// deleteFile perform, bypassing the UI entirely (which never even offers
// user B this file, per the pre-existing isolation.spec.ts). If the
// row-level permission were ever missing, widened to Role.users(), or
// rowSecurity were ever turned back off, this test fails.
test("a different signed in user's session is rejected renaming or deleting another user's file row", async ({
  signedInPage: page,
  user: userA,
}) => {
  const fileName = `owner-only-${Date.now()}.txt`;
  await page.setInputFiles('input[type="file"]', {
    name: fileName,
    mimeType: "text/plain",
    buffer: Buffer.from(fileName),
  });
  await expect(page.getByText(fileName)).toBeVisible({ timeout: 15_000 });

  // The assertion above only proves the header's transient "uploading"
  // status item appeared, not that the upload actually finished (it
  // shows the name immediately, then either drops off on success or
  // switches to "failed"). Navigating to Documents and finding it in the
  // grid (as upload.spec.ts and file-actions.spec.ts do) is what proves
  // the row actually exists before this test goes looking for it. Scoped
  // to <aside>: Task 12's dashboard TypeSummary also renders a
  // "Documents" link on "/", where this click happens.
  await page.locator("aside").getByRole("link", { name: "Documents" }).click();
  await expect(page).toHaveURL("/documents");
  await expect(page.locator("main").getByText(fileName)).toBeVisible();

  const fileRow = await findLatestFileRowByAccountId(userA.userId);
  expect(fileRow).not.toBeNull();
  const fileId = fileRow!.id;

  await page.getByRole("button", { name: /sign out/i }).click();
  await expect(page).toHaveURL(/sign-in/);

  // A second, completely unrelated account, created and torn down by
  // hand here (not the `user` fixture, which is userA and is torn down
  // automatically), the same pattern isolation.spec.ts uses.
  const userB = await createTestUser();
  try {
    await page.goto("/sign-in");
    await page.getByLabel(/email/i).fill(userB.email);
    await page.getByRole("button", { name: /send code/i }).click();
    const secret = await issueOtp(userB.userId);
    await page.getByRole("textbox", { name: /code/i }).fill(secret);
    await page.getByRole("button", { name: /verify/i }).click();
    await expect(page).toHaveURL("/");

    const cookies = await page.context().cookies();
    const sessionCookie = cookies.find((c) => c.name === SESSION_COOKIE_NAME);
    expect(
      sessionCookie,
      "userB's browser must carry a slate-session cookie after signing in"
    ).toBeTruthy();

    const renameAttempt = await attemptRenameRow(
      sessionCookie!.value,
      fileId,
      "hijacked.txt"
    );
    expect(
      renameAttempt.ok,
      "userB must not be able to rename userA's file"
    ).toBe(false);
    expect(renameAttempt.errorCode).toBe(401);

    const deleteAttempt = await attemptDeleteRow(sessionCookie!.value, fileId);
    expect(
      deleteAttempt.ok,
      "userB must not be able to delete userA's file"
    ).toBe(false);
    expect(deleteAttempt.errorCode).toBe(401);
  } finally {
    await deleteTestUser(userB.userId);
  }
});

// Complements the test above with the real UI surface: once user A
// shares a file, user B (now legitimately allowed to view and download
// it, per getFiles's Query.or on the `users` column) must still never be
// offered Rename, Share or Delete for it, only Download and Open. This
// exercises components/file-actions.tsx's file.isOwner check end to end
// via the actual share flow, not just the row-level permission.
test("a user a file is shared with can view and download it, but is never offered rename, share, or delete", async ({
  signedInPage: page,
}) => {
  const fileName = `shared-${Date.now()}.txt`;
  await page.setInputFiles('input[type="file"]', {
    name: fileName,
    mimeType: "text/plain",
    buffer: Buffer.from(fileName),
  });
  await expect(page.getByText(fileName)).toBeVisible({ timeout: 15_000 });

  // Scoped to <aside>: Task 12's dashboard TypeSummary also renders a
  // "Documents" link on "/", where this click happens.
  await page.locator("aside").getByRole("link", { name: "Documents" }).click();
  await expect(page).toHaveURL("/documents");
  const main = page.locator("main");
  await expect(main.getByText(fileName)).toBeVisible();

  const actionsButton = main.getByRole("button", {
    name: new RegExp(`actions for ${fileName}`, "i"),
  });

  const userB = await createTestUser();
  try {
    await actionsButton.click();
    await page.getByRole("menuitem", { name: /share/i }).click();
    await page.getByLabel(/emails/i).fill(userB.email);
    await page.getByRole("button", { name: /share/i }).click();
    // The share dialog closes its input on success; waiting for that
    // (rather than a fixed delay) is what proves the share actually
    // saved before switching identities below.
    await expect(page.getByLabel(/emails/i)).toHaveCount(0);

    await page.getByRole("button", { name: /sign out/i }).click();
    await expect(page).toHaveURL(/sign-in/);

    await page.goto("/sign-in");
    await page.getByLabel(/email/i).fill(userB.email);
    await page.getByRole("button", { name: /send code/i }).click();
    const secret = await issueOtp(userB.userId);
    await page.getByRole("textbox", { name: /code/i }).fill(secret);
    await page.getByRole("button", { name: /verify/i }).click();
    await expect(page).toHaveURL("/");

    // Scoped to <aside>, same reason as above: userB has just landed back
    // on the dashboard, where TypeSummary's own "Documents" link exists.
    await page
      .locator("aside")
      .getByRole("link", { name: "Documents" })
      .click();
    await expect(page).toHaveURL("/documents");
    await expect(main.getByText(fileName)).toBeVisible();

    await actionsButton.click();
    await expect(
      page.getByRole("menuitem", { name: /^rename$/i })
    ).toHaveCount(0);
    await expect(
      page.getByRole("menuitem", { name: /^share$/i })
    ).toHaveCount(0);
    await expect(
      page.getByRole("menuitem", { name: /^delete$/i })
    ).toHaveCount(0);
    await expect(
      page.getByRole("menuitem", { name: /download/i })
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: /open/i })
    ).toBeVisible();
  } finally {
    await deleteTestUser(userB.userId);
  }
});
