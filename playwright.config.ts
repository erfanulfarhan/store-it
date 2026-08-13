import { defineConfig } from "@playwright/test";
import "dotenv/config";

// Playwright's own process is plain Node, so it does not pick up .env.local
// the way Next.js does. Load it explicitly before any fixture reads env.
import { config } from "dotenv";
config({ path: ".env.local" });

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
