import { expect, test } from "@playwright/test";
import { resetDb } from "./helpers";
import { E2E_SETUP_TOKEN } from "../playwright.config";

test.beforeAll(async () => {
  await resetDb();
});

const owner = { name: "Owner", email: "owner@example.com", password: "correct-horse-battery-1" };

test("I4: without the server's setup code nobody can create the owner account", async ({ request }) => {
  const noCode = await request.post("/api/auth/sign-up/email", {
    data: { name: "Scanner", email: "scanner@example.com", password: "scanner-password-1" },
    headers: { origin: "http://localhost:3100" },
  });
  expect(noCode.status()).toBe(403);
  const wrong = await request.post("/api/auth/sign-up/email", {
    data: { name: "Scanner", email: "scanner@example.com", password: "scanner-password-1" },
    headers: { origin: "http://localhost:3100", "x-nexi-setup-token": "guess" },
  });
  expect(wrong.status()).toBe(403);
});

test("mismatched confirm password is caught before an account is created", async ({ page }) => {
  await page.goto("/setup");
  await page.getByLabel("Name").fill(owner.name);
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Password (12+ characters)").fill(owner.password);
  await page.getByLabel("Confirm password").fill("something-else-entirely");
  await page.getByLabel("Setup code").fill(E2E_SETUP_TOKEN);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Passwords do not match." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Create the owner account" })).toBeVisible();
});

test("owner signs up and lands on Home; sign out and back in with email and password only", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/setup");
  await page.getByLabel("Name").fill(owner.name);
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Password (12+ characters)").fill(owner.password);
  await page.getByLabel("Confirm password").fill(owner.password);
  await page.getByLabel("Setup code").fill(E2E_SETUP_TOKEN);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByLabel("Message to Nexi").filter({ visible: true })).toBeVisible();

  // Signed in: /setup sends the owner home instead of a second form.
  await page.goto("/setup");
  await expect(page).toHaveURL(/\/$/);

  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Password").fill(owner.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByLabel("Message to Nexi").filter({ visible: true })).toBeVisible();
});

test("a wrong password is refused", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Password").fill("not-the-password-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test("a second sign-up is rejected with 403", async ({ request }) => {
  const res = await request.post("/api/auth/sign-up/email", {
    data: { name: "Intruder", email: "intruder@example.com", password: "another-long-password" },
    // Correct setup code, so this checks the "only one owner" rule itself.
    headers: { origin: "http://localhost:3100", "x-nexi-setup-token": E2E_SETUP_TOKEN },
  });
  expect(res.status()).toBe(403);
});
