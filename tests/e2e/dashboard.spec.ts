import { test, expect } from "./fixtures";

// Uses the signedInPage fixture (tests/e2e/fixtures.ts) rather than
// repeating the sign-in flow inline: signedInPage already runs the real
// OTP sign in and lands on "/", which is exactly the dashboard this spec
// exercises.
test("the dashboard reflects an uploaded file", async ({ signedInPage }) => {
  await expect(signedInPage.getByText(/0 B of 2 GB/)).toBeVisible();

  await signedInPage.setInputFiles('input[type="file"]', {
    name: "report.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("x".repeat(1024)),
  });

  await expect(signedInPage.getByText("report.txt")).toBeVisible({
    timeout: 15_000,
  });
  await expect(signedInPage.getByText(/1 KB of 2 GB/)).toBeVisible();
  await expect(signedInPage.getByText(/1 file/)).toBeVisible();
});
