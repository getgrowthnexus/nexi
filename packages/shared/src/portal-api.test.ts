import { describe, expect, it } from "vitest";
import { callPortalTool, PortalApiError, portalBriefLines, portalConfig, portalLinks, portalOrigin, portalSnapshot, usd } from "./portal-api";

const cfg = { url: "https://portal.test/api/mcp", token: "svc-token" };
type Call = { url: string; init?: RequestInit; body: { method: string; params: { name: string; arguments: Record<string, unknown> } } };

/** A fake portal MCP endpoint: answers tools/call with the JSON given per tool name. */
function fakePortal(results: Record<string, unknown>, calls: Call[] = [], opts: { status?: number; errorTool?: string } = {}) {
  return (async (url: string | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    calls.push({ url: String(url), init, body });
    if (opts.status) return new Response(JSON.stringify({ error: "invalid_token", error_description: "The access token is invalid or expired." }), { status: opts.status });
    const name = body.params.name as string;
    if (name === opts.errorTool) return Response.json({ jsonrpc: "2.0", id: body.id, result: { content: [{ type: "text", text: "Order not found" }], isError: true } });
    if (!(name in results)) return Response.json({ jsonrpc: "2.0", id: body.id, error: { code: -32602, message: `Unknown tool: ${name}` } });
    return Response.json({ jsonrpc: "2.0", id: body.id, result: { content: [{ type: "text", text: JSON.stringify(results[name]) }] } });
  }) as typeof fetch;
}

const dashboard = {
  clients: { total: 4 },
  orders: { active: 2 },
  invoices: { outstanding: 1250.5, overdue_amount: 300 },
  support: { open_tickets: 1 },
  messages: { unread_from_clients: 3 },
  leads_in_window: { quote_requests: 1, contact_messages: 2, call_bookings: 0 },
};
const portal = {
  get_dashboard: dashboard,
  list_message_threads: {
    threads: [
      { order_id: "o1", order: "#GN-001", service: "WordPress Development", client: "Ayesha", unread_from_client: 2, last_message: { sender: "client", content: "Hero image warmer?", at: "2026-12-09T10:00:00Z" } },
    ],
  },
  list_support_tickets: { tickets: [{ id: "t1", ref: "#T-9", subject: "Login trouble", client: "Bilal", priority: "high", status: "in_progress", updated_at: "2026-12-09T09:00:00Z" }] },
  list_orders: { orders: [{ id: "o1", ref: "#GN-001", service: "WordPress Development", client: "Ayesha", status_label: "In progress", amount: 300, deadline: null }] },
};

describe("portal-api", () => {
  it("reads the link from env only when both the endpoint and the token are there", () => {
    expect(portalConfig({ PORTAL_MCP_URL: " https://p.test/api/mcp ", PORTAL_MCP_TOKEN: "t" })).toEqual({ url: "https://p.test/api/mcp", token: "t" });
    expect(portalConfig({ PORTAL_MCP_URL: "https://p.test/api/mcp" })).toBeNull();
    expect(portalConfig({ PORTAL_MCP_TOKEN: "t" })).toBeNull();
    expect(portalOrigin(cfg)).toBe("https://portal.test");
    expect(portalLinks.order("https://portal.test", "o1")).toBe("https://portal.test/admin/orders/o1");
  });

  it("calls a tool with the service token and returns its JSON", async () => {
    const calls: Call[] = [];
    const out = await callPortalTool<typeof dashboard>(cfg, "get_dashboard", { lead_days: 7 }, fakePortal(portal, calls));
    expect(out.clients.total).toBe(4);
    expect(calls[0]!.url).toBe(cfg.url);
    expect(new Headers(calls[0]!.init?.headers).get("authorization")).toBe("Bearer svc-token");
    expect(calls[0]!.body).toMatchObject({ method: "tools/call", params: { name: "get_dashboard", arguments: { lead_days: 7 } } });
  });

  it("turns a refused token, a tool error and an unknown tool into readable errors", async () => {
    await expect(callPortalTool(cfg, "get_dashboard", {}, fakePortal(portal, [], { status: 401 }))).rejects.toThrow(/401.*PORTAL_MCP_TOKEN/);
    await expect(callPortalTool(cfg, "get_order", {}, fakePortal(portal, [], { errorTool: "get_order" }))).rejects.toThrow("Portal: Order not found");
    await expect(callPortalTool(cfg, "create_invoice", {}, fakePortal(portal))).rejects.toBeInstanceOf(PortalApiError);
    const down = (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;
    await expect(callPortalTool(cfg, "get_dashboard", {}, down)).rejects.toThrow("The portal did not answer (ECONNREFUSED)");
  });

  it("builds a snapshot from the dashboard, unread threads, open tickets and active orders, with read-only calls", async () => {
    const calls: Call[] = [];
    const s = await portalSnapshot(cfg, fakePortal(portal, calls), () => new Date("2026-12-09T12:00:00Z"));
    expect(calls.map((c) => c.body.params.name).sort()).toEqual(["get_dashboard", "list_message_threads", "list_orders", "list_support_tickets"]);
    expect(calls.find((c) => c.body.params.name === "list_message_threads")!.body.params.arguments).toEqual({ unread_only: true, limit: 20 });
    expect(s).toMatchObject({
      at: "2026-12-09T12:00:00.000Z",
      origin: "https://portal.test",
      numbers: { clients: 4, activeOrders: 2, outstanding: 1250.5, overdue: 300, openTickets: 1, unreadMessages: 3, newLeads: 3 },
      threads: [{ orderId: "o1", order: "#GN-001", client: "Ayesha", unread: 2, last: { content: "Hero image warmer?" } }],
      tickets: [{ id: "t1", ref: "#T-9", subject: "Login trouble", status: "in_progress" }],
      orders: [{ id: "o1", status: "In progress", amount: 300 }],
    });
  });

  it("writes plain brief lines, and none without a snapshot", async () => {
    expect(portalBriefLines(null)).toEqual([]);
    const s = await portalSnapshot(cfg, fakePortal(portal));
    const text = portalBriefLines(s).join("\n");
    expect(text).toContain("2 active orders, 4 clients, $1,250.50 outstanding, $300.00 overdue");
    expect(text).toContain('Ayesha wrote on #GN-001 (WordPress Development): "Hero image warmer?" (2 unread)');
    expect(text).toContain("Support ticket #T-9 from Bilal: Login trouble (in progress)");
    expect(text).toContain("3 new leads this week");
    expect(text).not.toMatch(/[*#]{2}/);
    expect(usd(0)).toBe("$0.00");
  });
});
