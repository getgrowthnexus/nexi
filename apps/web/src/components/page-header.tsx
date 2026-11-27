export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[30px] font-extrabold leading-tight tracking-[-0.045em] sm:text-[34px]">{title}</h1>
        {subtitle && <p className="mt-1 text-[15px] text-ink-soft">{subtitle}</p>}
      </div>
      {children}
    </header>
  );
}

export function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-band border border-line bg-paper p-4 shadow-soft sm:p-6 ${className}`}>{children}</div>;
}

export function Empty({ children, art }: { children: React.ReactNode; art?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 rounded-band border border-dashed border-line px-4 py-4 text-[14px] text-ink-soft">
      {art}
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
      className="grid shrink-0 place-items-center rounded-lg bg-sand font-extrabold tracking-[-0.02em] text-rust-deep"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials}
    </span>
  );
}
