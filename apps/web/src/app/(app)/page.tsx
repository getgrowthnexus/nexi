import { connection } from "next/server";
import Link from "next/link";
import { CalendarClock, ListTodo, Users, Wallet } from "lucide-react";
import { Inbox } from "@/components/inbox";
import { HomeLive } from "@/components/home-live";
import { MeetingButton, type Meeting } from "@/components/meeting-panel";
import { dayPhase, Scene } from "@/components/scene";
import { homeStats } from "@/lib/crm-data";
import { ownerTimezone } from "@/lib/owner-timezone";
import {
  chatAfter,
  latestBrief,
  latestMeeting,
  liveStatus,
} from "@/lib/home-data";
import { needsOwner, pendingApprovals } from "@/lib/queries";
import { codingNeedsYou } from "@/lib/coding-data";
import { requireOwner } from "@/lib/session";
import { agentSwitches } from "@/lib/agent-switches";
import { usageView } from "@/lib/usage-data";
import { UsageMeter } from "@/components/usage-meter";
import { voicePrefs } from "@/lib/voice/service";

function ownerHour(now: Date, tz: string) {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
}

function greeting(now: Date, tz: string) {
  const hour = ownerHour(now, tz);
  if (hour < 5) return "Good evening";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function Home() {
  const owner = await requireOwner(); // pages check the login themselves; see lib/session.ts
  await connection(); // the greeting and numbers depend on the time of the request
  const now = new Date();
  const tz = await ownerTimezone();
  const [pending, brief, status, chat, stats, voice, meeting, unanswered, coding, switches, usage] =
    await Promise.all([
      pendingApprovals(),
      latestBrief(),
      liveStatus(),
      chatAfter(0, 200),
      homeStats(now),
      voicePrefs(),
      latestMeeting(),
      needsOwner(),
      codingNeedsYou(now),
      agentSwitches(),
      usageView(now),
    ]);
  const toDo = pending.length + unanswered.length;
  const firstName = owner.user.name.split(" ")[0] ?? "";

  const inbox = <Inbox approvals={pending} needs={unanswered} coding={coding} />;

  const tiles = [
    {
      label: "Clients",
      value: String(stats.clients),
      icon: Users,
      href: "/clients",
    },
    {
      label: "Open tasks",
      value: String(stats.openTasks),
      icon: ListTodo,
      href: "/calendar",
    },
    {
      label: "Due in 7 days",
      value: String(stats.dueThisWeek),
      icon: CalendarClock,
      href: "/calendar",
    },
    { label: "Unpaid", value: stats.unpaid, icon: Wallet, href: "/clients" },
  ];
  const statsPanel = (
    <>
    <UsageMeter usage={usage} />
    <section aria-labelledby="numbers-heading">
      <h2 id="numbers-heading" className="sr-only">
        At a glance
      </h2>
      <ul className="grid grid-cols-2 gap-2">
        {tiles.map(({ label, value, icon: Icon, href }) => (
          <li key={label}>
            <Link href={href} className="nexi-lift flex items-center gap-2 rounded-lg border border-line bg-paper px-3 py-2">
              <Icon size={16} aria-hidden="true" className="shrink-0 text-rust" />
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-extrabold leading-tight tracking-[-0.03em]">{value}</span>
                <span className="block truncate text-[11px] text-ink-soft">{label}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
    </>
  );

  return (
    // No page scroll: Home fills the screen (phones: minus the top bar and the tab bar) and panels scroll inside.
    <main className="mx-auto flex h-[calc(100dvh-9.5rem)] max-w-[1600px] flex-col gap-4 overflow-hidden px-4 py-4 sm:px-6 md:h-dvh lg:py-6">
      <Scene phase={dayPhase(ownerHour(now, tz))}>
        <header className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-4 sm:px-6">
          <div className="min-w-0 max-w-[70%] sm:max-w-[60%]">
            <p className="text-[12px] font-semibold" style={{ color: "var(--scene-sub)" }}>
              {now.toLocaleDateString("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long" })}
            </p>
            <h1 className="truncate text-[22px] font-extrabold leading-tight tracking-[-0.045em] sm:text-[28px]">
              {greeting(now, tz)}
              {firstName ? `, ${firstName}` : ""}
            </h1>
            <p className="truncate text-[13px] sm:text-[14px]" style={{ color: "var(--scene-sub)" }}>
              {toDo > 0
                ? `Nexi has ${toDo} ${toDo === 1 ? "thing" : "things"} for you to decide.`
                : "Nexi and the team have everything under control."}
            </p>
          </div>
          <div className="hidden sm:block">
            <MeetingButton meeting={(meeting as Meeting | undefined) ?? null} />
          </div>
        </header>
      </Scene>
      <HomeLive
        brief={brief ?? null}
        chat={chat.slice(-50)}
        status={status}
        inbox={inbox}
        stats={statsPanel}
        waiting={toDo + coding.length}
        switches={switches}
        autoRead={voice.autoRead}
      />
    </main>
  );
}

// Home stays blocking: with a streamed loading state, router.refresh() after an approval
// did not replace the approvals list (found by e2e/approvals.spec.ts).
export const instant = false;
