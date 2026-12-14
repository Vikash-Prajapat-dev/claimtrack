import { defineConfig, devices } from "@playwright/test";

// The tests ADD claims, payers and users, and claim history cannot be deleted. Run them only against a
// throwaway database (see README.md). The default port is 3010, so they never hit the real app on 3009.
const baseURL = process.env.APP_URL ?? "http://localhost:3010";
const ci = Boolean(process.env.CI);

if (ci && !process.env.SEED_PASSWORD) throw new Error("SEED_PASSWORD is missing: tests would be skipped");

export default defineConfig({
  testDir: "tests/e2e",
  // The full claim journeys take over a minute on a slow PC with several tests running.
  timeout: 180_000,
  // Logging in runs bcrypt, which takes seconds when several tests log in at once.
  expect: { timeout: 15_000 },
  forbidOnly: ci,
  reporter: ci ? [["line"], ["html", { open: "never" }]] : "list",
  use: { baseURL, trace: ci ? "retain-on-failure" : "off" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // CI starts the built app itself. Locally you start it, so you choose the database.
  webServer: ci
    ? { command: `npx next start -p ${new URL(baseURL).port}`, url: `${baseURL}/api/health`, timeout: 120_000 }
    : undefined,
});
