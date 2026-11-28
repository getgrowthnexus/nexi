import { expect, test } from "@playwright/test";
import { ORIGIN, ready, resetData, sql } from "./helpers";

const headers = { origin: ORIGIN };
const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/device-1", keys: { p256dh: "BPkey", auth: "authkey" } };

test.beforeEach(async () => {
  await resetData();
  const db = sql();
  await db`truncate table push_subscriptions`;
  await db.end();
});

test("the app is installable: manifest and service worker are served", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ name: "Nexi", short_name: "Nexi", display: "standalone", start_url: "/" });
  expect(manifest.icons.length).toBeGreaterThan(0);
  const sw = await request.get("/sw.js");
  expect(sw.status()).toBe(200);
  expect(await sw.text()).toContain("showNotification");
});

test("a device subscription is saved once and can be removed", async ({ page }) => {
  for (let i = 0; i < 2; i++) {
    const res = await page.request.post("/api/push/subscribe", { data: sub, headers });
    expect(res.status()).toBe(200);
  }
  const db = sql();
  expect(await db`select endpoint from push_subscriptions`).toHaveLength(1);
  const del = await page.request.delete("/api/push/subscribe", { data: { endpoint: sub.endpoint }, headers });
  expect(del.status()).toBe(200);
  expect(await db`select endpoint from push_subscriptions`).toHaveLength(0);
  await db.end();
});

test("subscribing needs a session and a valid subscription", async ({ page, playwright }) => {
  const bad = await page.request.post("/api/push/subscribe", { data: { endpoint: "not-a-url" }, headers });
  expect(bad.status()).toBe(400);
  // M9: only browser push services; an internal address is refused.
  const internal = await page.request.post("/api/push/subscribe", { data: { ...sub, endpoint: "https://127.0.0.1/x" }, headers });
  expect(internal.status()).toBe(400);
  const anon = await playwright.request.newContext({ baseURL: ORIGIN, storageState: { cookies: [], origins: [] } });
  expect((await anon.post("/api/push/subscribe", { data: sub, headers })).status()).toBe(401);
});

test("Settings offers phone alerts when the browser has not decided yet", async ({ page }) => {
  // Headless Chrome always reports "denied"; a fresh phone browser reports "default".
  await page.addInitScript(() => Object.defineProperty(Notification, "permission", { get: () => "default" }));
  await page.goto("/settings");
  await ready(page);
  const section = page.getByRole("region", { name: "Phone alerts" });
  await expect(section).toBeVisible();
  await expect(section.getByRole("button", { name: /Turn on phone alerts|Phone alerts are on/ })).toBeVisible();
});

test("Settings explains when the browser blocks notifications", async ({ page }) => {
  await page.goto("/settings");
  await ready(page);
  await expect(page.getByRole("region", { name: "Phone alerts" })).toContainText(/blocked|cannot show alerts/);
});
