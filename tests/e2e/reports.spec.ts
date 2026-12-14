// Needs a seeded database and its SEED_PASSWORD. It erases a patient, so never point it at real data.
import { readFile } from "node:fs/promises";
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

test("the manager reads the reports and downloads the CSV", async ({ page }) => {
  await logIn(page, "9000000004");
  await page.getByRole("link", { name: "Reports" }).click();
  for (const heading of ["Pre-authorisation and enhancement times", "Final authorisation times", "Rejections"]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }
  await expect(page.getByText(/Due from insurers ₹/)).toBeVisible();
  await expect(page.getByRole("cell", { name: "Demo Insurance Co" }).first()).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download CSV" }).click();
  const csv = await readFile((await (await download).path())!, "utf8");
  expect(csv.split("\r\n")[0]).toContain("claim_no,status,payer");
  expect(csv.split("\r\n").length).toBeGreaterThan(60);
});

test("the desk has no reports", async ({ page }) => {
  await logIn(page, "9000000002");
  await page.goto("/reports");
  await expect(page).toHaveURL(/\/home$/);
  expect((await page.request.get("/api/export/claims.csv")).status()).toBe(403);
});

test("the admin exports and erases a patient, and the audit log shows it", async ({ page, browser }) => {
  const desk = await (await browser.newContext()).newPage();
  await logIn(desk, "9000000002");
  const phone = `93${String(Date.now()).slice(-8)}`;
  const { payers } = await (await desk.request.get("/api/payers")).json();
  const created = await desk.request.post("/api/claims", {
    data: {
      patientName: "Erase Me", patientPhone: phone, payerId: payers[0].id,
      policyNo: "SECRET-POLICY", estimatedPaise: "100", consent: true,
    },
  });
  const { claim } = await created.json();

  await logIn(page, "9000000001");
  await page.goto(`/admin/patients?q=${phone}`);
  await expect(page.getByText(`Erase Me · ${phone}`)).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download their data" }).click();
  const data = JSON.parse(await readFile((await (await download).path())!, "utf8"));
  expect(data.patient.claims[0].policyNo).toBe("SECRET-POLICY");

  const erase = async () => {
    await page.locator("summary", { hasText: "Erase patient details" }).click();
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Erase patient details" }).click();
  };
  // A draft claim does not block erasing.
  await erase();
  await expect(page.getByText("No patient found.")).toBeVisible();

  await desk.goto(`/claims/${claim.id}`);
  await expect(desk.getByText("SECRET-POLICY")).toHaveCount(0);
  await expect(desk.getByText(phone)).toHaveCount(0);

  await page.getByRole("link", { name: "Audit log" }).click();
  await expect(page.getByText(/Patient details erased · Patient/).first()).toBeVisible();
  await page.getByLabel("Action").selectOption("EXPORT");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page.getByText(/Data exported · Patient/).first()).toBeVisible();
  await expect(page.getByText(/Patient details erased · Patient/)).toHaveCount(0);
});
