import Link from "next/link";
import { ChevronLeft, Sparkles, type LucideIcon } from "lucide-react";

/** Page title in the display type, a plain sentence under it, actions on the right. */
export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; icon?: LucideIcon; children?: React.ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
      <div className="min-w-0">
        <h1 className="nexi-display text-[32px] sm:text-[40px]">{title}</h1>
        {subtitle && <p className="mt-2 max-w-[60ch] text-[14px] text-ink-soft">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`nexi-raised rounded-lg p-6 ${className}`}>{children}</div>;
}

export function Empty({ children, art }: { children: React.ReactNode; art?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 rounded-lg border border-dashed border-line-strong px-6 py-6 text-[14px] text-ink-soft">
      {art ?? <Sparkles size={18} aria-hidden="true" className="shrink-0" />}
      <p>{children}</p>
    </div>
  );
}

/** Initials avatar for clients: square-ish, so clients never read as agents (agents are round). */
export function ClientBadge({ name, size = 40 }: { name: string; size?: number }) {
  const clean = name.replace(/^Demo\s*·\s*/, "");
  const initials = clean
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 place-items-center rounded-md border border-line bg-sand font-semibold tracking-[-0.02em] text-ink"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials}
    </span>
  );
}

export type FrameTab = { href: string; label: string; active: boolean; count?: number };

/**
 * The frame every work page uses (Home's structure): a 56px toolbar with the page name, its views as
 * tabs, and actions on the right; below it, columns that each scroll on their own (desktop) or stack
 * (phones). The sheet itself never scrolls on desktop.
 */
export function PageFrame({ title, tabs, actions, back, lead, children }: { title: string; tabs?: FrameTab[]; actions?: React.ReactNode; back?: { href: string; label: string }; lead?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="flex flex-col rounded-t-xl md:h-[calc(100dvh-4rem)] md:overflow-hidden md:rounded-xl">
      <div className="flex h-14 shrink-0 items-center gap-4 border-b border-line px-4 sm:gap-6 sm:px-6">
        {back && (
          <Link href={back.href} aria-label={back.label} className="-mr-2 grid h-8 w-8 shrink-0 place-items-center rounded-md text-ink-soft hover:bg-sand hover:text-ink sm:-mr-4">
            <ChevronLeft size={18} aria-hidden="true" />
          </Link>
        )}
        {lead}
        {/* Section / page, read as a breadcrumb, as the portal's top bar. */}
        <div className="flex min-w-0 shrink-0 items-baseline gap-2">
          <span aria-hidden="true" className="hidden whitespace-nowrap text-[13px] font-medium text-ink-soft sm:inline">
            Nexi <span className="text-line-strong">/</span>
          </span>
          <h1 className="min-w-0 truncate text-[16px] font-bold leading-tight tracking-[-0.01em] text-ink">{title}</h1>
        </div>
        {tabs && (
          <nav aria-label="Views" className="nexi-noscroll -mb-px flex h-full min-w-0 items-stretch gap-1 overflow-x-auto">
            {tabs.map((t) => (
              <Link
                key={t.href}
                href={t.href}
                aria-current={t.active ? "page" : undefined}
                className={`relative flex shrink-0 items-center gap-2 px-2 text-[13px] font-medium ${t.active ? "text-ink" : "text-ink-soft hover:text-ink"}`}
              >
                {t.label}
                {t.count !== undefined && <span className="rounded-sm bg-sand px-1 text-[11px] tabular-nums text-ink-soft">{t.count}</span>}
                {t.active && <span aria-hidden="true" className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-rust" />}
              </Link>
            ))}
          </nav>
        )}
        <span className="flex-1" />
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">{children}</div>
    </main>
  );
}

/** One column of a PageFrame. `side` columns are fixed-width panels; the main one takes the rest. */
export function Pane({ children, side, label, className = "" }: { children: React.ReactNode; side?: "left" | "right"; label?: string; className?: string }) {
  const w = className.includes("md:w-") ? "" : side === "left" ? "md:w-[280px]" : "md:w-[340px]";
  const edge = side === "left" ? `${w} md:shrink-0 md:border-r border-line` : side === "right" ? `${w} md:shrink-0 md:border-l border-line bg-paper/40` : "min-w-0 flex-1";
  return (
    <section aria-label={label} className={`nexi-noscroll min-h-0 md:overflow-y-auto ${edge} ${className}`}>
      {children}
    </section>
  );
}

/** A small label above a group inside a pane. */
export function PaneLabel({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2 px-1">
      <p className="text-[12px] font-medium text-ink-soft">{children}</p>
      {aside}
    </div>
  );
}
