import { requireOwner } from "@/lib/session";
import Link from "next/link";
import { ChevronRight, Users } from "lucide-react";
import { connection } from "next/server";
import { ClientBadge, Empty, PageHeader } from "@/components/page-header";
import { Sprout } from "@/components/illustrations";
import { listClients } from "@/lib/crm-data";

export default async function ClientsPage() {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  await connection(); // "3 h ago" depends on the time of the request
  const rows = await listClients();
  const count = (tone: string) => rows.filter((r) => r.pulse.tone === tone).length;
  const summary = [
    [count("bad"), count("bad") === 1 ? "needs your reply" : "need your reply", "bg-rust-deep/10 text-rust-deep"],
    [count("warn"), count("warn") === 1 ? "has cards waiting" : "have cards waiting", "bg-warn-tint text-warn"],
    [count("quiet"), "quiet or new", "bg-sand text-ink-soft"],
  ] as const;
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8 lg:px-12 lg:py-12">
      <PageHeader icon={Users} title="Clients" subtitle={rows.length ? `${rows.length} ${rows.length === 1 ? "client" : "clients"}. Zen adds new ones when they message you.` : undefined} />
      {rows.length === 0 ? (
        <Empty art={<Sprout size={60} />}>No clients yet. Zen adds them here when they message you on WhatsApp.</Empty>
      ) : (
        <>
        <ul aria-label="Client health" className="mb-6 flex flex-wrap gap-2">
          {summary
            .filter(([n]) => n > 0)
            .map(([n, label, cls]) => (
              <li key={label} className={`rounded-full px-4 py-2 text-[12px] font-medium ${cls}`}>
                <span className="font-bold tabular-nums">{n}</span> {label}
              </li>
            ))}
        </ul>
        <ul className="nexi-raised overflow-hidden rounded-band">
          {rows.map((c, i) => (
            <li key={c.id} className={i > 0 ? "border-t border-line" : ""}>
              <Link href={`/clients/${c.id}`} className="flex items-center gap-4 px-4 py-4 transition-colors hover:bg-cream">
                <ClientBadge name={c.name} size={42} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{c.name}</span>
                  <span className="block truncate text-[13px] text-ink-soft">{c.pulse.detail ?? c.notes ?? "No notes yet"}</span>
                </span>
                <span
                  data-testid="client-pulse"
                  className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold ${
                    c.pulse.tone === "bad" ? "bg-rust-deep/10 text-rust-deep" : c.pulse.tone === "warn" ? "bg-warn-tint text-warn" : c.pulse.tone === "calm" ? "bg-ok-tint text-ok" : "bg-sand text-ink-soft"
                  }`}
                >
                  {c.pulse.label}
                </span>
                <span className="hidden rounded-full bg-sand px-3 py-1 text-[12px] font-semibold text-ink-soft sm:inline">
                  {c.activeProjects} active {c.activeProjects === 1 ? "project" : "projects"}
                </span>
                <ChevronRight size={18} aria-hidden="true" className="text-ink-soft" />
              </Link>
            </li>
          ))}
        </ul>
        </>
      )}
    </main>
  );
}

