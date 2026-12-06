import { connection } from "next/server";
import { HomeLive } from "@/components/home-live";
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
  const glance = [
    { label: "clients", value: String(stats.clients) },
    { label: "open tasks", value: String(stats.openTasks) },
    { label: "due this week", value: String(stats.dueThisWeek) },
    { label: "unpaid", value: stats.unpaid },
  ];

  return (
    // No page scroll: Home is one full-height conversation (phones: minus the top bar and the tab bar).
    <main className="mx-auto flex h-[calc(100dvh-9.5rem)] max-w-[1480px] flex-col gap-4 overflow-hidden px-4 py-4 sm:px-8 md:h-dvh lg:px-12 lg:py-6">
      <HomeLive
        greeting={greetingText}
        meeting={<MeetingButton meeting={(meeting as Meeting | undefined) ?? null} />}
        stats={glance}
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
