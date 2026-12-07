import Link from "next/link";
import { connection } from "next/server";
import { SideNav, TabBar } from "@/components/app-nav";
import { NexiMark, Wordmark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme";
import { liveStatus } from "@/lib/home-data";
import { agentSwitches } from "@/lib/agent-switches";
import { usageView } from "@/lib/usage-data";
import { PresenceBar } from "@/components/presence";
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
    <div className="min-h-screen md:grid md:grid-cols-[72px_1fr]">
      {/* The rail sits on the chrome: mark, pages, then the mode switch and the owner at the foot. */}
      <div className="hidden md:block">
        <aside className="sticky top-0 flex h-screen flex-col items-stretch px-2 pb-3 pt-2">
          <Link href="/" aria-label="Nexi home" className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-md text-ink hover:bg-sand">
            <NexiMark size={24} />
          </Link>
          <nav aria-label="Main">
            <SideNav pending={status.pending} />
          </nav>
          <div className="mt-auto flex flex-col items-center gap-2">
            <ThemeToggle />
            <span title={session.user.name} className="grid h-8 w-8 place-items-center rounded-full bg-sand text-[12px] font-semibold text-ink-soft">
              {session.user.name.slice(0, 1).toUpperCase()}
            </span>
          </div>
        </aside>
      </div>

      <div className="flex min-h-screen min-w-0 flex-col md:pb-2 md:pr-2">
        {/* Top bar, also on the chrome: search on the left, the team on duty on the right. */}
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 bg-chrome/90 px-3 backdrop-blur md:px-1">
          <Link href="/" aria-label="Nexi home" className="md:hidden">
            <Wordmark />
          </Link>
          <div className="hidden flex-1 md:block">
            <SearchButton />
          </div>
          <span className="flex-1 md:hidden" />
          <SearchIcon className="md:hidden" />
          <PresenceBar status={status} switches={switches} usage={usage} />
          <span className="md:hidden">
            <ThemeToggle />
          </span>
        </header>
        {/* The sheet: every page lives on this one framed surface. */}
        <div className="nexi-sheet min-w-0 flex-1 rounded-t-xl pb-24 md:rounded-xl md:pb-0">{children}</div>
      </div>
      <TabBar pending={status.pending} />
      <CommandPalette clients={clients} />
      <UndoToast />
    </div>
    </TimezoneProvider>
  );
}
