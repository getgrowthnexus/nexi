import { expect, test } from "@playwright/test";
import { resetData, sql } from "./helpers";

let clientId: number;
// Due dates stay in the future whatever day the tests run (the calendar hides past items).
const inDays = (n: number) => {
  const d = new Date(Date.now() + n * 24 * 60 * 60 * 1000);
  d.setUTCHours(7, 0, 0, 0);
  return d;
};
const taskDue = inDays(2);
const shownDue = taskDue.toLocaleDateString("en-GB", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" });

test.beforeEach(async ({ page }) => {
  await resetData();
  const db = sql();
  const [c] = await db`insert into clients (name, whatsapp_jid) values ('Ali Khan', '92300@s.whatsapp.net') returning id`;
  clientId = c!.id as number;
  const [p] = await db`insert into projects (client_id, title) values (${clientId}, 'Website redesign') returning id`;
  await db`insert into tasks (project_id, title, due_at) values (${p!.id}, 'Homepage mockup', ${taskDue})`;
  await db`insert into invoices (client_id, amount, currency, due_at) values (${clientId}, 250, 'USD', ${inDays(5)})`;
  await db`insert into deliverables (project_id, title, url) values (${p!.id}, 'Logo v1', 'https://example.com/logo-v1.png')`;
  await db`insert into messages (client_id, wa_message_id, direction, body, received_at) values (${clientId}, 'm1', 'in', 'logo kab tak?', now())`;
  await db.end();
});

test("client page shows chat, projects, tasks, invoices and files", async ({ page }) => {
  await page.goto("/clients");
  await page.getByRole("link", { name: "Ali Khan" }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${clientId}$`), { timeout: 15_000 }); // first dev compile can be slow
  await expect(page.getByText("logo kab tak?", { exact: true })).toBeVisible();
  await expect(page.getByText("Website redesign")).toBeVisible();
  await expect(page.getByText("Homepage mockup")).toBeVisible();
  await expect(page.getByText("USD 250.00")).toBeVisible();
  await expect(page.getByRole("link", { name: "Logo v1" })).toBeVisible();
});

test("marking an invoice sent creates a pending approval instead of changing it", async ({ page }) => {
  await page.goto(`/clients/${clientId}`);
  await page.getByRole("button", { name: "Mark sent" }).click();
  await expect(page.getByText("Sent for approval")).toBeVisible();
  const db = sql();
  const approvals = await db`select kind, status, payload from approvals`;
  const [inv] = await db`select status from invoices`;
  await db.end();
  expect(approvals).toHaveLength(1);
  expect(approvals[0]).toMatchObject({ kind: "invoice", status: "pending", payload: { status: "sent" } });
  expect(inv!.status).toBe("draft");
});

test("calendar lists task and invoice due dates", async ({ page }) => {
  await page.goto("/calendar");
  const main = page.getByRole("main");
  await expect(main.getByText("Homepage mockup")).toBeVisible();
  await expect(main.getByText(/Invoice · Ali Khan · USD 250\.00/)).toBeVisible();
  await expect(main.getByText(shownDue)).toBeVisible();
});

test("theme toggle persists after reload", async ({ page }) => {
  await page.goto("/");
  const html = page.locator("html");
  const before = (await html.getAttribute("class")) ?? "";
  await page.getByRole("button", { name: /switch to (dark|light) theme/i }).click();
  const after = (await html.getAttribute("class")) ?? "";
  expect(after.includes("dark")).not.toBe(before.includes("dark"));
  await page.reload();
  await expect(html).toHaveClass(after.includes("dark") ? /dark/ : /^(?!.*dark).*$/);
});

test("settings saves the timezone, owner WhatsApp chat and the auto-reply switch", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: /Timezone/ }).click();
  await page.getByRole("combobox", { name: "Search timezone" }).fill("dubai");
  await page.getByRole("option", { name: /Dubai/ }).click();
  await expect(page.getByRole("button", { name: /Timezone/ })).toContainText("Dubai");
  // A pasted wa.me link is stored as the plain number the WhatsApp connector can match.
  await page.getByLabel("Your own WhatsApp chat id").fill("https://wa.me/923009999999");
  await page.getByText("Professional", { exact: true }).click();
  await page.getByText("Send simple ones", { exact: true }).click();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Saved")).toBeVisible();
  const db = sql();
  const rows = await db`select key, value from settings where key in ('timezone', 'ownerWhatsappChatId', 'nexiTone', 'autoReplies') order by key`;
  await db.end();
  // String(): a digits-only value comes back from jsonb as a number.
  expect(rows.map((r) => [r.key, typeof r.value === "boolean" ? r.value : String(r.value)])).toEqual([
    ["autoReplies", true],
    ["nexiTone", "professional"],
    ["ownerWhatsappChatId", "923009999999"],
    ["timezone", "Asia/Dubai"],
  ]);
});

test("timezone dropdown works with the keyboard alone", async ({ page }) => {
  await page.goto("/settings");
  const trigger = page.getByRole("button", { name: /Timezone/ });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const search = page.getByRole("combobox", { name: "Search timezone" });
  await expect(search).toBeFocused();
  await page.keyboard.type("london");
  await page.keyboard.press("Enter");
  await expect(trigger).toContainText("London");
  await expect(page.getByRole("listbox")).toHaveCount(0);
});

test("settings API rejects a timezone that does not exist", async ({ page }) => {
  const res = await page.request.post("/api/settings", {
    data: { timezone: "Mars/Olympus_Mons", ownerWhatsappChatId: "", nexiTone: "playful", autoReplies: false },
    headers: { origin: "http://localhost:3100" },
  });
  expect(res.status()).toBe(400);
});
