import { expect, test } from "@playwright/test";
import { ready, resetData, sql } from "./helpers";

test("Activity tells what happened in plain words, newest first, and filters by kind", async ({ page }) => {
  await resetData();
  const db = sql();
  const [c] = await db`insert into clients (name, whatsapp_jid) values ('Meirah M', '92300@s.whatsapp.net') returning id`;
  const [m] = await db`insert into messages (client_id, wa_message_id, direction, body, received_at) values (${c!.id}, 'A-1', 'in', 'hi', now()) returning id`;
  await db`insert into audit_log (actor, action, target, at) values
    ('whatsapp-client', 'whatsapp.received', ${String(m!.id)}, now() - interval '3 minutes'),
    ('manager', 'agent.ok', null, now() - interval '2 minutes'),
    ('whatsapp-client', 'whatsapp.reply_drafted', ${String(m!.id)}, now() - interval '1 minute'),
    ('owner', 'agent.switched_off', 'dona', now())`;
  await db`update audit_log set details = '{"minutes": 60}'::jsonb where action = 'agent.switched_off'`;
  await db.end();

  await page.goto("/activity");
  await ready(page);
  const items = page.getByTestId("activity-item").filter({ visible: true });
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText("You turned Dona off for 1 hour");
  await expect(items.nth(1)).toContainText("Dona drafted a reply for Meirah M");
  await expect(items.nth(2)).toContainText("Meirah M sent a message");

  await page.getByRole("link", { name: "You", exact: true }).click();
  await expect(page.getByTestId("activity-item").filter({ visible: true })).toHaveCount(1);
});

test("the week's impact shows on Activity and as a line on Home", async ({ page }) => {
  await resetData();
  const db = sql();
  await db`insert into audit_log (actor, action, target) values
    ('whatsapp-client', 'whatsapp.analyzed', '1'), ('whatsapp-client', 'whatsapp.analyzed', '2'), ('whatsapp-client', 'whatsapp.analyzed', '3'),
    ('reply-writer', 'whatsapp.reply_drafted', '1')`;
  await db.end();
  await page.goto("/activity");
  const card = page.getByTestId("impact-card").filter({ visible: true });
  await expect(card).toContainText("3 messages read");
  await expect(card).toContainText("1 replies drafted");
  await expect(card).toContainText("~10 min");
  await page.goto("/");
  await expect(page.getByTestId("impact-line").filter({ visible: true })).toContainText("4 things");
});
