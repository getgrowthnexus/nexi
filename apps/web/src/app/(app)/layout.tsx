import { connection } from "next/server";
import { Monitor } from "lucide-react";
import { SideNav, TabBar } from "@/components/app-nav";
import { Wordmark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme";
import { liveStatus } from "@/lib/home-data";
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
  const [status, tz] = await Promise.all([liveStatus(), ownerTimezone()]);

  return (
    <TimezoneProvider tz={tz}>
    <div className="min-h-screen md:grid md:grid-cols-[240px_1fr]">
      <div className="hidden border-r border-line bg-paper md:block">
      <aside className="sticky top-0 flex h-screen flex-col px-4 py-6">
        <div className="px-2">
          <Wordmark />
        </div>
        <nav aria-label="Main" className="mt-8">
          <SideNav pending={status.pending} />
        </nav>
        <div className="mt-auto space-y-3">
          <div className="flex items-center gap-3 rounded-lg border border-line bg-cream px-3 py-3 text-[12px]">
            <Monitor size={16} aria-hidden="true" className="text-ink-soft" />
            <span className="flex-1 font-semibold">Your PC</span>
            <span className={`flex items-center gap-2 font-semibold ${status.bridgeOnline ? "text-ok" : "text-warn"}`}>
              <span className={`h-2 w-2 rounded-full ${status.bridgeOnline ? "bg-ok" : "bg-warn"}`} aria-hidden="true" />
              {status.bridgeOnline ? "Online" : "Offline"}
            </span>
          </div>
          <div className="flex items-center justify-between px-1">
            <span className="truncate text-[12px] text-ink-soft">{session.user.name}</span>
            <ThemeToggle />
          </div>
        </div>
      </aside>
      </div>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-paper/95 px-4 py-3 backdrop-blur md:hidden">
        <Wordmark />
        <ThemeToggle />
      </header>

      <div className="min-w-0 pb-24 md:pb-0">{children}</div>
      <TabBar pending={status.pending} />
    </div>
    </TimezoneProvider>
  );
}
