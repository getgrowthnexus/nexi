import { expect, test } from "@playwright/test";
import { resetData, sql } from "./helpers";

test("Clients shows who needs you first, with their last message", async ({ page }) => {
  await resetData();
  const db = sql();
  const [a] = await db`insert into clients (name, whatsapp_jid) values ('Ali Khan', '92300@s.whatsapp.net') returning id`;
  const [b] = await db`insert into clients (name, whatsapp_jid) values ('Bina Shah', '92301@s.whatsapp.net') returning id`;
  await db`insert into clients (name, whatsapp_jid) values ('Chand Bibi', '92302@s.whatsapp.net')`;
  await db`insert into approvals (kind, payload, preview, reason) values ('client_reply', ${db.json({ clientId: a!.id, chatId: "x", text: "t" })}, 'A1', 'r')`;
  await db`insert into messages (client_id, wa_message_id, direction, body, received_at, needs_owner_since)
    values (${b!.id}, 'B-1', 'in', 'Invoice kab aayegi?', now() - interval '3 hours', now())`;
  await db.end();

  await page.goto("/clients");
  const pulses = page.getByTestId("client-pulse");
  await expect(pulses).toHaveText(["Needs your reply", "1 card waiting", "No messages yet"]);
  await expect(page.getByRole("link", { name: /Bina Shah/ })).toContainText("Last message 3 h ago: “Invoice kab aayegi?”");
  await expect(page.getByRole("list", { name: "Client health" })).toContainText("1 needs your reply");
});
