import { expect, test } from "@playwright/test";
import { ready, resetData, sql } from "./helpers";

async function seedThree() {
  const db = sql();
  const [c] = await db`insert into clients (name, whatsapp_jid) values ('Ali Khan', '92300@s.whatsapp.net') returning id`;
  const [d] = await db`insert into clients (name, whatsapp_jid) values ('Bina Shah', '92301@s.whatsapp.net') returning id`;
  const reply = (clientId: number, text: string) => ({ clientId, chatId: "x@s.whatsapp.net", text });
  await db`insert into approvals (kind, payload, preview, reason, created_at) values
    ('client_reply', ${db.json(reply(c!.id, "First reply"))}, 'First reply', 'Oldest', now() - interval '3 hours'),
    ('client_reply', ${db.json(reply(d!.id, "Second reply"))}, 'Second reply', 'Middle', now() - interval '2 hours'),
    ('invoice', ${db.json({ clientId: c!.id })}, 'Invoice 40 USD', 'Invoice to send', now() - interval '1 hour')`;
  await db.end();
}

test.beforeEach(async () => {
  await resetData();
});

test("Home shows one decision at a time without page scroll, oldest first, with a counter", async ({ page }) => {
  await seedThree();
  await page.setViewportSize({ width: 1360, height: 800 });
  await page.goto("/");
  await ready(page);
  await expect(page.getByTestId("approval-card").filter({ visible: true })).toHaveCount(1);
  await expect(page.getByTestId("approval-card").filter({ visible: true })).toContainText("First reply");
  await expect(page.getByTestId("inbox-counter").filter({ visible: true })).toHaveText("1 / 3");
  // The page itself does not scroll.
  const scrolls = await page.evaluate(() => document.scrollingElement!.scrollHeight > window.innerHeight + 1);
  expect(scrolls).toBe(false);
});

test("arrow keys move, A approves and the next card takes its place", async ({ page }) => {
  await seedThree();
  await page.goto("/");
  await ready(page);
  await expect(page.getByTestId("inbox-counter").filter({ visible: true })).toHaveText("1 / 3");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("approval-card").filter({ visible: true })).toContainText("Second reply");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("approval-card").filter({ visible: true })).toContainText("First reply");
  await page.keyboard.press("a");
  await expect(page.getByTestId("inbox-counter").filter({ visible: true })).toHaveText("1 / 2");
  await expect(page.getByTestId("approval-card").filter({ visible: true })).toContainText("Second reply");
  const db = sql();
  const rows = await db`select preview, status from approvals order by created_at`;
  await db.end();
  expect(rows[0]).toMatchObject({ preview: "First reply", status: "approved" });
});

test("tabs filter by kind and keys do nothing while typing", async ({ page }) => {
  await seedThree();
  await page.goto("/");
  await ready(page);
  await page.getByRole("tab", { name: /Money/ }).click();
  await expect(page.getByTestId("approval-card").filter({ visible: true })).toContainText("Invoice 40 USD");
  await expect(page.getByTestId("inbox-counter").filter({ visible: true })).toHaveText("1 / 1");
  await page.getByLabel("Message to Nexi").filter({ visible: true }).fill("a");
  await page.getByLabel("Message to Nexi").filter({ visible: true }).press("a");
  const db = sql();
  const [{ n }] = await db`select count(*)::int as n from approvals where status = 'pending'`;
  await db.end();
  expect(n).toBe(3);
});

test("Nexi's decision list is shown as its own card", async ({ page }) => {
  const db = sql();
  await db`insert into chat_messages (role, body) values ('manager', ${"Boss, sab theek hai.\n\nAap ka decision chahiye\n- Deploy kahan karna hai?"})`;
  await db.end();
  await page.goto("/");
  await ready(page);
  await expect(page.getByText("Aap ka decision chahiye").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Deploy kahan karna hai?").filter({ visible: true })).toBeVisible();
});

test("Later hides a card into Snoozed and Show now brings it back", async ({ page }) => {
  await seedThree();
  await page.goto("/");
  await ready(page);
  await page.getByRole("button", { name: "Later" }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "3 hours" }).click();
  await expect(page.getByTestId("inbox-counter").filter({ visible: true })).toHaveText("1 / 2");
  await expect(page.getByTestId("approval-card").filter({ visible: true })).toContainText("Second reply");
  const db = sql();
  const [row] = await db`select snoozed_until from approvals where preview = 'First reply'`;
  expect(row!.snoozed_until).not.toBeNull();

  await page.getByRole("tab", { name: /Snoozed/ }).click();
  await expect(page.getByTestId("approval-card").filter({ visible: true })).toContainText("First reply");
  await page.getByRole("button", { name: "Show now" }).click();
  await expect.poll(async () => (await db`select snoozed_until from approvals where preview = 'First reply'`)[0]!.snoozed_until).toBeNull();
  await db.end();
});
