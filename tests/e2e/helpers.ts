import { expect, type Page } from "@playwright/test";

export const password = process.env.SEED_PASSWORD ?? "";

export async function logIn(page: Page, phone: string) {
  await page.goto("/login");
  await page.getByLabel("Phone number").fill(phone);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/home$/);
}
