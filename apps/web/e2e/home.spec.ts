import { expect, test } from "@playwright/test";
import { openTeam, ready, resetData, sql } from "./helpers";

test.beforeEach(async ({ page }) => {
  await resetData();
});

test("shows the latest brief, PC status, and records the visit as a brief request", async ({ page }) => {
  const db = sql();
  const brief = { text: "Ali ne logo ka price poocha hai.", createdAt: "2026-11-27T03:00:00.000Z", since: "2026-11-26T03:00:00.000Z", pending: 0 };
  await db`insert into settings (key, value) values ('latestBrief', ${db.json(brief)})`;
  await page.goto("/");
  await expect(page.getByTestId("brief-text").filter({ visible: true })).toHaveText(brief.text);
  await ready(page);
  await openTeam(page);
  await expect(page.getByText("Waiting for your PC")).toBeVisible();
  await expect
    .poll(async () => (await db`select value from settings where key = 'briefRequest'`).length, { timeout: 10_000 })
    .toBe(1);
  await db.end();
});

test("owner message is saved and the Manager's reply arrives live", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Message to Nexi").filter({ visible: true }).fill("Kya update hai?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator("li", { hasText: "Kya update hai?" }).filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Nexi is thinking…")).toBeVisible();

  const db = sql();
  const [q] = await db`select id from chat_messages where role = 'owner'`;
  expect(q).toBeTruthy();
  // Stand in for the orchestrator answering.
  await db`insert into chat_messages (role, body) values ('manager', 'Sab theek hai, 1 approval baqi hai.')`;
  await db`update chat_messages set answered_at = now() where id = ${q!.id}`;
  await db.end();

  await expect(page.getByText("Sab theek hai, 1 approval baqi hai.")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("Nexi is thinking…")).toHaveCount(0);
});
