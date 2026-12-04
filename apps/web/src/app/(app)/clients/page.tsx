import { requireOwner } from "@/lib/session";
import Link from "next/link";
import { ChevronRight, Users } from "lucide-react";
import { ClientBadge, Empty, PageHeader } from "@/components/page-header";
import { Sprout } from "@/components/illustrations";
import { listClients } from "@/lib/crm-data";

export default async function ClientsPage() {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  const rows = await listClients();
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8 lg:px-12 lg:py-12">
      <PageHeader icon={Users} title="Clients" subtitle={rows.length ? `${rows.length} ${rows.length === 1 ? "client" : "clients"}. Zen adds new ones when they message you.` : undefined} />
      {rows.length === 0 ? (
        <Empty art={<Sprout size={60} />}>No clients yet. Zen adds them here when they message you on WhatsApp.</Empty>
      ) : (
        <ul className="overflow-hidden rounded-band border border-line bg-paper shadow-soft">
          {rows.map((c, i) => (
            <li key={c.id} className={i > 0 ? "border-t border-line" : ""}>
              <Link href={`/clients/${c.id}`} className="flex items-center gap-4 px-4 py-4 transition-colors hover:bg-cream">
                <ClientBadge name={c.name} size={42} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{c.name}</span>
                  <span className="block truncate text-[13px] text-ink-soft">{c.notes ?? "No notes yet"}</span>
                </span>
                <span className="hidden rounded-full bg-sand px-3 py-1 text-[12px] font-semibold text-ink-soft sm:inline">
                  {c.activeProjects} active {c.activeProjects === 1 ? "project" : "projects"}
                </span>
                <ChevronRight size={18} aria-hidden="true" className="text-ink-soft" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

