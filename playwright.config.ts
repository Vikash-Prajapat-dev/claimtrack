import { defineConfig, devices } from "@playwright/test";

// Runs against an already running app (docker compose up -d, or npm run dev).
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  // Logging in runs bcrypt, which takes seconds when several tests log in at once.
  expect: { timeout: 15_000 },
  use: { baseURL: process.env.APP_URL ?? "http://localhost:3009" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
