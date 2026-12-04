import { expect, test } from "@playwright/test";
import { ORIGIN, ready, resetData, sql } from "./helpers";

async function seedGaveUp(): Promise<number> {
  const db = sql();
  const [c] =
    await db`insert into clients (name, whatsapp_jid) values ('Sara Malik', '92311@s.whatsapp.net') returning id`;
  const [m] =
    await db`insert into messages (client_id, wa_message_id, direction, body, received_at, handled_at, attempts, needs_owner_since)
    values (${c!.id}, 'GAVE-1', 'in', 'Website kab tak live hogi?', now(), now(), 3, now()) returning id`;
  await db.end();
  return m!.id as number;
}

test("a message Nexi gave up on shows on Home until the owner clears it", async ({
  page,
}) => {
  await resetData();
  const id = await seedGaveUp();
  await page.goto("/");
  await ready(page);
  const card = page.getByTestId("needs-owner-card").filter({ visible: true });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("Sara Malik");
  await expect(card).toContainText("Website kab tak live hogi?");
  await card.getByRole("button", { name: "I answered it" }).click();
  await expect(page.getByTestId("needs-owner-card").filter({ visible: true })).toHaveCount(0);
  const db = sql();
  const [row] =
    await db`select needs_owner_since from messages where id = ${id}`;
  const [log] =
    await db`select action from audit_log where target = ${String(id)}`;
  await db.end();
  expect(row!.needs_owner_since).toBeNull();
  expect(log!.action).toBe("whatsapp.owner_answered");
});

test("clearing a message needs a session", async ({ playwright }) => {
  await resetData();
  const id = await seedGaveUp();
  const anon = await playwright.request.newContext({
    baseURL: ORIGIN,
    storageState: { cookies: [], origins: [] },
  });
  const res = await anon.post(`/api/messages/${id}/answered`, {
    headers: { origin: ORIGIN },
  });
  expect(res.status()).toBe(401);
});
