import { expect, test } from "@playwright/test";
import { TOTP } from "otpauth";
import { resetDb } from "./helpers";

test.beforeAll(async () => {
  await resetDb();
});

const owner = { name: "Owner", email: "owner@example.com", password: "correct-horse-battery-1" };

test("mismatched confirm password is caught before an account is created", async ({ page }) => {
  await page.goto("/setup");
  await page.getByLabel("Name").fill(owner.name);
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Password (12+ characters)").fill(owner.password);
  await page.getByLabel("Confirm password").fill("something-else-entirely");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Passwords do not match." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Create the owner account" })).toBeVisible();
});

test("owner signs up and goes straight to the QR code without typing the password again", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/setup");
  await page.getByLabel("Name").fill(owner.name);
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Password (12+ characters)").fill(owner.password);
  await page.getByLabel("Confirm password").fill(owner.password);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByRole("heading", { name: "Scan this code" })).toBeVisible();
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();

  // Signed in but 2FA not confirmed yet: the dashboard must still refuse. Production streams the
  // redirect inside the response, so check where it points and that no dashboard data is sent.
  const res = await page.request.get("/", { maxRedirects: 0 });
  const body = await res.text();
  if (res.status() === 307) expect(res.headers().location).toMatch(/\/setup$/);
  else expect(body).toContain("/setup");
  expect(body).not.toContain("Waiting for you");
  expect(body).not.toContain("Ask Nexi");
  const clients = await (await page.request.get("/clients", { maxRedirects: 0 })).text();
  expect(clients).not.toContain("active project");
  expect(clients).not.toContain("No clients yet");

  const code = new TOTP({ secret, digits: 6, period: 30 }).generate();
  await page.getByLabel("6-digit code").fill(code);
  await page.getByRole("button", { name: "Finish setup" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Waiting for you" })).toBeVisible();
});

test("a second sign-up is rejected with 403", async ({ request }) => {
  const res = await request.post("/api/auth/sign-up/email", {
    data: { name: "Intruder", email: "intruder@example.com", password: "another-long-password" },
    headers: { origin: "http://localhost:3100" },
  });
  expect(res.status()).toBe(403);
});
