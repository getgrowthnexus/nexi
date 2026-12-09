import { connection } from "next/server";
import { CircleDollarSign, ExternalLink, LifeBuoy, MessageCircle, Package } from "lucide-react";
import { portalLinks, usd, type PortalOrder, type PortalThread, type PortalTicket } from "@nexi/shared";
import { CANVAS, ClientBadge, Empty } from "@/components/page-header";
import { KpiTile } from "@/components/kpi-tile";
import { StatusPill, type PillTone } from "@/components/status-pill";
import { ago } from "@/lib/client-pulse";
import { ownerTimezone } from "@/lib/owner-timezone";
import { portalState } from "@/lib/portal-data";
import { requireOwner } from "@/lib/session";

const OUTLINE =
  "inline-flex h-9 shrink-0 items-center gap-2 rounded-md border border-line bg-paper px-3 text-[13.5px] font-semibold text-ink hover:border-rust-fill hover:text-rust-text";
const external = { target: "_blank", rel: "noreferrer" } as const;

const priorityTone = (p: string | null): PillTone => (p === "urgent" || p === "high" ? "bad" : p === "medium" ? "warn" : "quiet");
const words = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export default async function PortalPage() {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  await connection();
  const [state, tz] = await Promise.all([portalState(), ownerTimezone()]);
  const now = new Date();
  const s = state.snapshot;
  const origin = s?.origin ?? "https://getgrowthnexus.com";
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: tz });
  const failed = state.sync?.error ?? null;

  return (
    <main className={`flex flex-col gap-6 ${CANVAS}`}>
      <div className="flex min-h-9 flex-wrap items-center gap-3">
        {state.sync && (
          <StatusPill tone={failed ? "bad" : "ok"} testId="portal-status">
            {failed ? "Last read failed" : "Linked"}
          </StatusPill>
        )}
        <p className="min-w-0 text-[14px] leading-[1.6] text-ink-soft">
          {s
            ? `Read from getgrowthnexus.com every 10 minutes, last ${ago(new Date(s.at), now)}. Read-only: answer clients in the portal.`
            : state.linked
              ? "Linked. The first read lands within 10 minutes."
              : "Not linked yet. Nexi reads your client portal once it has the portal's service token."}
        </p>
        <span className="flex-1" />
        <a href={portalLinks.dashboard(origin)} {...external} className={OUTLINE}>
          Open portal admin
          <ExternalLink size={15} aria-hidden="true" />
        </a>
      </div>

      {failed && (
        <p role="alert" className="rounded-lg border border-rust-deep/30 bg-rust-deep/5 px-4 py-3 text-[14px] text-ink">
          The last read {ago(new Date(state.sync!.at), now)} failed: {failed}
          {s ? " The numbers below are from the last good read." : ""}
        </p>
      )}

      {!state.linked && !s && <Setup />}

      {s && (
        <>
          <div role="group" aria-label="Portal at a glance" className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
            <KpiTile label="Unread messages" value={String(s.numbers.unreadMessages)} note="From clients" icon={MessageCircle} tone="rust" testId="portal-kpi-unread" />
            <KpiTile label="Open tickets" value={String(s.numbers.openTickets)} note="Support requests" icon={LifeBuoy} tone="ochre" />
            <KpiTile label="Active orders" value={String(s.numbers.activeOrders)} note={`${s.numbers.clients} clients in all`} icon={Package} tone="ink" />
            <KpiTile
              label="Outstanding"
              value={usd(s.numbers.outstanding)}
              note={s.numbers.overdue > 0 ? `${usd(s.numbers.overdue)} overdue` : "Nothing overdue"}
              icon={CircleDollarSign}
              tone="sage"
            />
          </div>

          <div className="grid overflow-hidden rounded-lg border border-line bg-paper lg:grid-cols-2">
            <section aria-label="Unread conversations" className="min-w-0 border-b border-line lg:border-b-0 lg:border-r">
              <ListHead title="Unread conversations" count={s.threads.length} href={portalLinks.messages(origin)} />
              {s.threads.length ? (
                <ul className="divide-y divide-line">
                  {s.threads.map((t) => (
                    <ThreadRow key={t.orderId} t={t} href={portalLinks.order(origin, t.orderId)} when={ago(new Date(t.last.at), now)} />
                  ))}
                </ul>
              ) : (
                <Quiet>No unread client messages.</Quiet>
              )}
            </section>
            <section aria-label="Open tickets" className="min-w-0">
              <ListHead title="Open tickets" count={s.tickets.length} href={portalLinks.support(origin)} />
              {s.tickets.length ? (
                <ul className="divide-y divide-line">
                  {s.tickets.map((t) => (
                    <TicketRow key={t.id} t={t} href={portalLinks.support(origin)} when={ago(new Date(t.updatedAt), now)} />
                  ))}
                </ul>
              ) : (
                <Quiet>No open support tickets.</Quiet>
              )}
            </section>
          </div>

          <section aria-label="Active orders" className="overflow-hidden rounded-lg border border-line bg-paper">
            <ListHead title="Active orders" count={s.orders.length} href={`${origin}/admin/orders`} />
            {s.orders.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-[14px]">
                  <thead className="bg-sand text-[12px] font-semibold text-ink-soft">
                    <tr>
                      <th className="px-6 py-3 font-semibold">Order</th>
                      <th className="px-3 py-3 font-semibold">Client</th>
                      <th className="px-3 py-3 font-semibold">Service</th>
                      <th className="px-3 py-3 font-semibold">Status</th>
                      <th className="px-3 py-3 font-semibold">Deadline</th>
                      <th className="px-6 py-3 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {s.orders.map((o) => (
                      <OrderRow key={o.id} o={o} href={portalLinks.order(origin, o.id)} deadline={o.deadline ? day(o.deadline) : null} late={!!o.deadline && Date.parse(o.deadline) < now.getTime()} />
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Quiet>No active orders.</Quiet>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function ListHead({ title, count, href }: { title: string; count: number; href: string }) {
  return (
    <div className="flex h-14 items-center gap-2 border-b border-line bg-cream px-6">
      <h2 className="text-[15px] font-bold text-ink">{title}</h2>
      <span className="text-[13px] tabular-nums text-ink-soft">{count}</span>
      <span className="flex-1" />
      <a href={href} {...external} className="text-[13px] font-semibold text-rust-text hover:underline">
        Open in portal
      </a>
    </div>
  );
}

function Quiet({ children }: { children: React.ReactNode }) {
  return <p className="px-6 py-8 text-[14px] text-ink-soft">{children}</p>;
}

function ThreadRow({ t, href, when }: { t: PortalThread; href: string; when: string }) {
  const who = t.client ?? "A client";
  return (
    <li>
      <a href={href} {...external} className="flex gap-3 px-6 py-4 hover:bg-blush">
        <ClientBadge name={who} size={36} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="max-w-full shrink-0 truncate text-[14px] font-semibold text-ink">{who}</span>
            <span className="hidden min-w-0 truncate text-[12.5px] text-ink-soft sm:inline">
              {[t.order, t.service].filter(Boolean).join(" · ")}
            </span>
          </span>
          <span className="mt-1 line-clamp-2 block text-[14px] leading-6 text-ink-soft">{t.last.content}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <StatusPill tone="bad">{t.unread} new</StatusPill>
          <span className="text-[12px] text-ink-soft">{when}</span>
        </span>
      </a>
    </li>
  );
}

function TicketRow({ t, href, when }: { t: PortalTicket; href: string; when: string }) {
  return (
    <li>
      <a href={href} {...external} className="flex items-start gap-3 px-6 py-4 hover:bg-blush">
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="shrink-0 whitespace-nowrap text-[12.5px] font-semibold tabular-nums text-ink-soft">{t.ref}</span>
            <span className="truncate text-[14px] font-semibold text-ink">{t.subject}</span>
          </span>
          <span className="mt-1 block text-[13px] text-ink-soft">
            {t.client ?? "A client"} · {words(t.status)} · {when}
          </span>
        </span>
        {t.priority && <StatusPill tone={priorityTone(t.priority)}>{words(t.priority)}</StatusPill>}
      </a>
    </li>
  );
}

function OrderRow({ o, href, deadline, late }: { o: PortalOrder; href: string; deadline: string | null; late: boolean }) {
  return (
    <tr className="hover:bg-blush">
      <td className="px-6 py-4">
        <a href={href} {...external} className="font-semibold tabular-nums text-ink hover:text-rust-text">
          {o.ref}
        </a>
      </td>
      <td className="px-3 py-4 text-ink">{o.client ?? "—"}</td>
      <td className="px-3 py-4 text-ink-soft">{o.service}</td>
      <td className="px-3 py-4">
        <StatusPill tone="quiet">{o.status}</StatusPill>
      </td>
      <td className="px-3 py-4">{deadline ? late ? <StatusPill tone="bad">{deadline}</StatusPill> : <span className="text-ink-soft">{deadline}</span> : <span className="text-ink-soft">—</span>}</td>
      <td className="px-6 py-4 text-right font-semibold tabular-nums text-ink">{o.amount === null ? "—" : usd(o.amount)}</td>
    </tr>
  );
}

function Setup() {
  const step = "flex gap-3 text-[14px] leading-6 text-ink";
  const n = "grid h-6 w-6 shrink-0 place-items-center rounded-full bg-sand text-[12px] font-semibold text-ink-soft";
  return (
    <section aria-label="Link the portal" className="mx-auto w-full max-w-2xl rounded-lg border border-line bg-paper p-6">
      <h2 className="text-[17px] font-bold text-ink">Link your client portal</h2>
      <p className="mt-1 text-[14px] leading-6 text-ink-soft">
        Nexi then sees unread client messages, support tickets, active orders and unpaid invoices from getgrowthnexus.com, in her brief and here. She can only read; replies stay in the portal.
      </p>
      <ol className="mt-6 space-y-4">
        <li className={step}>
          <span className={n}>1</span>
          <span>
            Make a long random token, for example with <code className="rounded bg-sand px-1">openssl rand -base64 48</code>.
          </span>
        </li>
        <li className={step}>
          <span className={n}>2</span>
          <span>
            On Hostinger, give the portal <code className="rounded bg-sand px-1">MCP_SERVICE_TOKEN</code> (that token) and <code className="rounded bg-sand px-1">MCP_SERVICE_USER_ID</code> (your admin user id), then redeploy it.
          </span>
        </li>
        <li className={step}>
          <span className={n}>3</span>
          <span>
            In <code className="rounded bg-sand px-1">/opt/nexi/.env.production</code> set <code className="rounded bg-sand px-1">PORTAL_MCP_URL=https://getgrowthnexus.com/api/mcp</code> and the same token as{" "}
            <code className="rounded bg-sand px-1">PORTAL_MCP_TOKEN</code>, then run <code className="rounded bg-sand px-1">docker compose up -d</code>.
          </span>
        </li>
      </ol>
      <div className="mt-6">
        <Empty>Nothing is read from the portal until these are set.</Empty>
      </div>
    </section>
  );
}
