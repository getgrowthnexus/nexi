/**
 * The Growth Nexus client portal (getgrowthnexus.com), read through its MCP endpoint with the portal's read-only
 * service token (portal env MCP_SERVICE_TOKEN; here PORTAL_MCP_TOKEN). Plain fetch, JSON-RPC over HTTP; no Claude
 * agent is involved. Nexi only READS the portal: replies and changes stay in the portal's admin panel.
 */

export type PortalConfig = { url: string; token: string };

/** The portal link from env, only when both the endpoint and the token are set. */
export function portalConfig(env: Record<string, string | undefined> = process.env): PortalConfig | null {
  const url = env.PORTAL_MCP_URL?.trim();
  const token = env.PORTAL_MCP_TOKEN?.trim();
  return url && token ? { url, token } : null;
}

/** The portal site itself (for links into its admin panel): the endpoint's origin. */
export function portalOrigin(cfg: Pick<PortalConfig, "url">): string {
  return new URL(cfg.url).origin;
}

export class PortalApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

let nextId = 1;

/** Calls one portal tool and returns its JSON result. Tool errors and HTTP errors throw a readable PortalApiError. */
export async function callPortalTool<T>(cfg: PortalConfig, name: string, args: Record<string, unknown> = {}, fetchFn: typeof fetch = fetch): Promise<T> {
  let res: Response;
  try {
    res = await fetchFn(cfg.url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${cfg.token}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method: "tools/call", params: { name, arguments: args } }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    throw new PortalApiError(`The portal did not answer (${e instanceof Error ? e.message : String(e)})`);
  }
  const body = (await res.json().catch(() => null)) as {
    error?: { message?: string } | string;
    error_description?: string;
    result?: { content?: { type: string; text?: string }[]; isError?: boolean };
  } | null;
  if (!res.ok) {
    const why = body?.error_description ?? (typeof body?.error === "string" ? body.error : body?.error?.message) ?? res.statusText;
    const hint = res.status === 401 ? " Check PORTAL_MCP_TOKEN against the portal's MCP_SERVICE_TOKEN." : "";
    throw new PortalApiError(`Portal refused the request (${res.status}): ${why}.${hint}`, res.status);
  }
  if (!body || typeof body.error === "object") throw new PortalApiError(`Portal: ${(body?.error as { message?: string } | undefined)?.message ?? "empty answer"}`);
  const text = body.result?.content?.find((c) => c.type === "text")?.text ?? "";
  if (body.result?.isError) throw new PortalApiError(`Portal: ${text || `${name} failed`}`);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new PortalApiError(`Portal: ${name} did not return JSON`);
  }
}

export type PortalThread = { orderId: string; order: string | null; service: string | null; client: string | null; unread: number; last: { sender: string; content: string; at: string } };
export type PortalTicket = { id: string; ref: string; subject: string; client: string | null; priority: string | null; status: string; updatedAt: string };
export type PortalOrder = { id: string; ref: string; service: string; client: string | null; status: string; amount: number | null; deadline: string | null };

/** What Nexi keeps of the portal (settings.portalSnapshot): the numbers and the things that need the owner. */
export type PortalSnapshot = {
  at: string;
  origin: string;
  numbers: { clients: number; activeOrders: number; outstanding: number; overdue: number; openTickets: number; unreadMessages: number; newLeads: number };
  threads: PortalThread[];
  tickets: PortalTicket[];
  orders: PortalOrder[];
};

type Dashboard = {
  clients: { total: number };
  orders: { active: number };
  invoices: { outstanding: number; overdue_amount: number };
  support: { open_tickets: number };
  messages: { unread_from_clients: number };
  leads_in_window: { quote_requests: number; contact_messages: number; call_bookings: number };
};
type RawThread = { order_id: string; order: string | null; service: string | null; client: string | null; unread_from_client: number; last_message: { sender: string; content: string; at: string } };
type RawTicket = { id: string; ref: string; subject: string; client: string | null; priority: string | null; status: string; updated_at: string };
type RawOrder = { id: string; ref: string; service: string; client: string | null; status_label: string; amount: number | null; deadline: string | null };

/** Reads the portal's dashboard, unread conversations, open tickets and active orders in one go. */
export async function portalSnapshot(cfg: PortalConfig, fetchFn: typeof fetch = fetch, now: () => Date = () => new Date()): Promise<PortalSnapshot> {
  const call = <T>(name: string, args: Record<string, unknown>) => callPortalTool<T>(cfg, name, args, fetchFn);
  const [dash, threads, tickets, orders] = await Promise.all([
    call<Dashboard>("get_dashboard", { lead_days: 7 }),
    call<{ threads: RawThread[] }>("list_message_threads", { unread_only: true, limit: 20 }),
    call<{ tickets: RawTicket[] }>("list_support_tickets", { open_only: true, limit: 20 }),
    call<{ orders: RawOrder[] }>("list_orders", { active_only: true, limit: 25 }),
  ]);
  const leads = dash.leads_in_window;
  return {
    at: now().toISOString(),
    origin: portalOrigin(cfg),
    numbers: {
      clients: dash.clients.total,
      activeOrders: dash.orders.active,
      outstanding: Number(dash.invoices.outstanding) || 0,
      overdue: Number(dash.invoices.overdue_amount) || 0,
      openTickets: dash.support.open_tickets,
      unreadMessages: dash.messages.unread_from_clients,
      newLeads: leads.quote_requests + leads.contact_messages + leads.call_bookings,
    },
    threads: threads.threads.map((t) => ({ orderId: t.order_id, order: t.order, service: t.service, client: t.client, unread: t.unread_from_client, last: t.last_message })),
    tickets: tickets.tickets.map((t) => ({ id: t.id, ref: t.ref, subject: t.subject, client: t.client, priority: t.priority, status: t.status, updatedAt: t.updated_at })),
    orders: orders.orders.map((o) => ({ id: o.id, ref: o.ref, service: o.service, client: o.client, status: o.status_label, amount: o.amount, deadline: o.deadline })),
  };
}

/** Portal money is in US dollars. */
export const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Links into the portal's admin panel. */
export const portalLinks = {
  order: (origin: string, id: string) => `${origin}/admin/orders/${id}`,
  support: (origin: string) => `${origin}/admin/support`,
  messages: (origin: string) => `${origin}/admin/messages`,
  dashboard: (origin: string) => `${origin}/admin/dashboard`,
};

/** Plain lines about the portal for Nexi's brief and her chat context (empty when nothing needs the owner). */
export function portalBriefLines(s: PortalSnapshot | null): string[] {
  if (!s) return [];
  const n = s.numbers;
  const lines = ["", "Client portal (getgrowthnexus.com):"];
  lines.push(`- ${n.activeOrders} active orders, ${n.clients} clients, ${usd(n.outstanding)} outstanding${n.overdue > 0 ? `, ${usd(n.overdue)} overdue` : ""}`);
  for (const t of s.threads.slice(0, 5))
    lines.push(`- ${t.client ?? "A client"} wrote on ${t.order ?? "an order"}${t.service ? ` (${t.service})` : ""}: "${t.last.content.slice(0, 120)}" (${t.unread} unread)`);
  if (s.threads.length > 5) lines.push(`- ${s.threads.length - 5} more conversations with unread messages`);
  for (const t of s.tickets.slice(0, 5)) lines.push(`- Support ticket ${t.ref} from ${t.client ?? "a client"}: ${t.subject} (${t.status.replace("_", " ")})`);
  if (n.newLeads) lines.push(`- ${n.newLeads} new leads this week (quotes, contact forms, call bookings)`);
  return lines;
}
