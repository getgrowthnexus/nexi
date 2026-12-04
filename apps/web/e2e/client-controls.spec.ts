import { expect, test } from "@playwright/test";
import { ready, resetData, sql } from "./helpers";

async function seed() {
  const db = sql();
  const [a] = await db`insert into clients (name, whatsapp_jid) values ('Ali Khan', '92300@s.whatsapp.net') returning id`;
  const [b] = await db`insert into clients (name, whatsapp_jid) values ('Bina Shah', '92301@s.whatsapp.net') returning id`;
  const reply = (clientId: number) => ({ clientId, chatId: "x@s.whatsapp.net", text: "t" });
  await db`insert into approvals (kind, payload, preview, reason) values
    ('client_reply', ${db.json(reply(a!.id))}, 'A1', 'r'),
    ('client_reply', ${db.json(reply(a!.id))}, 'A2', 'r'),
    ('client_reply', ${db.json(reply(b!.id))}, 'B1', 'r')`;
  await db.end();
  return { ali: a!.id as number };
}

test.beforeEach(async () => {
  await resetData();
});

test("monitor only and snooze are saved per client", async ({ page }) => {
  const { ali } = await seed();
  await page.goto(`/clients/${ali}`);
  await ready(page);
  const controls = page.getByTestId("client-controls").filter({ visible: true });
  await controls.getByRole("switch").click();
  await expect(controls.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await controls.getByRole("button", { name: "Snooze", exact: true }).click();
  await expect(page.getByTestId("snooze-status").filter({ visible: true })).toContainText("Snoozed until");
  const db = sql();
  const [row] = await db`select monitor_only, snoozed_until from clients where id = ${ali}`;
  await db.end();
  expect(row!.monitor_only).toBe(true);
  expect(row!.snoozed_until).not.toBeNull();
});

test("reject all asks first and rejects only this client's approvals", async ({ page }) => {
  const { ali } = await seed();
  await page.goto(`/clients/${ali}`);
  await ready(page);
  const controls = page.getByTestId("client-controls").filter({ visible: true });
  await controls.getByRole("button", { name: "Reject all pending approvals" }).click();
  await controls.getByRole("button", { name: "Yes, reject" }).click();
  await expect(controls).toContainText("Rejected 2.");
  const db = sql();
  const rows = await db`select preview, status from approvals order by preview`;
  await db.end();
  expect(rows.map((r) => `${r.preview}:${r.status}`)).toEqual(["A1:rejected", "A2:rejected", "B1:pending"]);
});
