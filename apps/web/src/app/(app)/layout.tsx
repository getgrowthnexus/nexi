import Link from "next/link";
import { connection } from "next/server";
import { Breadcrumb, SideNav, TabBar } from "@/components/app-nav";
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
  const [status, tz, switches, usage, clients] = await Promise.all([liveStatus(), ownerTimezone(), agentSwitches(), usageView(), clientNames()]);

  return (
    <TimezoneProvider tz={tz}>
    <div className="min-h-screen bg-cream md:grid md:grid-cols-[72px_1fr] lg:grid-cols-[248px_1fr]">
      {/* The portal's admin sidebar: sand, a hairline on its right, brand row, grouped pages, the owner at the foot. */}
      <div className="hidden border-r border-line bg-chrome md:block">
        <aside className="sticky top-0 flex h-screen flex-col items-stretch">
          <Link href="/" aria-label="Nexi home" className="mx-auto flex h-[60px] shrink-0 items-center text-ink lg:mx-0 lg:px-[22px]">
            <span className="lg:hidden">
              <NexiMark size={26} />
            </span>
            <span className="hidden lg:block">
              <Wordmark />
            </span>
          </Link>
          <nav aria-label="Main" className="nexi-noscroll min-h-0 flex-1 overflow-y-auto px-2 pt-3 lg:px-3">
            <SideNav pending={status.pending} />
          </nav>
          <div className="flex flex-col items-center gap-2 border-t border-line px-2 py-3 lg:flex-row lg:gap-3 lg:px-4 lg:py-[14px]">
            <span title={session.user.name} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-rust text-[12px] font-semibold text-on-rust">
              {session.user.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="hidden min-w-0 flex-1 lg:block">
              <span className="block truncate text-[13px] font-semibold leading-tight text-ink">{session.user.name}</span>
              <span className="block text-[12px] leading-tight text-ink-soft">Owner</span>
            </span>
            <ThemeToggle />
          </div>
        </aside>
      </div>

      <div className="flex min-h-screen min-w-0 flex-col">
        {/* The portal's top bar: 60px on the canvas with a hairline under it; where you are on the left, tools on the right. */}
        <header className="sticky top-0 z-20 flex h-[60px] shrink-0 items-center gap-3 border-b border-line bg-cream px-4 sm:px-6 lg:px-8">
          <Link href="/" aria-label="Nexi home" className="shrink-0 md:hidden">
            <NexiMark size={24} />
          </Link>
          <span className="shrink-0 md:min-w-0 md:shrink">
            <Breadcrumb />
          </span>
          <span className="flex-1" />
          <div className="hidden w-[300px] lg:block">
            <SearchButton />
          </div>
          <SearchIcon className="lg:hidden" />
          <PresenceBar status={status} switches={switches} usage={usage} />
          <span className="hidden sm:block md:hidden">
            <ThemeToggle />
          </span>
        </header>
        {/* The canvas: pages sit straight on it, as in the portal; no framed sheet. */}
        <div className="min-w-0 flex-1 pb-[72px] md:pb-0">{children}</div>
      </div>
      <TabBar pending={status.pending} />
      <CommandPalette clients={clients} />
      <UndoToast />
    </div>
    </TimezoneProvider>
  );
}
