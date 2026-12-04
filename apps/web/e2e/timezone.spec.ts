import { expect, test } from "@playwright/test";
import { ready, resetData, sql } from "./helpers";

// M1: times on the dashboard follow Settings > Timezone, not a hardcoded Asia/Karachi.
test("dashboard times follow the timezone setting", async ({ page }) => {
  await resetData();
  const db = sql();
  await db`insert into settings (key, value) values ('timezone', ${db.json("America/New_York")})`;
  const [c] =
    await db`insert into clients (name, whatsapp_jid) values ('Tz Client', '92399@s.whatsapp.net') returning id`;
  const payload = {
    clientId: c!.id,
    chatId: "92399@s.whatsapp.net",
    text: "Ok",
  };
  // 15:00 UTC = 10:00 in New York (EST) = 20:00 in Karachi.
  await db`insert into approvals (kind, payload, preview, reason, created_at)
    values ('client_reply', ${db.json(payload)}, 'Ok', 'Test', '2026-11-20T15:00:00Z')`;
  await db`insert into messages (client_id, wa_message_id, direction, body, received_at, handled_at, attempts, needs_owner_since)
    values (${c!.id}, 'TZ-1', 'in', 'Hello', '2026-11-20T15:00:00Z', now(), 3, now())`;
  await db.end();
  await page.goto("/");
  await ready(page);
  // Home shows one item at a time: the message Nexi gave up on first, then the approval.
  await expect(page.getByTestId("needs-owner-card").filter({ visible: true })).toContainText(
    "20 Nov, 10:00",
  );
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByTestId("approval-card").filter({ visible: true })).toContainText(
    "20 Nov, 10:00",
  );
});
