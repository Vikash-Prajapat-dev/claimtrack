// Needs a seeded database and its SEED_PASSWORD. It adds claims, so never point it at real data.
import { expect, test, type Page } from "@playwright/test";

const password = process.env.SEED_PASSWORD ?? "";
test.skip(!password, "Set SEED_PASSWORD to the seeded users' password");

const unique = String(Date.now()).slice(-7);
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

async function logIn(page: Page, phone: string) {
  await page.goto("/login");
  await page.getByLabel("Phone number").fill(phone);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/home$/);
}

/** A claim whose pre-authorisation went out some minutes ago, to a payer that has 60 minutes. */
async function sentClaim(page: Page, patient: string, minutesAgo: number): Promise<string> {
  const { payers } = await (await page.request.get("/api/payers")).json();
  const payerId = payers.find((payer: { name: string }) => payer.name === "Demo Insurance Co").id;
  const created = await page.request.post("/api/claims", {
    data: { patientName: patient, payerId, policyNo: "E2E", estimatedPaise: "10000000", consent: true },
  });
  const { claim } = await created.json();
  const sent = await page.request.post(`/api/claims/${claim.id}/events`, {
    data: { kind: "PRE_AUTH_SENT", at: ago(minutesAgo) },
  });
  expect(sent.status()).toBe(201);
  return claim.id;
}

async function record(page: Page, kind: string, amount?: string) {
  const form = page.locator("form", { has: page.getByLabel("What happened") }).first();
  await form.getByLabel("What happened").selectOption({ label: kind });
  if (amount) await form.getByLabel("Amount (₹)").fill(amount);
  await form.getByRole("button", { name: "Record" }).click();
  await expect(page.locator("ol li").filter({ hasText: kind })).not.toHaveCount(0);
}

test("from the countdown to the shortfall", async ({ page, browser }) => {
  await logIn(page, "9000000002");
  const amber = `Amber ${unique}`;
  const red = `Red ${unique}`;
  const amberId = await sentClaim(page, amber, 50);
  const redId = await sentClaim(page, red, 70);

  await page.goto("/board");
  const row = (name: string) => page.locator("li[data-level]", { hasText: name });
  await expect(row(amber)).toHaveAttribute("data-level", "amber");
  await expect(row(red)).toHaveAttribute("data-level", "red");
  await expect(row(red)).toContainText("overdue");
  // The countdown moves by itself.
  const before = await row(amber).locator(".font-mono").innerText();
  await expect(row(amber).locator(".font-mono")).not.toHaveText(before);
  // Most urgent first.
  const names = await page.locator("li[data-level]").allInnerTexts();
  expect(names.findIndex((text) => text.includes(red))).toBeLessThan(names.findIndex((text) => text.includes(amber)));

  // A reply recorded elsewhere leaves the board without a reload.
  const other = await (await browser.newContext()).newPage();
  await logIn(other, "9000000003");
  const reply = await other.request.post(`/api/claims/${redId}/events`, {
    data: { kind: "PRE_AUTH_APPROVED", amountPaise: "100" },
  });
  expect(reply.status()).toBe(201);
  await expect(row(red)).toHaveCount(0, { timeout: 20_000 });

  await page.goto(`/claims/${amberId}`);
  await record(page, "Query raised by insurer");
  await page.goto("/board");
  await expect(row(amber)).toContainText("clock stopped");
  await page.goto(`/claims/${amberId}`);
  await record(page, "Query answered");
  await record(page, "Pre-authorisation approved", "90000");
  await record(page, "Final bill sent", "100000");
  await page.goto("/board");
  await expect(row(amber)).toContainText("Final authorisation");
  await page.goto(`/claims/${amberId}`);
  await record(page, "Final authorisation approved", "90000");

  // Billing records the money.
  const billing = other;
  await billing.goto(`/claims/${amberId}`);
  const payment = billing.locator("form", { has: billing.getByLabel("Amount received (₹)") }).first();
  await payment.getByLabel("Amount received (₹)").fill("85000");
  await payment.getByLabel("Deductions (₹)").fill("6000");
  await payment.getByLabel("Deduction reason").selectOption("CO_PAY");
  await payment.getByRole("button", { name: "Record payment" }).click();
  await expect(payment.getByRole("alert")).toContainText("more than the approved amount");
  await payment.getByLabel("Deductions (₹)").fill("3000");
  await payment.getByLabel("TDS withheld (₹)").fill("2000");
  await payment.getByRole("button", { name: "Record payment" }).click();
  await expect(billing.getByTestId("shortfallPaise")).toContainText("₹13,000.00");
  await expect(billing.getByTestId("outstandingPaise")).toContainText("₹0.00");

  // Correcting the payment replaces it in the totals.
  await billing.getByText("Correct the last payment").click();
  const fix = billing.locator("details", { hasText: "Correct the last payment" });
  await fix.getByLabel("Amount received (₹)").fill("80000");
  await fix.getByLabel("Note").fill("Typed wrongly");
  await fix.getByRole("button", { name: "Record payment" }).click();
  await expect(billing.getByTestId("receivedPaise")).toContainText("₹80,000.00");
  await expect(billing.getByTestId("outstandingPaise")).toContainText("₹10,000.00");
  await expect(billing.getByTestId("shortfallPaise")).toContainText("₹10,000.00");
  await expect(billing.getByTestId("tdsPaise")).toContainText("₹0.00");

  await billing.goto("/payments");
  await expect(billing.getByRole("link", { name: new RegExp(amber) })).toContainText("due ₹10,000.00");
});

test("the board is closed to billing and admin", async ({ page }) => {
  await logIn(page, "9000000003");
  await page.goto("/board");
  await expect(page).toHaveURL(/\/home$/);
  expect((await page.request.get("/api/board")).status()).toBe(403);
});
