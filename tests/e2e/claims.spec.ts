// Needs a seeded database and its SEED_PASSWORD. It adds claims, so never point it at real data.
import { expect, test, type Page } from "@playwright/test";

const password = process.env.SEED_PASSWORD ?? "";
test.skip(!password, "Set SEED_PASSWORD to the seeded users' password");

async function logIn(page: Page, phone: string) {
  await page.goto("/login");
  await page.getByLabel("Phone number").fill(phone);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/home$/);
}

test("the desk logs a pre-authorisation through query, answer, approval and correction", async ({ page }) => {
  await logIn(page, "9000000002");
  const patient = `Trial Patient ${String(Date.now()).slice(-8)}`;
  await page.goto("/claims/new");
  await page.getByLabel("Patient name").fill(patient);
  await page.getByLabel("Insurer or TPA").selectOption({ label: "Demo Insurance Co" });
  await page.getByLabel("Policy number").fill("TRIAL-1");
  await page.getByLabel("Estimated cost (₹)").fill("1,25,000.50");
  await page.getByLabel(/has been told/).check();
  await page.getByRole("button", { name: "Create claim" }).click();
  await expect(page).toHaveURL(/\/claims\/(?!new)[a-z0-9]+$/);
  await expect(page.getByText("₹1,25,000.50")).toBeVisible();
  await expect(page.getByText("Draft")).toBeVisible();

  const entry = page.locator("form", { has: page.getByRole("button", { name: "Record" }) }).first();
  const record = async (kind: string, status: string) => {
    await entry.getByLabel("What happened").selectOption({ label: kind });
    await entry.getByRole("button", { name: "Record" }).click();
    await expect(page.locator("h1 + p")).toHaveText(status);
  };
  await record("Pre-authorisation sent", "Pre-authorisation pending");
  await expect(page.getByText(/6\d? min left, due|59 min left, due/)).toBeVisible();
  await record("Query raised by insurer", "Query to answer");
  await expect(page.getByText(/Clock stopped by a query/)).toBeVisible();
  await record("Query answered", "Pre-authorisation pending");

  await entry.getByLabel("What happened").selectOption({ label: "Pre-authorisation approved" });
  await entry.getByLabel("Amount (₹)").fill("90000");
  await entry.getByRole("button", { name: "Record" }).click();
  await expect(page.getByText(/Answered in \d+ min, in time/)).toBeVisible();

  await page.getByText("Correct the last entry").click();
  const fix = page.locator("details", { hasText: "Correct the last entry" });
  await fix.getByLabel("What happened").selectOption({ label: "Pre-authorisation approved" });
  await fix.getByLabel("Amount (₹)").fill("95000");
  await fix.getByLabel("Note").fill("Amount typed wrongly");
  await fix.getByRole("button", { name: "Record" }).click();
  await expect(page.getByText("₹95,000.00").first()).toBeVisible();
  await expect(page.locator("li.line-through")).toContainText("₹90,000.00");

  // Documents: a real PDF is accepted and served back, a fake one is refused.
  const item = page.locator("li", { hasText: "ID proof" });
  await item.getByText("Update").click();
  await item.locator('input[type="file"]').setInputFiles({ name: "id.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html>") });
  await item.getByRole("button", { name: "Upload file" }).click();
  await expect(item.getByRole("alert")).toContainText("PDF, JPG or PNG");
  const pdf = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(2 * 1024 * 1024)]);
  await item.locator('input[type="file"]').setInputFiles({ name: "id.pdf", mimeType: "application/pdf", buffer: pdf });
  await item.getByRole("button", { name: "Upload file" }).click();
  const link = item.getByRole("link", { name: "View file" });
  await expect(link).toBeVisible();
  const file = await page.request.get((await link.getAttribute("href"))!);
  expect(file.status()).toBe(200);
  expect((await file.body()).length).toBe(pdf.length);

  const claimUrl = page.url();
  await page.goto(`/claims?q=${encodeURIComponent(patient)}`);
  await expect(page.getByRole("link", { name: new RegExp(patient) })).toBeVisible();

  // The manager reads but cannot change.
  await page.getByRole("button", { name: "Log out" }).click();
  await logIn(page, "9000000004");
  await page.goto(claimUrl);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Record" })).toHaveCount(0);
  await expect(page.getByText("Update")).toHaveCount(0);
});

test("the admin has no access to patient records", async ({ page }) => {
  await logIn(page, "9000000001");
  await page.goto("/claims");
  await expect(page).toHaveURL(/\/home$/);
  expect((await page.request.get("/api/claims")).status()).toBe(403);
});
