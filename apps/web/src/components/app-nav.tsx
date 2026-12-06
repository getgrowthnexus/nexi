"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Clapperboard, History, House, Settings, Users, type LucideIcon, Code2 } from "lucide-react";

export const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/", label: "Home", icon: House },
  { href: "/clients", label: "Clients", icon: Users },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/code", label: "Code", icon: Code2 },
  { href: "/studio", label: "Studio", icon: Clapperboard },
  { href: "/activity", label: "Activity", icon: History },
  { href: "/settings", label: "Settings", icon: Settings },
];

function useActive() {
  const path = usePathname();
  return (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
}

/** Vertical list for the desktop sidebar. */
export function SideNav({ pending }: { pending: number }) {
  const isActive = useActive();
  return (
    <ul className="space-y-1">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(href);
        return (
          <li key={href}>
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={`group flex items-center gap-3 rounded-xl px-3 py-3 text-[14px] font-medium transition-colors ${
                active ? "nexi-raised text-ink" : "text-ink-soft hover:bg-paper/60 hover:text-ink"
              }`}
            >
              <Icon size={18} strokeWidth={2} aria-hidden="true" />
              <span className="flex-1">{label}</span>
              {href === "/" && pending > 0 && (
                <span
                  className="min-w-5 rounded-full px-2 text-center text-[11px] font-semibold tabular-nums text-ink-soft"
                  aria-label={`${pending} waiting for approval`}
                >
                  {pending}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Bottom tab bar for phones. */
export function TabBar({ pending }: { pending: number }) {
  const isActive = useActive();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-cream/90 backdrop-blur md:hidden">
      <ul className="grid grid-cols-7 pb-[env(safe-area-inset-bottom)]">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`relative flex flex-col items-center gap-1 py-3 text-[10px] font-semibold ${active ? "text-rust" : "text-ink-soft"}`}
              >
                <Icon size={21} strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
                {label}
                {href === "/" && pending > 0 && (
                  <span className="absolute right-[calc(50%-20px)] top-2 h-2 w-2 rounded-full bg-rust" aria-hidden="true" />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
