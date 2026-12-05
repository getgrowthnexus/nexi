import { expect, test } from "@playwright/test";
import { ready, resetData, sql } from "./helpers";

test.beforeEach(async () => {
  await resetData();
});

test("Ctrl+K opens a client by name", async ({ page }) => {
  const db = sql();
  const [c] = await db`insert into clients (name, whatsapp_jid) values ('Meirah M', '92300@s.whatsapp.net') returning id`;
  await db.end();
  await page.goto("/code");
  await ready(page);
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: "Search or ask Nexi" }).fill("meirah");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/clients/${c!.id}$`));
});

test("Ctrl+K pauses everyone, and text that matches nothing is sent to Nexi", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await page.keyboard.press("Control+k");
  const box = page.getByRole("combobox", { name: "Search or ask Nexi" });
  await box.fill("pause all");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("Everything is paused");
  const db = sql();
  await expect.poll(async () => ((await db`select value from settings where key = 'agentSwitches'`)[0]?.value as { all?: unknown })?.all).toBeTruthy();

  await page.getByRole("button", { name: "Search" }).first().click();
  await page.getByRole("combobox", { name: "Search or ask Nexi" }).fill("Meirah ka kya haal hai");
  await page.getByRole("option", { name: /Ask Nexi/ }).click();
  await expect.poll(async () => (await db`select body from chat_messages where role = 'owner'`).map((r) => r.body)).toContain("Meirah ka kya haal hai");
  await db.end();
});
