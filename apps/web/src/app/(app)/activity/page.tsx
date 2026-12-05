import Link from "next/link";
import { connection } from "next/server";
import {
  BadgeCheck,
  CircleAlert,
  Code2,
  CreditCard,
  Eye,
  FolderGit2,
  History,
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
import { Empty, PageHeader } from "@/components/page-header";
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
const TONE = { calm: "bg-sand text-ink", good: "bg-ok-tint text-ok", bad: "bg-rust-deep/10 text-rust-deep" } as const;
const FILTERS: { id: ActivityGroup | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "clients", label: "Clients" },
  { id: "coding", label: "Coding" },
  { id: "you", label: "You" },
  { id: "agents", label: "Agents" },
];

export default async function ActivityPage({ searchParams }: PageProps<"/activity">) {
  await requireOwner(); // pages check the login themselves; see lib/session.ts
  await connection();
  const raw = (await searchParams).show;
  const show = FILTERS.some((f) => f.id === raw) ? (raw as ActivityGroup | "all") : "all";
  const [items, tz, impact] = await Promise.all([activityFeed(show), ownerTimezone(), weekImpact()]);
  const days = groupByDay(items, tz);
  const dayLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-8 lg:px-12 lg:py-12">
      <PageHeader icon={History} title="Activity" subtitle="Everything the team and you did, newest first." />
      <ImpactCard impact={impact} />
      <nav aria-label="Show" className="mb-10 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.id}
            href={f.id === "all" ? "/activity" : `/activity?show=${f.id}`}
            aria-current={show === f.id ? "page" : undefined}
            className={`rounded-full px-4 py-2 text-[12px] font-medium transition-colors ${
              show === f.id ? "bg-rust text-on-rust shadow-soft" : "border border-line text-ink-soft hover:border-ink-soft hover:text-ink"
            }`}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      {days.length === 0 ? (
        <Empty>Nothing here yet. As soon as the team works, it shows up here.</Empty>
      ) : (
        <div className="space-y-12">
          {days.map((d) => (
            <section key={d.day} aria-label={dayLabel(d.day)}>
              <h2 className="mb-4 px-1 text-[13px] font-semibold text-ink-soft">{dayLabel(d.day)}</h2>
              <ol className="nexi-raised divide-y divide-line rounded-band px-2">
                {d.items.map((it) => {
                  const Icon = ICONS[it.icon];
                  return (
                    <li key={it.id} data-testid="activity-item" className="flex items-center gap-4 px-4 py-4">
                      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${TONE[it.tone]}`}>
                        <Icon size={17} aria-hidden="true" />
                      </span>
                      <p className="min-w-0 flex-1 text-[14px] leading-6">{it.text}</p>
                      <time className="shrink-0 text-[12px] tabular-nums text-ink-soft" dateTime={it.at}>
                        {time(it.at)}
                      </time>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
