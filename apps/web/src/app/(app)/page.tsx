import { connection } from "next/server";
import Link from "next/link";
import { CalendarClock, ListTodo, Users, Wallet } from "lucide-react";
import { ApprovalCard } from "@/components/approval-card";
import { NeedsOwnerCard } from "@/components/needs-owner-card";
import { SectionTitle } from "@/components/brand";
import { HomeLive } from "@/components/home-live";
import { MeetingButton, type Meeting } from "@/components/meeting-panel";
import { ChaiCup } from "@/components/illustrations";
import { Empty } from "@/components/page-header";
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
  const [pending, brief, status, chat, stats, voice, meeting, unanswered, coding] =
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
    ]);
  const toDo = pending.length + unanswered.length;
  const firstName = owner.user.name.split(" ")[0] ?? "";

  const approvals = (
    <div className="space-y-8">
      {coding.length > 0 && (
        <section aria-labelledby="coding-heading">
          <SectionTitle
            id="coding-heading"
            aside={
              <Link href="/code" className="text-[13px] font-semibold text-rust hover:underline">
                Open Code
              </Link>
            }
          >
            Coding needs you
          </SectionTitle>
          <ul className="space-y-2">
            {coding.map((t) => (
              <li key={t.id} className="rounded-band border border-line bg-paper p-4 text-[14px] shadow-soft">
                <p className="text-[12px] font-semibold text-rust-deep">
                  {t.project} · {t.status === "needs_ok" ? "Needs your OK" : t.status === "failed" ? "Not finished" : "Done, check it"}
                </p>
                <p className="font-semibold">{t.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {unanswered.length > 0 && (
        <section aria-labelledby="unanswered-heading">
          <SectionTitle
            id="unanswered-heading"
            aside={
              <span className="text-[13px] font-semibold text-rust-deep">
                {unanswered.length} to answer
              </span>
            }
          >
            Needs your reply
          </SectionTitle>
          <div className="space-y-4">
            {unanswered.map((m) => (
              <NeedsOwnerCard key={m.id} message={m} />
            ))}
          </div>
        </section>
      )}
      <section aria-labelledby="approvals-heading">
        <SectionTitle
          id="approvals-heading"
          aside={
            pending.length > 0 && (
              <span className="text-[13px] font-semibold text-rust-deep">
                {pending.length} to review
              </span>
            )
          }
        >
          Waiting for you
        </SectionTitle>
        {pending.length === 0 ? (
          <Empty art={<ChaiCup size={64} />}>
            Nothing needs your approval right now. Time for chai.
          </Empty>
        ) : (
          <div className="space-y-4">
            {pending.map((a) => (
              <ApprovalCard key={a.id} approval={a} />
            ))}
          </div>
        )}
      </section>
    </div>
  );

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
    <section aria-labelledby="numbers-heading">
      <SectionTitle id="numbers-heading">At a glance</SectionTitle>
      <ul className="grid grid-cols-2 gap-3">
        {tiles.map(({ label, value, icon: Icon, href }) => (
          <li key={label}>
            <Link
              href={href}
              className="nexi-lift block rounded-lg border border-line bg-paper p-3"
            >
              <Icon size={17} aria-hidden="true" className="text-rust" />
              <p className="mt-2 text-[20px] font-extrabold leading-none tracking-[-0.03em]">
                {value}
              </p>
              <p className="mt-1 text-[12px] text-ink-soft">{label}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
      <div className="mb-8">
        <Scene phase={dayPhase(ownerHour(now, tz))}>
          <header className="max-w-[62%] px-6 py-8 sm:px-8 sm:py-10">
            <p
              className="text-[13px] font-semibold"
              style={{ color: "var(--scene-sub)" }}
            >
              {now.toLocaleDateString("en-GB", {
                timeZone: tz,
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </p>
            <h1 className="mt-1 text-[28px] font-extrabold leading-tight tracking-[-0.045em] sm:text-[38px]">
              {greeting(now, tz)}
              {firstName ? `, ${firstName}` : ""}
            </h1>
            <p
              className="mt-1 text-[15px]"
              style={{ color: "var(--scene-sub)" }}
            >
              {toDo > 0
                ? `Nexi has ${toDo} ${toDo === 1 ? "thing" : "things"} for you to decide.`
                : "Nexi and the team have everything under control."}
            </p>
            <div className="mt-4">
              <MeetingButton
                meeting={(meeting as Meeting | undefined) ?? null}
              />
            </div>
          </header>
        </Scene>
      </div>
      <HomeLive
        brief={brief ?? null}
        chat={chat.slice(-50)}
        status={status}
        approvals={approvals}
        stats={statsPanel}
        autoRead={voice.autoRead}
      />
    </main>
  );
}

// Home stays blocking: with a streamed loading state, router.refresh() after an approval
// did not replace the approvals list (found by e2e/approvals.spec.ts).
export const instant = false;
