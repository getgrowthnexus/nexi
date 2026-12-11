import { describe, expect, it } from "vitest";
import { createTestDb } from "@nexi/db/testing";
import type { PortalSnapshot } from "@nexi/shared";
import { getSetting } from "./pipelines/brief";
import { createPortalSync } from "./portal-sync";

const cfg = { url: "https://portal.test/api/mcp", token: "svc-token" };
const results: Record<string, unknown> = {
  get_dashboard: {
    clients: { total: 4 },
    orders: { active: 2 },
    invoices: { outstanding: 100, overdue_amount: 0 },
    support: { open_tickets: 0 },
    messages: { unread_from_clients: 1 },
    leads_in_window: { quote_requests: 0, contact_messages: 0, call_bookings: 0 },
  },
  list_message_threads: { threads: [] },
  list_support_tickets: { tickets: [] },
  list_orders: { orders: [] },
};

function fake(fail = false) {
  return (async (_url: string | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    if (fail) return new Response("down", { status: 502 });
    return Response.json({ jsonrpc: "2.0", id: body.id, result: { content: [{ type: "text", text: JSON.stringify(results[body.params.name]) }] } });
  }) as typeof fetch;
}

const now = () => new Date("2026-12-09T10:00:00Z");

describe("portal sync", () => {
  it("is off without a portal link", async () => {
    const db = await createTestDb();
    const sync = createPortalSync({ db, cfg: null, fetchFn: fake() });
    expect(sync.enabled()).toBe(false);
    expect(await sync.sync()).toBeNull();
    expect(await getSetting(db, "portalSync")).toBeUndefined();
  });

  it("stores the snapshot and a clean sync state", async () => {
    const db = await createTestDb();
    await createPortalSync({ db, cfg, fetchFn: fake(), now }).sync();
    const snap = await getSetting<PortalSnapshot>(db, "portalSnapshot");
    expect(snap?.numbers.activeOrders).toBe(2);
    expect(snap?.origin).toBe("https://portal.test");
    expect(await getSetting(db, "portalSync")).toEqual({ at: "2026-12-09T10:00:00.000Z", error: null });
  });

  it("keeps the last good snapshot when the portal is down and records why", async () => {
    const db = await createTestDb();
    await createPortalSync({ db, cfg, fetchFn: fake(), now }).sync();
    const kept = await createPortalSync({ db, cfg, fetchFn: fake(true), now }).sync();
    expect(kept?.numbers.clients).toBe(4);
    const state = await getSetting<{ error: string }>(db, "portalSync");
    expect(state?.error).toMatch(/502|Portal/);
  });
});
