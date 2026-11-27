import { connection } from "next/server";
import Link from "next/link";
import { CalendarClock, ListTodo, Users, Wallet } from "lucide-react";
import { ApprovalCard } from "@/components/approval-card";
import { SectionTitle } from "@/components/brand";
import { HomeLive } from "@/components/home-live";
import { homeStats, OWNER_TZ } from "@/lib/crm-data";
import { chatAfter, latestBrief, liveStatus } from "@/lib/home-data";
import { pendingApprovals } from "@/lib/queries";
import { getSession } from "@/lib/session";

function greeting(now: Date) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: OWNER_TZ, hour: "2-digit", hourCycle: "h23" }).format(now));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function Home() {
  await connection(); // the greeting and numbers depend on the time of the request
  const now = new Date();
  const [session, pending, brief, status, chat, stats] = await Promise.all([
    getSession(),
    pendingApprovals(),
    latestBrief(),
    liveStatus(),
    chatAfter(0, 200),
    homeStats(now),
  ]);
  const firstName = session?.user.name.split(" ")[0] ?? "";

  const approvals = (
    <section aria-labelledby="approvals-heading">
      <SectionTitle
        id="approvals-heading"
        aside={pending.length > 0 && <span className="text-[13px] font-semibold text-rust-deep">{pending.length} to review</span>}
      >
        Waiting for you
      </SectionTitle>
      {pending.length === 0 ? (
        <p className="rounded-band border border-dashed border-line px-4 py-5 text-[14px] text-ink-soft">Nothing needs your approval right now.</p>
      ) : (
        <div className="space-y-4">
          {pending.map((a) => (
            <ApprovalCard key={a.id} approval={a} />
          ))}
        </div>
      )}
    </section>
  );

  const tiles = [
    { label: "Clients", value: String(stats.clients), icon: Users, href: "/clients" },
    { label: "Open tasks", value: String(stats.openTasks), icon: ListTodo, href: "/calendar" },
    { label: "Due in 7 days", value: String(stats.dueThisWeek), icon: CalendarClock, href: "/calendar" },
    { label: "Unpaid", value: stats.unpaid, icon: Wallet, href: "/clients" },
  ];
  const statsPanel = (
    <section aria-labelledby="numbers-heading">
      <SectionTitle id="numbers-heading">At a glance</SectionTitle>
      <ul className="grid grid-cols-2 gap-3">
        {tiles.map(({ label, value, icon: Icon, href }) => (
          <li key={label}>
            <Link href={href} className="block rounded-lg border border-line bg-paper p-3 hover:border-ink-soft">
              <Icon size={17} aria-hidden="true" className="text-rust" />
              <p className="mt-2 text-[20px] font-extrabold leading-none tracking-[-0.03em]">{value}</p>
              <p className="mt-1 text-[12px] text-ink-soft">{label}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
      <header className="mb-6">
        <p className="text-[13px] font-semibold text-ink-soft">
          {now.toLocaleDateString("en-GB", { timeZone: OWNER_TZ, weekday: "long", day: "numeric", month: "long" })}
        </p>
        <h1 className="mt-1 text-[30px] font-extrabold leading-tight tracking-[-0.045em] sm:text-[38px]">
          {greeting(now)}
          {firstName ? `, ${firstName}` : ""}
        </h1>
        <p className="mt-1 text-[15px] text-ink-soft">
          {pending.length > 0
            ? `Nexi has ${pending.length} ${pending.length === 1 ? "thing" : "things"} for you to decide.`
            : "Nexi and the team have everything under control."}
        </p>
      </header>
      <HomeLive brief={brief ?? null} chat={chat.slice(-50)} status={status} approvals={approvals} stats={statsPanel} />
    </main>
  );
}

// Private, per-request page: render on each request instead of prerendering.
export const instant = false;
