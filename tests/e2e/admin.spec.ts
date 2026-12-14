// Needs a seeded database and its SEED_PASSWORD. It adds records, so never point it at real data.
import { expect, test, type Page } from "@playwright/test";

const password = process.env.SEED_PASSWORD ?? "";
const unique = String(Date.now()).slice(-8);

test.skip(!password, "Set SEED_PASSWORD to the seeded users' password");

async function logIn(page: Page, phone: string, secret = password) {
  await page.goto("/login");
  await page.getByLabel("Phone number").fill(phone);
  await page.getByLabel("Password").fill(secret);
  await page.getByRole("button", { name: "Log in" }).click();
}

test("a wrong password is refused, then the sixth try is locked out", async ({ page }) => {
  const phone = `91${unique}`; // nobody has this number
  await logIn(page, phone, "wrong-password");
  await expect(page.getByRole("alert").filter({ hasText: "Wrong phone number or password" })).toBeVisible();
  for (let i = 0; i < 5; i++) {
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByRole("button", { name: "Log in" })).toBeEnabled();
  }
  await expect(page.getByRole("alert").filter({ hasText: "Too many attempts" })).toBeVisible();
});

test("signed-out visitors are sent to the login page", async ({ page }) => {
  await page.goto("/admin/users");
  await expect(page).toHaveURL(/\/login$/);
});

test("the desk cannot open admin screens or write through the API", async ({ page }) => {
  await logIn(page, "9000000002");
  await expect(page.getByRole("heading", { name: "Welcome, Demo Desk" })).toBeVisible();
  await page.goto("/admin/payers");
  await expect(page).toHaveURL(/\/home$/);
  expect((await page.request.get("/api/payers")).status()).toBe(200);
  const write = await page.request.post("/api/payers", { data: { name: "Nope", kind: "TPA" } });
  expect(write.status()).toBe(403);
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get("/api/payers")).status()).toBe(401);
});

test("an admin sets up a payer, a reason code, the checklist and a user", async ({ page, browser }) => {
  await logIn(page, "9000000001");
  await page.getByRole("link", { name: "Insurers and TPAs" }).click();
  await page.getByRole("textbox", { name: "Name" }).first().fill(`Trial TPA ${unique}`);
  await page.getByRole("button", { name: "Add" }).click();
  const row = page.locator("details", { hasText: `Trial TPA ${unique}` });
  await expect(row).toContainText("pre-authorisation 60 min, final 180 min");
  await row.locator("summary").click();
  await row.getByLabel("Pre-authorisation deadline (minutes)").fill("45");
  await row.getByRole("button", { name: "Save" }).click();
  await expect(row).toContainText("pre-authorisation 45 min");

  await page.getByRole("link", { name: "Reason codes" }).click();
  await page.getByLabel("Code").fill(`TRIAL_${unique}`);
  await page.getByLabel("Description").first().fill("Trial reason");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.getByLabel(`TRIAL_${unique}`)).toHaveValue("Trial reason");

  await page.getByRole("link", { name: "Deadlines and checklist" }).click();
  const list = page.getByLabel("Documents, one per line");
  await list.fill(`ID proof\nTrial form ${unique}\n`);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.reload();
  await expect(list).toHaveValue(`ID proof\nTrial form ${unique}`);

  await page.getByRole("link", { name: "Users" }).click();
  await page.getByLabel("Name").first().fill(`Trial ${unique}`);
  await page.getByLabel("Phone number").fill(`92${unique}`);
  await page.getByLabel("Password").first().fill("trial-password-1");
  await page.getByRole("button", { name: "Add" }).click();
  const user = page.locator("details", { hasText: `Trial ${unique}` });
  await expect(user).toContainText("Insurance desk");

  // Deactivating someone ends the session they already have.
  const other = await (await browser.newContext()).newPage();
  await logIn(other, `92${unique}`, "trial-password-1");
  await expect(other).toHaveURL(/\/home$/);
  await user.locator("summary").click();
  await user.getByLabel("Can log in").uncheck();
  await user.getByRole("button", { name: "Save" }).click();
  await expect(user).toContainText("cannot log in");
  await other.reload();
  await expect(other).toHaveURL(/\/login$/);
});

test("the login screen switches to Hindi and back", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "हिन्दी" }).click();
  await expect(page.getByRole("heading", { name: "लॉग इन करें" })).toBeVisible();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
});
