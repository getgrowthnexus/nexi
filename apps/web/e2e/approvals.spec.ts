import { expect, test, type Page } from "@playwright/test";
import { ORIGIN, ready, resetData, sql } from "./helpers";

async function seedApproval(): Promise<number> {
  const db = sql();
  const [c] = await db`insert into clients (name, whatsapp_jid) values ('Ali Khan', '92300@s.whatsapp.net') returning id`;
  const payload = { clientId: c!.id, chatId: "92300@s.whatsapp.net", text: "Logo 50 dollars ka hoga." };
  const [a] = await db`insert into approvals (kind, payload, preview, reason)
    values ('client_reply', ${db.json(payload)}, 'Logo 50 dollars ka hoga.', 'Asks for logo price') returning id`;
  await db.end();
  return a!.id as number;
}

async function freshOwner(_page: Page) {
  await resetData();
}

test("pending approval shows as a card and approving removes it", async ({ page }) => {
  await freshOwner(page);
  await seedApproval();
  await page.goto("/");
  const card = page.getByTestId("approval-card").filter({ visible: true });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("Ali Khan");
  await expect(card).toContainText("Logo 50 dollars ka hoga.");
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Nothing needs your approval right now.")).toBeVisible();
});

test("approving twice returns 409 the second time", async ({ page }) => {
  await freshOwner(page);
  const id = await seedApproval();
  const headers = { origin: ORIGIN };
  const first = await page.request.post(`/api/approvals/${id}`, { data: { decision: "approve" }, headers });
  const second = await page.request.post(`/api/approvals/${id}`, { data: { decision: "approve" }, headers });
  expect(first.status()).toBe(200);
  expect(second.status()).toBe(409);
});

test("approval API refuses requests without a session", async ({ playwright }) => {
  await resetData();
  const id = await seedApproval();
  const anon = await playwright.request.newContext({ baseURL: ORIGIN, storageState: { cookies: [], origins: [] } });
  const res = await anon.post(`/api/approvals/${id}`, { data: { decision: "approve" }, headers: { origin: ORIGIN } });
  expect(res.status()).toBe(401);
});

test("I1: a failed approval stays on Home with the reason and can be retried", async ({ page }) => {
  await resetData();
  const id = await seedApproval();
  const db = sql();
  await db`update approvals set status = 'failed', decided_at = now(), last_error = 'WhatsApp send failed: kill switch on' where id = ${id}`;
  await page.goto("/");
  await ready(page);
  const card = page.getByTestId("approval-card").filter({ visible: true });
  await expect(card).toContainText("Not sent");
  await expect(card).toContainText("kill switch on");
  await card.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Nothing needs your approval right now.")).toBeVisible();
  const [row] = await db`select status, last_error from approvals where id = ${id}`;
  await db.end();
  expect(row).toMatchObject({ status: "approved", last_error: null });
});

test("M4: a POST from another site is refused even with the owner's cookie", async ({ page }) => {
  await resetData();
  const id = await seedApproval();
  const res = await page.request.post(`/api/approvals/${id}`, { data: { decision: "approve" }, headers: { origin: "https://evil.example" } });
  expect(res.status()).toBe(403);
  const db = sql();
  const [row] = await db`select status from approvals where id = ${id}`;
  await db.end();
  expect(row!.status).toBe("pending");
});

test("Undo after Approve brings the card back and nothing is sent", async ({ page }) => {
  await freshOwner(page);
  const id = await seedApproval();
  await page.goto("/");
  await ready(page);
  const card = page.getByTestId("approval-card").filter({ visible: true });
  await card.getByRole("button", { name: "Approve" }).click();
  const toast = page.getByTestId("undo-toast");
  await expect(toast).toContainText("Reply to Ali Khan goes out in");
  await toast.getByRole("button", { name: /Undo/ }).click();
  await expect(toast).toContainText("Taken back");
  await expect(page.getByTestId("approval-card").filter({ visible: true })).toContainText("Logo 50 dollars ka hoga.");
  const db = sql();
  const [row] = await db`select status, decided_at from approvals where id = ${id}`;
  await db.end();
  expect(row).toMatchObject({ status: "pending", decided_at: null });
});

test("Undo is refused after the window", async ({ page }) => {
  await freshOwner(page);
  const id = await seedApproval();
  const db = sql();
  await db`update approvals set status = 'approved', decided_at = now() - interval '1 minute' where id = ${id}`;
  await db.end();
  const res = await page.request.post(`/api/approvals/${id}`, { data: { decision: "undo" }, headers: { origin: ORIGIN } });
  expect(res.status()).toBe(409);
});
