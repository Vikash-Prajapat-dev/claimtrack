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
