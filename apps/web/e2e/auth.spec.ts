import { expect, test } from "@playwright/test";
import { TOTP } from "otpauth";
import { resetDb } from "./helpers";

test.beforeAll(async () => {
  await resetDb();
});

const owner = { name: "Owner", email: "owner@example.com", password: "correct-horse-battery-1" };

test("owner signs up, is forced through TOTP setup, then reaches the dashboard", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/setup");
  await page.getByLabel("Name").fill(owner.name);
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Password (12+ characters)").fill(owner.password);
  await page.getByRole("button", { name: "Create account" }).click();

  // Signed in but no 2FA yet: the dashboard must refuse and send us to setup.
  await expect(page.getByRole("heading", { name: "Turn on two-factor login" })).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(/\/setup$/);

  await page.getByLabel("Password").fill(owner.password);
  await page.getByRole("button", { name: "Continue" }).click();
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  const code = new TOTP({ secret, digits: 6, period: 30 }).generate();
  await page.getByLabel("6-digit code").fill(code);
  await page.getByRole("button", { name: "Finish setup" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Nexi" })).toBeVisible();
});

test("a second sign-up is rejected with 403", async ({ request }) => {
  const res = await request.post("/api/auth/sign-up/email", {
    data: { name: "Intruder", email: "intruder@example.com", password: "another-long-password" },
    headers: { origin: "http://localhost:3100" },
  });
  expect(res.status()).toBe(403);
});
