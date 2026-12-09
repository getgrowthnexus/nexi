import Link from "next/link";
import { connection } from "next/server";
import { ChevronLeft, ChevronRight, ListTodo, Receipt } from "lucide-react";
import { requireOwner } from "@/lib/session";
import { Sprout } from "@/components/illustrations";
import { PageFrame, Pane, PaneLabel } from "@/components/page-header";
import { ClientBadge } from "@/components/page-header";
import { day, upcomingDeadlines, type CalendarItem } from "@/lib/crm-data";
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

/** YYYY-MM-DD of a moment in the owner's timezone. */
const ymd = (d: Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
/** Calendar arithmetic on plain YYYY-MM-DD dates (noon UTC, so no timezone can shift the day). */
const civil = (key: string) => new Date(`${key}T12:00:00Z`);
const addDays = (key: string, n: number) => new Date(civil(key).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const weekday = (key: string) => (civil(key).getUTCDay() + 6) % 7; // Monday = 0
const label = (key: string, opts: Intl.DateTimeFormatOptions) => civil(key).toLocaleDateString("en-GB", { timeZone: "UTC", ...opts });

type Show = "all" | "task" | "invoice";
const SHOWS: { id: Show; label: string }[] = [
  { id: "all", label: "All" },
  { id: "task", label: "Tasks" },
  { id: "invoice", label: "Invoices" },
];

function href(view: string, show: Show, month?: string) {
  const q = new URLSearchParams();
  if (view === "month") q.set("view", "month");
  if (show !== "all") q.set("show", show);
  if (month) q.set("m", month);
  const s = q.toString();
  return s ? `/calendar?${s}` : "/calendar";
}

function KindIcon({ kind }: { kind: CalendarItem["kind"] }) {
  const Icon = kind === "task" ? ListTodo : Receipt;
  return (
    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-md ${kind === "task" ? "bg-sand text-ink-soft" : "bg-warn-tint text-warn"}`}>
      <Icon size={14} aria-hidden="true" />
    </span>
  );
}

/** A small month grid: today ringed, days with deadlines dotted, each day links to the month view. */
function MiniMonth({ month, today, busy, show }: { month: string; today: string; busy: Map<string, number>; show: Show }) {
  const first = `${month}-01`;
  const start = addDays(first, -weekday(first));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  return (
    <div>
      <p className="mb-3 px-1 text-[13px] font-semibold">{label(first, { month: "long", year: "numeric" })}</p>
      <div className="grid grid-cols-7 text-center text-[11px] text-ink-soft">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <span key={i} className="py-1">
            {d}
          </span>
        ))}
        {days.map((d) => {
          const inMonth = d.startsWith(month);
          const n = busy.get(d) ?? 0;
          return (
            <Link
              key={d}
              href={href("month", show, d.slice(0, 7))}
              aria-label={`${label(d, { day: "numeric", month: "long" })}${n ? `, ${n} due` : ""}`}
              className={`relative mx-auto grid h-8 w-8 place-items-center rounded-md text-[12px] tabular-nums hover:bg-sand ${inMonth ? "text-ink" : "text-ink-soft/50"} ${
                d === today ? "bg-ink font-semibold text-cream hover:bg-ink" : ""
              }`}
            >
              {Number(d.slice(8))}
              {n > 0 && <span aria-hidden="true" className={`absolute bottom-1 h-1 w-1 rounded-full ${d === today ? "bg-cream" : "bg-rust"}`} />}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/** Calendar: open tasks and unpaid invoices by due date, as an agenda or a month. */
export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  await connection(); // "upcoming" depends on today's date
  const sp = await searchParams;
  const view = sp.view === "month" ? "month" : "agenda";
  const show: Show = sp.show === "task" || sp.show === "invoice" ? sp.show : "all";
  const tz = await ownerTimezone();
  const now = new Date();
  const today = ymd(now, tz);
  const month = typeof sp.m === "string" && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : today.slice(0, 7);
  const all = await upcomingDeadlines(startOfOwnerDay(now, tz));
  const items = show === "all" ? all : all.filter((i) => i.kind === show);

  const byDay = new Map<string, CalendarItem[]>();
  for (const it of items) {
    const k = ymd(it.at, tz);
    byDay.set(k, [...(byDay.get(k) ?? []), it]);
  }
  const busy = new Map([...byDay.entries()].map(([k, v]) => [k, v.length]));

  // Agenda groups: this week (to Sunday), next week, later.
  const endThisWeek = addDays(today, 6 - weekday(today));
  const endNextWeek = addDays(endThisWeek, 7);
  const groups: { title: string; days: [string, CalendarItem[]][] }[] = [
    { title: "This week", days: [] },
    { title: "Next week", days: [] },
    { title: "Later", days: [] },
  ];
  for (const entry of byDay.entries()) groups[entry[0] <= endThisWeek ? 0 : entry[0] <= endNextWeek ? 1 : 2]!.days.push(entry);
  const thisWeek = all.filter((i) => ymd(i.at, tz) <= endThisWeek);
  const dayName = (k: string) => (k === today ? "Today" : k === addDays(today, 1) ? "Tomorrow" : label(k, { weekday: "long" }));

  // Month grid.
  const first = `${month}-01`;
  const gridStart = addDays(first, -weekday(first));
  const gridDays = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const prevMonth = addDays(first, -1).slice(0, 7);
  const nextMonth = addDays(first, 32).slice(0, 7);

  return (
    <PageFrame
      title="Calendar"
      tabs={[
        { href: href("agenda", show), label: "Agenda", active: view === "agenda", count: items.length },
        { href: href("month", show, month), label: "Month", active: view === "month" },
      ]}
      actions={
        <div role="group" aria-label="Show" className="flex rounded-md bg-sand p-1">
          {SHOWS.map((s) => (
            <Link
              key={s.id}
              href={href(view, s.id, view === "month" ? month : undefined)}
              aria-current={show === s.id ? "true" : undefined}
              className={`rounded-sm px-3 py-1 text-[12px] font-medium ${show === s.id ? "bg-paper text-ink shadow-[0_0_0_1px_var(--line)]" : "text-ink-soft hover:text-ink"}`}
            >
              {s.label}
            </Link>
          ))}
        </div>
      }
    >
      <Pane side="left" label="Overview" className="space-y-8 p-4">
        <MiniMonth month={view === "month" ? month : today.slice(0, 7)} today={today} busy={busy} show={show} />
        <div>
          <PaneLabel>This week</PaneLabel>
          <dl className="grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-paper px-3 py-3 shadow-[0_0_0_1px_var(--line)]">
              <dt className="text-[12px] text-ink-soft">Tasks due</dt>
              <dd className="mt-1 text-[20px] font-semibold tabular-nums">{thisWeek.filter((i) => i.kind === "task").length}</dd>
            </div>
            <div className="rounded-lg bg-paper px-3 py-3 shadow-[0_0_0_1px_var(--line)]">
              <dt className="text-[12px] text-ink-soft">Invoices due</dt>
              <dd className="mt-1 text-[20px] font-semibold tabular-nums">{thisWeek.filter((i) => i.kind === "invoice").length}</dd>
            </div>
          </dl>
        </div>
        <p className="px-1 text-[12px] leading-5 text-ink-soft">Due dates come from client projects and invoices. Finished tasks and paid invoices drop off by themselves.</p>
      </Pane>

      {view === "agenda" ? (
        <Pane label="Agenda" className="px-4 py-6 sm:px-8">
          {items.length === 0 ? (
            <div className="mx-auto mt-16 max-w-sm text-center">
              <Sprout size={64} />
              <p className="mt-3 text-[14px] text-ink-soft">No upcoming deadlines. A calm week ahead.</p>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-10">
              {groups
                .filter((g) => g.days.length)
                .map((g) => (
                  <section key={g.title} aria-label={g.title}>
                    <h2 className="mb-4 flex items-baseline gap-2 text-[13px] font-semibold">
                      {g.title}
                      <span className="font-normal tabular-nums text-ink-soft">{g.days.reduce((n, [, l]) => n + l.length, 0)}</span>
                    </h2>
                    <ol className="space-y-6">
                      {g.days.map(([k, list]) => (
                        <li key={k} className="grid grid-cols-[56px_1fr] gap-4">
                          <div className="pt-1 text-center">
                            <p className={`text-[11px] font-medium ${k === today ? "text-rust-text" : "text-ink-soft"}`}>{label(k, { weekday: "short" })}</p>
                            <p className="nexi-display text-[28px] leading-none">{Number(k.slice(8))}</p>
                          </div>
                          <div className="min-w-0">
                            <p className="mb-2 text-[12px] text-ink-soft">
                              <span className="font-medium text-ink">{dayName(k)}</span> {day(list[0]!.at, tz)}
                            </p>
                            <ul className="overflow-hidden rounded-lg bg-paper shadow-[0_0_0_1px_var(--line)]">
                              {list.map((it, i) => (
                                <li key={i} className={`flex items-center gap-3 px-4 py-3 ${i ? "border-t border-line" : ""}`}>
                                  <KindIcon kind={it.kind} />
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[14px] font-medium">{it.title}</span>
                                    <span className="block text-[12px] text-ink-soft">{it.kind === "task" ? "Task" : "Invoice"}</span>
                                  </span>
                                  {it.kind === "task" && it.clientName && (
                                    <span className="hidden items-center gap-2 text-[12px] text-ink-soft sm:flex">
                                      <ClientBadge name={it.clientName} size={22} />
                                      {it.clientName.replace(/^Demo\s*·\s*/, "")}
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </section>
                ))}
            </div>
          )}
        </Pane>
      ) : (
        <Pane label="Month" className="flex flex-col p-4">
          <div className="mb-3 flex items-center gap-2">
            <h2 className="nexi-display flex-1 text-[20px]">{label(first, { month: "long", year: "numeric" })}</h2>
            <Link href={href("month", show, prevMonth)} aria-label="Previous month" className="grid h-8 w-8 place-items-center rounded-md border border-line hover:bg-sand">
              <ChevronLeft size={15} aria-hidden="true" />
            </Link>
            <Link href={href("month", show)} className="h-8 rounded-md border border-line px-3 text-[12px] font-medium leading-8 hover:bg-sand">
              Today
            </Link>
            <Link href={href("month", show, nextMonth)} aria-label="Next month" className="grid h-8 w-8 place-items-center rounded-md border border-line hover:bg-sand">
              <ChevronRight size={15} aria-hidden="true" />
            </Link>
          </div>
          <div className="grid grid-cols-7 border-b border-line pb-2 text-[12px] text-ink-soft">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <span key={d} className="px-2">
                {d}
              </span>
            ))}
          </div>
          <div className="grid min-h-[480px] flex-1 grid-cols-7 grid-rows-6 overflow-hidden rounded-b-lg">
            {gridDays.map((d, i) => {
              const list = byDay.get(d) ?? [];
              const inMonth = d.startsWith(month);
              return (
                <div key={d} className={`min-h-0 overflow-hidden border-line p-1 ${i % 7 ? "border-l" : ""} ${i >= 7 ? "border-t" : ""} ${inMonth ? "" : "bg-sand/30"} ${d < today ? "opacity-50" : ""}`}>
                  <p className={`mb-1 grid h-6 w-6 place-items-center rounded-full text-[12px] tabular-nums ${d === today ? "bg-ink font-semibold text-cream" : inMonth ? "" : "text-ink-soft"}`}>{Number(d.slice(8))}</p>
                  <ul className="space-y-1">
                    {list.slice(0, 3).map((it, j) => (
                      <li key={j} title={it.title} className={`truncate rounded-sm px-1 py-0.5 text-[11px] ${it.kind === "task" ? "bg-sand" : "bg-warn-tint text-warn"}`}>
                        {it.title}
                      </li>
                    ))}
                    {list.length > 3 && <li className="px-1 text-[11px] text-ink-soft">+{list.length - 3} more</li>}
                  </ul>
                </div>
              );
            })}
          </div>
        </Pane>
      )}
    </PageFrame>
  );
}
