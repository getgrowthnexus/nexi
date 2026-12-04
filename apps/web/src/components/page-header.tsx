import { Sparkles, type LucideIcon } from "lucide-react";
export function PageHeader({ title, subtitle, icon: Icon, children }: { title: string; subtitle?: string; icon?: LucideIcon; children?: React.ReactNode }) {
  return (
    <header className="mb-12 flex flex-wrap items-end justify-between gap-4">
      <div className="flex items-center gap-4">
        {Icon && (
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-line bg-paper text-ink">
            <Icon size={22} aria-hidden="true" />
          </span>
        )}
        <div>
          <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.035em]">{title}</h1>
          {subtitle && <p className="mt-1 text-[14px] text-ink-soft">{subtitle}</p>}
        </div>
      </div>
      {children}
    </header>
  );
}

export function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-[24px] border border-line bg-paper p-6 sm:p-8 ${className}`}>{children}</div>;
}

export function Empty({ children, art }: { children: React.ReactNode; art?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 rounded-[24px] border border-dashed border-line px-6 py-6 text-[14px] text-ink-soft">
      {art ?? <Sparkles size={18} aria-hidden="true" className="shrink-0" />}
      <p>{children}</p>
    </div>
  );
}

/** Initials avatar for clients (agents get illustrated avatars). */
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
      className="grid shrink-0 place-items-center rounded-lg bg-sand font-semibold tracking-[-0.02em] text-rust"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials}
    </span>
  );
}
