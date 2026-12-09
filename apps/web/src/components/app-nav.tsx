"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Clapperboard, Globe, History, House, Settings, Users, type LucideIcon, Code2 } from "lucide-react";

/** Pages in the portal's sidebar order: grouped under small section labels (shown when the sidebar is wide). */
export const NAV: { href: string; label: string; icon: LucideIcon; section: string; phone?: false }[] = [
  { href: "/", label: "Home", icon: House, section: "Desk" },
  { href: "/clients", label: "Clients", icon: Users, section: "Work" },
  { href: "/calendar", label: "Calendar", icon: CalendarDays, section: "Work" },
  { href: "/code", label: "Code", icon: Code2, section: "Work" },
  { href: "/studio", label: "Studio", icon: Clapperboard, section: "Work" },
  // Phones keep seven tabs; the portal is one tap away through search.
  { href: "/portal", label: "Portal", icon: Globe, section: "Work", phone: false },
  { href: "/activity", label: "Activity", icon: History, section: "Workspace" },
  { href: "/settings", label: "Settings", icon: Settings, section: "Workspace" },
];

function useActive() {
  const path = usePathname();
  return (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
}

/**
 * The desktop sidebar, on the portal's pattern (growth-nexus .gn-app-nav-link): from lg a 248px sidebar with
 * section labels and 36px icon + label rows at 13.5px; between md and lg a 72px rail with the label under
 * the icon. The current page sits on a paper tile with a hairline, its icon in terracotta, and the brand's
 * terracotta rule on the sidebar's edge. Home carries the count of decisions waiting.
 */
export function SideNav({ pending }: { pending: number }) {
  const isActive = useActive();
  return (
    <ul className="flex flex-col gap-[2px]">
      {NAV.map(({ href, label, icon: Icon, section }, i) => {
        const active = isActive(href);
        const newSection = i === 0 || NAV[i - 1].section !== section;
        return (
          <li key={href} className="relative">
            {newSection && <p className={`hidden px-[10px] pb-2 text-[12px] font-semibold text-ink-soft lg:block ${i === 0 ? "pt-1" : "pt-5"}`}>{section}</p>}
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={`group relative flex flex-col items-center gap-1 rounded-md px-1 py-2 text-[11px] font-medium lg:h-9 lg:flex-row lg:gap-3 lg:px-[10px] lg:py-0 lg:text-[13.5px] ${
                active ? "bg-paper font-semibold text-ink shadow-[inset_0_0_0_1px_var(--line)]" : "text-ink-soft hover:bg-rust/10 hover:text-ink"
              }`}
            >
              {active && <span aria-hidden="true" className="absolute -left-2 top-2 bottom-2 w-[3px] rounded-r-sm bg-rust lg:-left-3" />}
              <Icon size={18} strokeWidth={active ? 2.1 : 1.8} aria-hidden="true" className={`shrink-0 ${active ? "text-rust-text" : ""}`} />
              <span className="lg:flex-1 lg:truncate">{label}</span>
              {href === "/" && pending > 0 && (
                <span
                  className="absolute right-1 top-1 min-w-4 rounded-full bg-rust px-1 text-center text-[10px] font-semibold leading-4 tabular-nums text-on-rust lg:static lg:min-w-5 lg:px-[6px] lg:text-[11.5px] lg:leading-5"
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

/** Detail pages under a section: the breadcrumb's parent and the page's own name. */
const DETAIL: Record<string, string> = { "/clients": "Client", "/studio": "Idea", "/code": "Task" };

/**
 * The top bar's breadcrumb (portal DashboardTopbar): the section in muted 13px, a faint slash, then the page
 * in 15px bold. Detail pages read "Clients / Client". It is the page's visible title, so it is the h1.
 */
export function Breadcrumb() {
  const path = usePathname();
  const page = NAV.find((n) => (n.href === "/" ? path === "/" : path === n.href || path.startsWith(`${n.href}/`))) ?? NAV[0];
  const detail = page.href !== "/" && path !== page.href;
  const parent = detail ? page.label : page.section;
  const title = detail ? (DETAIL[page.href] ?? page.label) : page.label;
  return (
    <div className="flex min-w-0 items-center gap-2">
      {detail ? (
        <Link href={page.href} className="hidden whitespace-nowrap text-[13px] font-medium text-ink-soft hover:text-ink sm:inline">
          {parent}
        </Link>
      ) : (
        <span className="hidden whitespace-nowrap text-[13px] font-medium text-ink-soft sm:inline">{parent}</span>
      )}
      <span aria-hidden="true" className="hidden text-[13px] text-line-strong sm:inline">
        /
      </span>
      <h1 className="truncate text-[15px] font-bold tracking-[-0.01em] text-ink">{title}</h1>
    </div>
  );
}

/** Bottom tab bar for phones. */
export function TabBar({ pending }: { pending: number }) {
  const isActive = useActive();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-chrome md:hidden">
      <ul className="grid grid-cols-7 pb-[env(safe-area-inset-bottom)]">
        {NAV.filter((n) => n.phone !== false).map(({ href, label, icon: Icon }) => {
          const active = isActive(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`relative flex flex-col items-center gap-1 py-2 text-[10px] font-medium ${active ? "font-semibold text-ink" : "text-ink-soft"}`}
              >
                <span className={`grid h-7 w-10 place-items-center rounded-md ${active ? "bg-paper text-rust-text shadow-[inset_0_0_0_1px_var(--line)]" : ""}`}>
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
