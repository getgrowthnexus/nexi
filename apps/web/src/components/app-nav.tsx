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

/**
 * The desktop rail: icon over a small label, the current page marked by a filled tile and a bar on the
 * rail's edge. Home carries the count of decisions waiting.
 */
export function SideNav({ pending }: { pending: number }) {
  const isActive = useActive();
  return (
    <ul className="flex flex-col gap-1">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(href);
        return (
          <li key={href} className="relative">
            {active && <span aria-hidden="true" className="absolute -left-2 top-2 bottom-2 w-[3px] rounded-r-full bg-ink" />}
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={`group relative flex flex-col items-center gap-1 rounded-md px-1 py-2 text-[11px] font-medium ${
                active ? "text-ink" : "text-ink-soft hover:text-ink"
              }`}
            >
              <span className={`grid h-8 w-10 place-items-center rounded-md ${active ? "bg-sand" : "group-hover:bg-sand/60"}`}>
                <Icon size={18} strokeWidth={active ? 2.1 : 1.8} aria-hidden="true" />
              </span>
              <span className="flex-1">{label}</span>
              {href === "/" && pending > 0 && (
                <span
                  className="absolute right-1 top-1 min-w-4 rounded-full bg-rust px-1 text-center text-[10px] font-semibold leading-4 tabular-nums text-on-rust"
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
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-cream/95 backdrop-blur md:hidden">
      <ul className="grid grid-cols-7 pb-[env(safe-area-inset-bottom)]">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`relative flex flex-col items-center gap-1 py-2 text-[10px] font-medium ${active ? "text-ink" : "text-ink-soft"}`}
              >
                <span className={`grid h-7 w-10 place-items-center rounded-md ${active ? "bg-sand" : ""}`}>
                  <Icon size={19} strokeWidth={active ? 2.1 : 1.8} aria-hidden="true" />
                </span>
                {label}
                {href === "/" && pending > 0 && (
                  <span className="absolute right-[calc(50%-18px)] top-1 h-2 w-2 rounded-full bg-rust" aria-hidden="true" />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
