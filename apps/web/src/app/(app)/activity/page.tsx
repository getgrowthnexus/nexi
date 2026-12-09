import Link from "next/link";
import { connection } from "next/server";
import {
  BadgeCheck,
  CircleAlert,
  Code2,
  CreditCard,
  Eye,
  FolderGit2,
  KeyRound,
  MessageCircle,
  PenLine,
  Power,
  Send,
  Sparkles,
  SquareStack,
  X,
  type LucideIcon,
} from "lucide-react";
import { Empty, PageFrame, Pane, PaneLabel } from "@/components/page-header";
import { AgentAvatar } from "@/components/agent-avatar";
import { TEAM } from "@nexi/shared";
import { activityFeed } from "@/lib/activity-data";
import { weekImpact } from "@/lib/impact-data";
import { ImpactCard } from "@/components/impact-card";
import { groupByDay, type ActivityGroup, type ActivityIcon } from "@/lib/activity-text";
import { ownerTimezone } from "@/lib/owner-timezone";
import { requireOwner } from "@/lib/session";

const ICONS: Record<ActivityIcon, LucideIcon> = {
  message: MessageCircle,
  pen: PenLine,
  send: Send,
  eye: Eye,
  card: SquareStack,
  check: BadgeCheck,
  x: X,
  code: Code2,
  alert: CircleAlert,
  power: Power,
  folder: FolderGit2,
  key: KeyRound,
  money: CreditCard,
  spark: Sparkles,
};
const TONE = { calm: "bg-sand text-ink-soft", good: "bg-ok-tint text-ok", bad: "bg-rust-deep/10 text-rust-deep" } as const;
const FILTERS: { id: ActivityGroup | "all"; label: string; hint: string }[] = [
  { id: "all", label: "All", hint: "Everything" },
  { id: "clients", label: "Clients", hint: "Messages, replies, cards" },
  { id: "coding", label: "Coding", hint: "Alice and Iqra" },
  { id: "you", label: "You", hint: "Your decisions" },
  { id: "agents", label: "Agents", hint: "Switches and errors" },
];

export default async function ActivityPage({ searchParams }: PageProps<"/activity">) {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  await connection();
  const raw = (await searchParams).show;
  const show = FILTERS.some((f) => f.id === raw) ? (raw as ActivityGroup | "all") : "all";
  const [all, tz, impact] = await Promise.all([activityFeed("all", 400), ownerTimezone(), weekImpact()]);
  const items = (show === "all" ? all : all.filter((i) => i.group === show)).slice(0, 150);
  const count = (id: ActivityGroup | "all") => (id === "all" ? all.length : all.filter((i) => i.group === id).length);
  const days = groupByDay(items, tz);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: tz });
  const dayLabel = (iso: string) =>
    iso === today ? "Today" : new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const agent = (actor: string) => TEAM.find((a) => a.id === actor);
  const busiest = TEAM.map((a) => ({ a, n: all.filter((i) => i.actor === a.id).length }))
    .filter((x) => x.n > 0)
    .sort((x, y) => y.n - x.n)
    .slice(0, 5);

  return (
    <PageFrame title="Activity" actions={<span className="hidden text-[12px] text-ink-soft sm:block">Everything the team and you did, newest first.</span>}>
      <Pane side="left" label="Filters" className="space-y-6 p-4">
        <div>
          <PaneLabel>Show</PaneLabel>
          <nav aria-label="Show" className="space-y-1">
            {FILTERS.map((f) => {
              const active = show === f.id;
              return (
                <Link
                  key={f.id}
                  href={f.id === "all" ? "/activity" : `/activity?show=${f.id}`}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-md px-2 py-2 ${active ? "bg-sand text-ink" : "text-ink-soft hover:bg-sand/60 hover:text-ink"}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium">{f.label}</span>
                    <span aria-hidden="true" className="block truncate text-[11px] text-ink-soft">{f.hint}</span>
                  </span>
                  <span aria-hidden="true" className="text-[11px] tabular-nums text-ink-soft">{count(f.id)}</span>
                </Link>
              );
            })}
          </nav>
        </div>
        <ImpactCard impact={impact} />
        {busiest.length > 0 && (
          <div>
            <PaneLabel>Who did the most</PaneLabel>
            <ul className="space-y-2 px-1">
              {busiest.map(({ a, n }) => (
                <li key={a.id} className="flex items-center gap-2 text-[13px]">
                  <AgentAvatar id={a.id} size={20} />
                  <span className="flex-1">{a.name}</span>
                  <span className="h-1 w-16 overflow-hidden rounded-full bg-sand">
                    <span className="block h-full rounded-full" style={{ width: `${Math.max(8, (n / busiest[0]!.n) * 100)}%`, background: a.tone }} />
                  </span>
                  <span className="w-6 text-right text-[11px] tabular-nums text-ink-soft">{n}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Pane>

      <Pane label="Timeline">
        {days.length === 0 ? (
          <div className="p-6">
            <Empty>Nothing here yet. As soon as the team works, it shows up here.</Empty>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl px-4 pb-8 sm:px-6">
            {days.map((d) => (
              <section key={d.day} aria-label={dayLabel(d.day)}>
                <h2 className="sticky top-0 z-10 flex items-baseline gap-3 bg-cream/95 py-4 backdrop-blur">
                  <span className="nexi-display text-[18px] leading-none">{dayLabel(d.day)}</span>
                  <span className="text-[12px] text-ink-soft">{d.items.length} {d.items.length === 1 ? "thing" : "things"}</span>
                </h2>
                <ol className="relative pb-4 before:absolute before:bottom-4 before:left-[67px] before:top-2 before:w-px before:bg-line">
                  {d.items.map((it) => {
                    const Icon = ICONS[it.icon];
                    const who = agent(it.actor);
                    return (
                      <li key={it.id} data-testid="activity-item" className="relative grid grid-cols-[48px_40px_1fr] items-start gap-2 py-2">
                        <time className="pt-1 text-right text-[12px] tabular-nums text-ink-soft" dateTime={it.at}>
                          {time(it.at)}
                        </time>
                        <span className="relative z-[1] mx-auto grid h-7 w-7 place-items-center rounded-full ring-4 ring-cream">
                          {who ? <AgentAvatar id={who.id} size={28} /> : (
                            <span className={`grid h-7 w-7 place-items-center rounded-full ${TONE[it.tone]}`}>
                              <Icon size={14} aria-hidden="true" />
                            </span>
                          )}
                        </span>
                        <div className="min-w-0 rounded-md px-2 py-1 hover:bg-sand/50">
                          <p className="text-[14px] leading-6">{it.text}</p>
                          <p className="flex items-center gap-1 text-[11px] text-ink-soft">
                            <Icon size={12} aria-hidden="true" className={it.tone === "bad" ? "text-rust-deep" : it.tone === "good" ? "text-ok" : ""} />
                            {who ? who.name : it.actor === "owner" ? "You" : "System"}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
          </div>
        )}
      </Pane>
    </PageFrame>
  );
}
