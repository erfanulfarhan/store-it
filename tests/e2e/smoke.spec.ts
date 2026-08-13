import { test, expect } from "./fixtures";

test("the sign in page renders", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
});

test("a test user can be created and torn down", async ({ user }) => {
  expect(user.email).toContain("@example.com");
});
