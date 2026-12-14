// Watches one countdown go green, amber, then red. It takes about two minutes on purpose.
// Needs a seeded database and its SEED_PASSWORD. It adds records, so never point it at real data.
import { expect, test } from "@playwright/test";
import { logIn, password } from "./helpers";

test.skip(!password, "Set SEED_PASSWORD to the seeded users' password");

test("a logged pre-authorisation turns amber and then red on the board", async ({ page, browser }) => {
  test.setTimeout(300_000);
  const unique = String(Date.now()).slice(-7);

  // An insurer with a two-minute deadline, so the whole countdown fits in a test.
  const admin = await (await browser.newContext()).newPage();
  await logIn(admin, "9000000001");
  const made = await admin.request.post("/api/payers", {
    data: { name: `Quick Test TPA ${unique}`, kind: "TPA", preauthMinutes: 2 },
  });
  expect(made.status()).toBe(201);
  const { payer } = await made.json();

  await logIn(page, "9000000002");
  const patient = `Countdown ${unique}`;
  const created = await page.request.post("/api/claims", {
    data: { patientName: patient, payerId: payer.id, policyNo: "E2E", estimatedPaise: "5000000", consent: true },
  });
  const { claim } = await created.json();
  await page.goto(`/claims/${claim.id}`);
  const entry = page.locator("form", { has: page.getByLabel("What happened") }).first();
  await entry.getByLabel("What happened").selectOption({ label: "Pre-authorisation sent" });
  await entry.getByRole("button", { name: "Record" }).click();
  await expect(page.locator("h1 + p")).toHaveText("Pre-authorisation pending");

  // The page is left open and never reloaded.
  await page.goto("/board");
  const row = page.locator("li[data-level]", { hasText: patient });
  await expect(row).toHaveAttribute("data-level", "green");
  await expect(row).toHaveAttribute("data-level", "amber", { timeout: 120_000 });
  await expect(row).toHaveAttribute("data-level", "red", { timeout: 60_000 });
  await expect(row).toContainText("overdue");
});
