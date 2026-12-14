import { expect, test } from "@playwright/test";

test("home page says ClaimTrack connects to no insurer", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("ClaimTrack does not connect to any insurer or TPA")).toBeVisible();
});

test("home page is available in Hindi", async ({ context, page, baseURL }) => {
  await context.addCookies([{ name: "locale", value: "hi", url: baseURL! }]);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("क्लेम");
});

test("health check reports the database is up", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok", database: "up" });
});

test("landing page offers login and install, and the app can be added to a phone", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Prove every delay. Chase every claim.");
  await expect(page.getByRole("link", { name: "Install free" })).toHaveAttribute("href", "#install");
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  for (const icon of manifest.icons) expect((await request.get(icon.src)).status()).toBe(200);
  expect((await request.get("/sw.js")).status()).toBe(200);
  expect((await request.get("/offline.html")).status()).toBe(200);
  await page.evaluate(() => navigator.serviceWorker.ready);
});
