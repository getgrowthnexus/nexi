import { connection } from "next/server";
import { Inbox, ListChecks, Users, Wallet } from "lucide-react";
import { HomeLive } from "@/components/home-live";
import { KpiTile } from "@/components/kpi-tile";
import { CANVAS } from "@/components/page-header";
import { MeetingButton, type Meeting } from "@/components/meeting-panel";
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
import { voicePrefs } from "@/lib/voice/service";
import { weekImpact } from "@/lib/impact-data";
import { savedText } from "@/lib/impact";
import { getSettingsView } from "@/lib/settings-data";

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
  const [pending, brief, status, chat, stats, voice, meeting, unanswered, coding, switches, usage, impact, settingsView] =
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
      weekImpact(now),
      getSettingsView(),
    ]);
  const toDo = pending.length + unanswered.length + coding.length; // everything in the Home list
  const firstName = owner.user.name.split(" ")[0] ?? "";

  const greetingText = {
    date: now.toLocaleDateString("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }),
    hello: `${greeting(now, tz)}${firstName ? `, ${firstName}` : ""}`,
    impact: impact.total > 0 ? `This week the team did ${impact.total} things, ~${savedText(impact.minutesSaved)} saved.` : undefined,
    line: toDo > 0 ? `${toDo} ${toDo === 1 ? "thing needs" : "things need"} you.` : "Everything is under control.",
  };
  const tiles = (
    <div role="group" aria-label="At a glance" className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
      <KpiTile label="Waiting for you" value={String(toDo)} note={toDo ? "Decisions and replies, on the right" : "Nothing waits on you"} icon={Inbox} tone="rust" />
      <KpiTile label="Clients" value={String(stats.clients)} note="Zen adds new ones from WhatsApp" icon={Users} tone="ochre" />
      <KpiTile label="Open tasks" value={String(stats.openTasks)} note={`${stats.dueThisWeek} due this week`} icon={ListChecks} tone="ink" />
      <KpiTile label="Unpaid" value={stats.unpaid} note="Across open invoices" icon={Wallet} tone="sage" />
    </div>
  );

  return (
    // The portal's canvas padding; on desktop the page fills the screen and the card's columns scroll on
    // their own (phones: minus the top bar and the tab bar). Very short screens scroll the page instead.
    <main className={`flex h-[calc(100dvh-60px-72px)] min-h-[560px] flex-col ${CANVAS} md:h-[calc(100dvh-60px)] md:min-h-[640px]`}>
      <HomeLive
        greeting={greetingText}
        meeting={<MeetingButton meeting={(meeting as Meeting | undefined) ?? null} />}
        tiles={tiles}
        brief={brief ?? null}
        chat={chat.slice(-50)}
        status={status}
        approvals={pending}
        needs={unanswered}
        coding={coding}
        switches={switches}
        usage={usage}
        tone={settingsView.nexiTone}
        autoRead={voice.autoRead}
      />
    </main>
  );
}

// Home stays blocking: with a streamed loading state, router.refresh() after an approval
// did not replace the approvals list (found by e2e/approvals.spec.ts).
export const instant = false;
