import Link from "next/link";
import { ChevronLeft, Sparkles } from "lucide-react";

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

/** Portal page padding (AdminShell main): 16/24/32 sides, 24/32 top and bottom. */
export const CANVAS = "px-4 py-6 sm:px-6 sm:py-8 lg:px-8";

/** A segmented control (page views, filters): a paper strip with a hairline; the chosen item on blush in terracotta. */
export const SEGMENTED = "nexi-noscroll flex max-w-full overflow-x-auto rounded-lg border border-line bg-paper p-1";
export const segment = (active: boolean) =>
  `flex h-8 shrink-0 items-center gap-2 rounded-md px-3 text-[13.5px] ${
    active ? "bg-blush font-semibold text-rust-text shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--rust-fill)_22%,transparent)]" : "font-medium text-ink-soft hover:bg-sand hover:text-ink"
  }`;

/**
 * The frame every work page uses, on the portal's layout (admin Support/Messages): the page sits on the
 * canvas with the portal's padding; a toolbar row carries its views (a segmented control with counts) and
 * actions; below it one paper card (hairline, 12px radius) holds the page's columns, divided by hairlines.
 * On desktop the card fills the screen (`fill`; a plain list keeps its own height) and each column scrolls on
 * its own; on phones they stack. `bare` drops the card for pages whose content is its own cards (a first-run form).
 * The page's name is in the top bar's breadcrumb; detail pages (with `back`) also name the item here.
 */
export function PageFrame({ title, tabs, actions, back, lead, note, fill = true, bare = false, children }: { title: string; note?: React.ReactNode; fill?: boolean; bare?: boolean; tabs?: FrameTab[]; actions?: React.ReactNode; back?: { href: string; label: string }; lead?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className={`flex flex-col gap-6 ${CANVAS} md:h-[calc(100dvh-60px)]`}>
      {(back || tabs || actions || note) && (
        <div className="flex min-h-9 shrink-0 flex-wrap items-center gap-3">
          {back && (
            <>
              <Link href={back.href} aria-label={back.label} className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-line bg-paper text-ink-soft hover:border-rust-fill hover:text-rust-text">
                <ChevronLeft size={17} aria-hidden="true" />
              </Link>
              {lead}
              <h2 className="min-w-0 truncate text-[20px] font-bold leading-tight tracking-[-0.02em] text-ink">{title}</h2>
            </>
          )}
          {tabs && (
            <nav aria-label="Views" className={SEGMENTED}>
              {tabs.map((t) => (
                <Link key={t.href} href={t.href} aria-current={t.active ? "page" : undefined} className={segment(t.active)}>
                  {t.label}
                  {t.count !== undefined && <span className={`text-[12px] tabular-nums ${t.active ? "" : "text-ink-soft"}`}>{t.count}</span>}
                </Link>
              ))}
            </nav>
          )}
          {note && <p className="flex min-w-0 items-center gap-2 text-[14px] leading-[1.6] text-ink-soft">{note}</p>}
          <span className="flex-1" />
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={`flex min-h-0 flex-col md:flex-row ${fill ? "flex-1" : ""} ${bare ? "" : "overflow-hidden rounded-lg border border-line bg-paper"}`}>{children}</div>
    </main>
  );
}

/** One column of a PageFrame. `side` columns are fixed-width panels; the main one takes the rest. */
export function Pane({ children, side, label, className = "" }: { children: React.ReactNode; side?: "left" | "right"; label?: string; className?: string }) {
  const w = className.includes("md:w-") ? "" : side === "left" ? "md:w-[280px]" : "md:w-[340px]";
  const edge =
    side === "left"
      ? `${w} md:shrink-0 border-b md:border-b-0 md:border-r border-line`
      : side === "right"
        ? `${w} md:shrink-0 border-t md:border-t-0 md:border-l border-line`
        : "min-w-0 flex-1";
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
      <p className="text-[12px] font-semibold text-ink-soft">{children}</p>
      {aside}
    </div>
  );
}
