import { requireOwner } from "@/lib/session";
import { connection } from "next/server";
import { ListTodo, Receipt, CalendarDays } from "lucide-react";
import { Sprout } from "@/components/illustrations";
import { Empty, PageHeader } from "@/components/page-header";
import { day, upcomingDeadlines } from "@/lib/crm-data";
import { ownerTimezone } from "@/lib/owner-timezone";

/** Midnight today in the owner's timezone (the server runs in UTC). */
function startOfOwnerDay(now: Date, tz: string): Date {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((x) => [x.type, Number(x.value)]),
  );
  const start = new Date(now.getTime() - ((p.hour ?? 0) * 3600 + (p.minute ?? 0) * 60 + (p.second ?? 0)) * 1000);
  start.setMilliseconds(0);
  return start;
}

export default async function CalendarPage() {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  await connection(); // "upcoming" depends on today's date
  const tz = await ownerTimezone();
  const part = (d: Date, opts: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-GB", { timeZone: tz, ...opts });
  const items = await upcomingDeadlines(startOfOwnerDay(new Date(), tz));
  const byDay = new Map<string, typeof items>();
  for (const it of items) {
    const key = day(it.at, tz);
    byDay.set(key, [...(byDay.get(key) ?? []), it]);
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8 lg:px-12 lg:py-12">
      <PageHeader icon={CalendarDays} title="Calendar" subtitle="Open tasks and unpaid invoices, soonest first." />
      {items.length === 0 ? (
        <Empty art={<Sprout size={60} />}>No upcoming deadlines. A calm week ahead.</Empty>
      ) : (
        <ol className="space-y-4">
          {[...byDay.entries()].map(([label, list]) => {
            const d = list[0]!.at;
            return (
              <li key={label} className="grid grid-cols-[64px_1fr] gap-4">
                <div className="h-fit rounded-lg border border-line bg-paper py-2 text-center shadow-soft">
                  <p className="text-[11px] font-semibold text-rust">{part(d, { weekday: "short" })}</p>
                  <p className="text-[24px] font-semibold leading-none tracking-[-0.04em]">{part(d, { day: "numeric" })}</p>
                  <p className="text-[11px] font-semibold text-ink-soft">{part(d, { month: "short" })}</p>
                </div>
                <div>
                  <h2 className="mb-2 pt-1 text-[13px] font-semibold text-ink-soft">{label}</h2>
                  <ul className="space-y-2">
                    {list.map((it, i) => {
                      const Icon = it.kind === "task" ? ListTodo : Receipt;
                      return (
                        <li key={i} className="flex items-center gap-3 rounded-lg border border-line bg-paper px-4 py-3">
                          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-md ${it.kind === "task" ? "bg-sand text-rust" : "bg-warn-tint text-warn"}`}>
                            <Icon size={16} aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[14px] font-semibold">{it.title}</span>
                            {it.kind === "task" && it.clientName && <span className="block text-[12px] text-ink-soft">{it.clientName}</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </main>
  );
}

