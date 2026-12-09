import { expect, test } from "@playwright/test";
import { ready, resetData, sql } from "./helpers";

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

const snapshot = () => ({
  at: ago(4),
  origin: "https://getgrowthnexus.com",
  numbers: { clients: 4, activeOrders: 2, outstanding: 1250.5, overdue: 300, openTickets: 1, unreadMessages: 3, newLeads: 2 },
  threads: [{ orderId: "o-1", order: "#GN-001", service: "WordPress Development", client: "Ayesha Khan", unread: 2, last: { sender: "client", content: "Can the hero image feel warmer?", at: ago(30) } }],
  tickets: [{ id: "t-1", ref: "#T-9", subject: "Login trouble", client: "Bilal", priority: "high", status: "in_progress", updatedAt: ago(90) }],
  orders: [
    { id: "o-1", ref: "#GN-001", service: "WordPress Development", client: "Ayesha Khan", status: "In progress", amount: 300, deadline: inDays(5) },
    { id: "o-2", ref: "#GN-002", service: "Logo design", client: "Bilal", status: "Revision", amount: null, deadline: inDays(-2) },
  ],
});

async function seed(values: Record<string, unknown>) {
  await resetData();
  const db = sql();
  for (const [key, value] of Object.entries(values)) await db`insert into settings (key, value) values (${key}, ${db.json(value as never)})`;
  await db.end();
}

test("Portal shows setup steps until the portal is linked", async ({ page }) => {
  await seed({});
  await page.goto("/portal");
  await ready(page);
  await expect(page.getByRole("heading", { name: "Link your client portal" })).toBeVisible();
  await expect(page.getByText("MCP_SERVICE_TOKEN", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open portal admin" })).toHaveAttribute("href", "https://getgrowthnexus.com/admin/dashboard");
});

test("Portal shows the last read: numbers, unread conversations, tickets and orders, each linking to the portal admin", async ({ page }) => {
  await seed({ portalSnapshot: snapshot(), portalSync: { at: ago(4), error: null } });
  await page.goto("/portal");
  await ready(page);
  await expect(page.getByTestId("portal-status").filter({ visible: true })).toHaveText("Linked");
  await expect(page.getByTestId("portal-kpi-unread").filter({ visible: true })).toContainText("3");
  await expect(page.getByText("$1,250.50").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("$300.00 overdue").filter({ visible: true })).toBeVisible();

  const thread = page.getByRole("region", { name: "Unread conversations" }).getByRole("link", { name: /Ayesha Khan/ });
  await expect(thread).toContainText("Can the hero image feel warmer?");
  await expect(thread).toContainText("2 new");
  await expect(thread).toHaveAttribute("href", "https://getgrowthnexus.com/admin/orders/o-1");

  await expect(page.getByRole("region", { name: "Open tickets" })).toContainText("Login trouble");
  await expect(page.getByRole("region", { name: "Open tickets" })).toContainText("High");
  const orders = page.getByRole("region", { name: "Active orders" });
  await expect(orders.getByRole("row")).toHaveCount(3);
  await expect(orders.getByRole("link", { name: "#GN-002" })).toHaveAttribute("href", "https://getgrowthnexus.com/admin/orders/o-2");
});

test("a failed read says why and keeps the last good numbers", async ({ page }) => {
  await seed({ portalSnapshot: snapshot(), portalSync: { at: ago(1), error: "Portal refused the token (401)." } });
  await page.goto("/portal");
  await ready(page);
  await expect(page.getByTestId("portal-status").filter({ visible: true })).toHaveText("Last read failed");
  await expect(page.getByRole("alert").filter({ hasText: "Portal refused the token" })).toContainText("from the last good read");
  await expect(page.getByTestId("portal-kpi-unread").filter({ visible: true })).toContainText("3");
});

test("the sidebar links to Portal", async ({ page }) => {
  await seed({});
  await page.goto("/");
  await ready(page);
  await page.getByRole("navigation", { name: "Main" }).filter({ visible: true }).getByRole("link", { name: "Portal" }).click();
  await expect(page).toHaveURL(/\/portal$/);
});
