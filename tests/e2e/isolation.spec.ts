import {
  test,
  expect,
  createTestUser,
  deleteTestUser,
  issueOtp,
} from "./fixtures";

// The files table has rowSecurity ON and, as of the final review fix, no
// table-level read grant at all (scripts/setup-appwrite.ts). Reads
// therefore happen server side on the admin client, behind the Server
// Action boundary, and the database is deliberately not what separates
// tenants on read: the Query.or(accountId, users-contains-email) filter
// inside getFiles (lib/actions/file.actions.ts) is, with nothing
// underneath it. This test proves that filter actually isolates two
// real, unrelated accounts end to end: remove the filter (or replace it
// with an unfiltered listRows) and this test fails, because user B's
// listing would then include user A's file.
//
// Writes are a separate mechanism and ARE enforced by Appwrite itself,
// via the row-level update/delete permissions uploadFile grants the
// owner alone; tests/e2e/file-actions-security.spec.ts is the proof for
// that half, and it is unaffected by the read change.
test("a signed in user's file listing never includes another user's file", async ({
  signedInPage,
}) => {
  const secretFileName = `user-a-secret-${Date.now()}.txt`;

  await signedInPage.setInputFiles('input[type="file"]', {
    name: secretFileName,
    mimeType: "text/plain",
    buffer: Buffer.from(secretFileName),
  });
  await expect(signedInPage.getByText(secretFileName)).toBeVisible({
    timeout: 15_000,
  });

  // Confirm user A really can see their own file under Documents before
  // moving on, so a later "not visible" for user B is a real isolation
  // proof rather than a coincidence of the file never having listed at
  // all (broken upload, wrong file type, etc). Scoped to <aside>: Task
  // 12's dashboard TypeSummary also renders a "Documents" link on "/",
  // where this click happens.
  await signedInPage
    .locator("aside")
    .getByRole("link", { name: "Documents" })
    .click();
  await expect(signedInPage).toHaveURL("/documents");
  await expect(
    signedInPage.locator("main").getByText(secretFileName)
  ).toBeVisible();

  await signedInPage.getByRole("button", { name: /sign out/i }).click();
  await expect(signedInPage).toHaveURL(/sign-in/);

  // A second, completely unrelated account. Not the `user` fixture (that
  // is userA, torn down automatically), created and torn down by hand
  // here since this is the one test that needs two real identities.
  const userB = await createTestUser();
  try {
    await signedInPage.goto("/sign-in");
    await signedInPage.getByLabel(/email/i).fill(userB.email);
    await signedInPage.getByRole("button", { name: /send code/i }).click();
    const secret = await issueOtp(userB.userId);
    await signedInPage.getByRole("textbox", { name: /code/i }).fill(secret);
    await signedInPage.getByRole("button", { name: /verify/i }).click();
    await expect(signedInPage).toHaveURL("/");

    await signedInPage
      .locator("aside")
      .getByRole("link", { name: "Documents" })
      .click();
    await expect(signedInPage).toHaveURL("/documents");

    // Positive control: user B has uploaded nothing, so the listing must
    // render its real empty state here. Without this, the negative
    // assertion below would pass just as well if B's page had rendered an
    // error or nothing at all, which proves nothing about isolation.
    await expect(
      signedInPage.locator("main").getByText("Nothing here yet")
    ).toBeVisible();

    // The actual proof: user B's own listing, scoped to <main> so the
    // header's persisted upload status widget (see upload.spec.ts) can
    // never produce a false pass here either.
    await expect(
      signedInPage.locator("main").getByText(secretFileName)
    ).not.toBeVisible();
  } finally {
    await deleteTestUser(userB.userId);
  }
});
