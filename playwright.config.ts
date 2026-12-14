import { defineConfig, devices } from "@playwright/test";

// Runs against an already running app (docker compose up -d, or npm run dev).
export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: process.env.APP_URL ?? "http://localhost:3009" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
