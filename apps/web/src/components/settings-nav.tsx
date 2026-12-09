"use client";
import { useEffect, useState } from "react";

export type SettingsSection = { id: string; label: string; hint: string };

/** Settings' left column: one link per section; the one in view is marked as you scroll. */
export function SettingsNav({ sections }: { sections: SettingsSection[] }) {
  const [active, setActive] = useState(sections[0]?.id);
  useEffect(() => {
    const els = sections.map((s) => document.getElementById(s.id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id);
      },
      { rootMargin: "0px 0px -70% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [sections]);
  return (
    <nav aria-label="Settings sections" className="space-y-1">
      {sections.map((s) => {
        const on = active === s.id;
        return (
          <a
            key={s.id}
            href={`#${s.id}`}
            aria-current={on ? "true" : undefined}
            onClick={(e) => {
              e.preventDefault();
              document.getElementById(s.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
              setActive(s.id);
            }}
            className={`relative block rounded-md px-3 py-2 ${on ? "bg-paper text-ink shadow-[inset_0_0_0_1px_var(--line)]" : "text-ink-soft hover:bg-rust/10 hover:text-ink"}`}
          >
            {on && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-[3px] rounded-r-sm bg-rust" />}
            <span className={`block text-[13.5px] ${on ? "font-semibold" : "font-medium"}`}>{s.label}</span>
            <span className="block truncate text-[12px] text-ink-soft">{s.hint}</span>
          </a>
        );
      })}
    </nav>
  );
}
