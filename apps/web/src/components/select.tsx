"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

export type SelectOption = { value: string; label: string; hint?: string };

/**
 * Searchable dropdown in the Nexi style (ARIA combobox + listbox). Replaces native <select>.
 * Type to filter, arrow keys to move, Enter to pick, Escape to close.
 */
export function Select(props: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
}) {
  const { label, value, options, onChange } = props;
  const id = useId();
  const listId = `${id}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find((o) => o.value === value);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => `${o.label} ${o.value} ${o.hint ?? ""}`.toLowerCase().includes(q));
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    searchRef.current?.focus();
    const i = Math.max(0, options.findIndex((o) => o.value === value));
    setActive(i);
    requestAnimationFrame(() => listRef.current?.children[i]?.scrollIntoView({ block: "nearest" }));
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, options, value]);

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function pick(o: SelectOption) {
    onChange(o.value);
    setOpen(false);
    setQuery("");
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(filtered.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const o = filtered[active];
      if (o) pick(o);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      setQuery("");
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <span id={`${id}-label`} className="mb-2 block text-[14px] font-semibold">
        {label}
      </span>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={`flex w-full items-center gap-3 rounded-md border bg-paper px-[14px] py-[10px] text-left text-[14px] ${open ? "border-rust" : "border-line hover:border-line-strong"}`}
      >
        <span id={`${id}-value`} className="min-w-0 flex-1 truncate">
          {selected ? (
            <>
              <span className="font-semibold">{selected.label}</span>
              {selected.hint && <span className="ml-2 text-[12px] text-ink-soft">{selected.hint}</span>}
            </>
          ) : (
            <span className="text-ink-soft">{props.placeholder ?? "Choose"}</span>
          )}
        </span>
        <ChevronDown size={17} aria-hidden="true" className={`shrink-0 text-ink-soft transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-lg border border-line bg-paper shadow-pop">
          <div className="flex items-center gap-2 border-b border-line px-3">
            <Search size={15} aria-hidden="true" className="text-ink-soft" />
            <input
              ref={searchRef}
              role="combobox"
              aria-label={`Search ${label.toLowerCase()}`}
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={filtered[active] ? `${id}-opt-${active}` : undefined}
              aria-autocomplete="list"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKey}
              placeholder={props.searchPlaceholder ?? "Search"}
              className="w-full bg-transparent py-3 text-[14px] outline-none placeholder:text-ink-soft/70 focus-visible:outline-none"
            />
          </div>
          <ul ref={listRef} id={listId} role="listbox" aria-label={label} className="max-h-64 overflow-y-auto p-1">
            {filtered.length === 0 && <li className="px-3 py-3 text-[13px] text-ink-soft">Nothing matches “{query}”.</li>}
            {filtered.map((o, i) => {
              const isSel = o.value === value;
              return (
                <li
                  key={o.value}
                  id={`${id}-opt-${i}`}
                  role="option"
                  aria-selected={isSel}
                  onPointerMove={() => setActive(i)}
                  onClick={() => pick(o)}
                  className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-[14px] ${i === active ? "bg-sand" : ""}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate ${isSel ? "font-semibold" : "font-semibold"}`}>{o.label}</span>
                    {o.hint && <span className="block truncate text-[12px] text-ink-soft">{o.hint}</span>}
                  </span>
                  {isSel && <Check size={16} aria-hidden="true" className="shrink-0 text-rust-text" />}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
