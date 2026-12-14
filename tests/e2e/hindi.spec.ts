// Opens every signed-in screen in Hindi and looks for untranslated message keys.
import { expect, test, type Page } from "@playwright/test";
import { logIn, password } from "./helpers";

test.skip(!password, "Set SEED_PASSWORD to the seeded users' password");

// A missing message is shown as its key, such as "claim.history".
const rawKey =
  /\b(appHome|audit|board|claim|clock|common|demo|errors|events|fields|login|nav|patients|payers|payments|reasons|reports|roles|settings|stages|status|users)\.[a-zA-Z_]{2,}/;

async function checkScreens(page: Page, phone: string, paths: string[], baseURL: string) {
  await logIn(page, phone);
  await page.context().addCookies([{ name: "locale", value: "hi", url: baseURL }]);
  for (const path of paths) {
    await page.goto(path);
    await expect(page, path).toHaveURL(new RegExp(`${path}$`));
    await expect(page.locator("html")).toHaveAttribute("lang", "hi");
    await expect(page.locator("main"), path).toContainText(/[ऀ-ॿ]{3}/);
    expect(await page.locator("body").innerText(), path).not.toMatch(rawKey);
  }
}

test("desk screens are in Hindi", async ({ page, baseURL }) => {
  await logIn(page, "9000000002");
  const { claims } = await (await page.request.get("/api/claims")).json();
  await page.context().clearCookies();
  await checkScreens(page, "9000000002", ["/home", "/board", "/claims", "/claims/new", `/claims/${claims[0].id}`], baseURL!);
});

test("billing and manager screens are in Hindi", async ({ page, browser, baseURL }) => {
  await checkScreens(page, "9000000003", ["/payments", "/claims"], baseURL!);
  const manager = await (await browser.newContext()).newPage();
  await checkScreens(manager, "9000000004", ["/reports", "/board"], baseURL!);
});

test("admin screens are in Hindi", async ({ page, baseURL }) => {
  const paths = ["payers", "reason-codes", "settings", "users", "patients", "audit"].map((name) => `/admin/${name}`);
  await checkScreens(page, "9000000001", paths, baseURL!);
});
