import { connection } from "next/server";
import { SideNav, TabBar } from "@/components/app-nav";
import { Wordmark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme";
import { liveStatus } from "@/lib/home-data";
import { agentSwitches } from "@/lib/agent-switches";
import { usageView } from "@/lib/usage-data";
import { TeamPanel } from "@/components/team-controls";
import { CommandPalette, SearchButton, SearchIcon } from "@/components/command-palette";
import { UndoToast } from "@/components/undo-toast";
import { clientNames } from "@/lib/crm-data";
import { getSession } from "@/lib/session";
import { ownerTimezone } from "@/lib/owner-timezone";
import { TimezoneProvider } from "@/components/timezone";
import { redirect } from "next/navigation";

// Every dashboard page is private and per-session, so the auth check blocks rendering on purpose.
export const instant = false;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await connection(); // sessions are checked against the clock on every request
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.twoFactorVerified) redirect("/setup");
  const [status, tz, switches, usage, clients] = await Promise.all([liveStatus(), ownerTimezone(), agentSwitches(), usageView(), clientNames()]);

  return (
    <TimezoneProvider tz={tz}>
    <div className="min-h-screen md:grid md:grid-cols-[264px_1fr]">
      <div className="hidden md:block">
      <aside className="sticky top-0 flex h-screen flex-col overflow-y-auto px-4 py-6">
        <div className="px-3">
          <Wordmark />
        </div>
        <div className="mt-8">
          <SearchButton />
        </div>
        <nav aria-label="Main" className="mt-2">
          <SideNav pending={status.pending} />
        </nav>
        <div className="mt-auto space-y-3 pt-8">
          <TeamPanel status={status} switches={switches} usage={usage} poll />
          <div className="flex items-center justify-between px-3">
            <span className="truncate text-[12px] text-ink-soft">{session.user.name}</span>
            <ThemeToggle />
          </div>
        </div>
      </aside>
      </div>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-cream/90 px-4 py-3 backdrop-blur md:hidden">
        <Wordmark />
        <span className="flex items-center gap-1">
          <SearchIcon />
          <ThemeToggle />
        </span>
      </header>

      <div className="min-w-0 pb-24 md:pb-0">{children}</div>
      <TabBar pending={status.pending} />
      <CommandPalette clients={clients} />
      <UndoToast />
    </div>
    </TimezoneProvider>
  );
}
