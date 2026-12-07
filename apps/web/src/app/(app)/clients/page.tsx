import { requireOwner } from "@/lib/session";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { connection } from "next/server";
import { ClientBadge, Empty, PageFrame } from "@/components/page-header";
import { Sprout } from "@/components/illustrations";
import { listClients } from "@/lib/crm-data";
import { AgentAvatar } from "@/components/agent-avatar";

const TONE = {
  bad: "bg-rust-deep/10 text-rust-deep",
  warn: "bg-warn-tint text-warn",
  calm: "bg-ok-tint text-ok",
  quiet: "bg-sand text-ink-soft",
} as const;
const DOT = { bad: "bg-rust-deep", warn: "bg-warn", calm: "bg-ok", quiet: "bg-line-strong" } as const;
type Show = "all" | "bad" | "warn" | "calm" | "quiet";
const TABS: { id: Show; label: string }[] = [
  { id: "all", label: "All" },
  { id: "bad", label: "Needs you" },
  { id: "warn", label: "Cards waiting" },
  { id: "calm", label: "All good" },
  { id: "quiet", label: "Quiet" },
];

export default async function ClientsPage({ searchParams }: PageProps<"/clients">) {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  await connection(); // "3 h ago" depends on the time of the request
  const raw = (await searchParams).show;
  const show: Show = TABS.some((t) => t.id === raw) ? (raw as Show) : "all";
  const all = await listClients();
  const rows = show === "all" ? all : all.filter((r) => r.pulse.tone === show);
  const count = (tone: string) => all.filter((r) => r.pulse.tone === tone).length;
  const summary = [
    [count("bad"), count("bad") === 1 ? "needs your reply" : "need your reply", "bad"],
    [count("warn"), count("warn") === 1 ? "has cards waiting" : "have cards waiting", "warn"],
    [count("quiet"), "quiet or new", "quiet"],
  ] as const;

  return (
    <PageFrame
      title="Clients"
      tabs={
        all.length
          ? TABS.map((t) => ({ href: t.id === "all" ? "/clients" : `/clients?show=${t.id}`, label: t.label, active: show === t.id, count: t.id === "all" ? all.length : count(t.id) }))
          : undefined
      }
      actions={
        all.length ? (
          <ul aria-label="Client health" className="hidden items-center gap-4 text-[12px] text-ink-soft lg:flex">
            {summary
              .filter(([n]) => n > 0)
              .map(([n, label, tone]) => (
                <li key={label} className="flex items-center gap-2">
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${DOT[tone]}`} />
                  <span>
                    <span className="font-semibold tabular-nums text-ink">{n}</span> {label}
                  </span>
                </li>
              ))}
          </ul>
        ) : undefined
      }
    >
      <section aria-label="Client list" className="nexi-noscroll min-w-0 flex-1 md:overflow-y-auto">
        {all.length === 0 ? (
          <div className="p-6">
            <Empty art={<Sprout size={60} />}>No clients yet. Zen adds them here when they message you on WhatsApp.</Empty>
          </div>
        ) : (
          <>
            <div aria-hidden="true" className="sticky top-0 z-10 hidden grid-cols-[minmax(0,1.2fr)_160px_minmax(0,2fr)_120px_24px] items-center gap-4 border-b border-line bg-cream/95 px-6 py-2 text-[12px] font-medium text-ink-soft backdrop-blur md:grid">
              <span>Client</span>
              <span>Status</span>
              <span>Last message</span>
              <span className="text-right">Projects</span>
              <span />
            </div>
            {rows.length === 0 ? (
              <p className="px-6 py-12 text-center text-[13px] text-ink-soft">No clients in this view.</p>
            ) : (
              <ul>
                {rows.map((c) => (
                  <li key={c.id} className="border-b border-line">
                    <Link
                      href={`/clients/${c.id}`}
                      className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-sand/50 sm:px-6 md:grid-cols-[minmax(0,1.2fr)_160px_minmax(0,2fr)_120px_24px]"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <ClientBadge name={c.name} size={36} />
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-semibold">{c.name}</span>
                          {c.monitorOnly && <span className="block text-[11px] text-ink-soft">Monitor only</span>}
                        </span>
                      </span>
                      <span>
                        <span data-testid="client-pulse" className={`inline-flex items-center gap-2 rounded-sm px-2 py-0.5 text-[12px] font-semibold ${TONE[c.pulse.tone]}`}>
                          {c.pulse.label}
                        </span>
                      </span>
                      <span className="col-span-2 min-w-0 truncate text-[13px] text-ink-soft md:col-span-1">{c.pulse.detail ?? c.notes ?? "No notes yet"}</span>
                      <span className="hidden text-right text-[13px] tabular-nums md:block">
                        {c.activeProjects} <span className="text-ink-soft">active</span>
                      </span>
                      <ChevronRight size={16} aria-hidden="true" className="hidden text-ink-soft md:block" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <p className="flex items-center gap-2 px-6 py-4 text-[12px] text-ink-soft">
              <AgentAvatar id="whatsapp-client" size={18} />
              Zen adds new clients when they message you on WhatsApp.
            </p>
          </>
        )}
      </section>
    </PageFrame>
  );
}
