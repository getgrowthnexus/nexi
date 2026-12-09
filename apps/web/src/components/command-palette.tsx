"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { ArrowRight, MessagesSquare, Moon, Pause, Play, Power, Search, Sun, User, type LucideIcon } from "lucide-react";
import { NAV } from "./app-nav";
import { flipSwitch } from "./team-controls";

type Command = { id: string; label: string; hint: string; icon: LucideIcon; run: () => void | Promise<void>; keywords?: string };

/** Matches every word of the query somewhere in the label, hint or keywords. */
export function matches(c: { label: string; hint: string; keywords?: string }, query: string): boolean {
  const hay = `${c.label} ${c.hint} ${c.keywords ?? ""}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

const SWITCHABLE = [
  ["zen", "Zen"],
  ["dona", "Dona"],
  ["alice", "Alice"],
  ["brief", "Daily brief"],
] as const;

/** Opens the command box from anywhere (the sidebar's Search button). */
export function openCommandPalette() {
  window.dispatchEvent(new Event("nexi:command"));
}

export function SearchButton() {
  return (
    <button
      type="button"
      onClick={openCommandPalette}
      className="flex h-9 w-full max-w-[300px] items-center gap-2 rounded-md border border-line bg-paper pl-3 pr-2 text-[13.5px] text-ink-soft hover:border-line-strong hover:text-ink"
    >
      <Search size={15} aria-hidden="true" />
      <span className="flex-1 text-left">Search or ask Nexi</span>
      <kbd className="rounded-sm border border-line px-2 py-1 font-sans text-[11px] font-medium leading-none">Ctrl K</kbd>
    </button>
  );
}

/**
 * Ctrl+K (or Cmd+K): go anywhere, open a client, ask Nexi, switch agents or the theme. Arrows move,
 * Enter runs, Esc closes. Typing something no command matches offers to ask Nexi.
 */
export function CommandPalette({ clients }: { clients: { id: number; name: string }[] }) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const show = () => {
      setQuery("");
      setActive(0);
      setNote(null);
      setOpen(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (document.querySelector('[aria-label="Command box"]')) setOpen(false);
        else show();
      }
    };
    const onOpen = show;
    window.addEventListener("keydown", onKey);
    window.addEventListener("nexi:command", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("nexi:command", onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const close = () => setOpen(false);
  const go = (href: string) => () => {
    close();
    router.push(href);
  };
  const flip = (target: Parameters<typeof flipSwitch>[0], change: Parameters<typeof flipSwitch>[1], done: string) => async () => {
    const saved = await flipSwitch(target, change);
    setNote(saved ? done : "Could not save that. Try again.");
    if (saved) {
      router.refresh();
      setTimeout(close, 700);
    }
  };

  const commands = useMemo<Command[]>(() => {
    const list: Command[] = [
      ...NAV.map((n) => ({ id: `go-${n.href}`, label: n.label, hint: "Go to page", icon: n.icon, run: go(n.href), keywords: "open page" })),
      ...clients.map((c) => ({ id: `client-${c.id}`, label: c.name, hint: "Client", icon: User, run: go(`/clients/${c.id}`), keywords: "client open" })),
      { id: "pause-all", label: "Pause all for 1 hour", hint: "Agents", icon: Pause, run: flip("all", { off: true, minutes: 60 }, "Everything is paused for 1 hour."), keywords: "stop off" },
      { id: "resume-all", label: "Resume all", hint: "Agents", icon: Play, run: flip("all", { off: false }, "Everyone is back on."), keywords: "on start" },
      ...SWITCHABLE.flatMap(([id, name]) => [
        { id: `off-${id}`, label: `Turn ${name} off`, hint: "Until you turn it on", icon: Power, run: flip(id, { off: true, minutes: null }, `${name} is off.`), keywords: "pause stop" },
        { id: `on-${id}`, label: `Turn ${name} on`, hint: "Agents", icon: Power, run: flip(id, { off: false }, `${name} is on.`), keywords: "resume start" },
      ]),
      {
        id: "theme",
        label: resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode",
        hint: "Appearance",
        icon: resolvedTheme === "dark" ? Sun : Moon,
        run: () => {
          setTheme(resolvedTheme === "dark" ? "light" : "dark");
          close();
        },
        keywords: "theme dark light",
      },
    ];
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- go and flip only close over stable setters
  }, [clients, resolvedTheme]);

  const ask: Command | null = query.trim()
    ? {
        id: "ask",
        label: `Ask Nexi: “${query.trim()}”`,
        hint: "Sends it to Nexi on Home",
        icon: MessagesSquare,
        run: async () => {
          const res = await fetch("/api/manager", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: query.trim() }) });
          if (!res.ok) return setNote("Could not send. Try again.");
          close();
          router.push("/");
          router.refresh();
        },
      }
    : null;
  const shown = [...commands.filter((c) => matches(c, query)).slice(0, 8), ...(ask ? [ask] : [])];
  const pos = Math.min(active, Math.max(shown.length - 1, 0));

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[12vh] backdrop-blur-sm" onMouseDown={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command box"
        onMouseDown={(e) => e.stopPropagation()}
        className="nexi-pop w-full max-w-xl overflow-hidden rounded-band bg-paper shadow-pop"
      >
        <div className="flex items-center gap-3 border-b border-line px-5">
          <Search size={18} aria-hidden="true" className="text-ink-soft" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls="command-list"
            aria-label="Search or ask Nexi"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              else if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, shown.length - 1));
              else if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
              else if (e.key === "Enter") void shown[pos]?.run();
              else return;
              e.preventDefault();
            }}
            placeholder="Go to, open a client, or ask Nexi…"
            className="min-w-0 flex-1 bg-transparent py-5 text-[15px] outline-none placeholder:text-ink-soft/70"
          />
          <kbd className="rounded-md bg-sand px-2 py-1 text-[11px] text-ink-soft">Esc</kbd>
        </div>
        {note ? (
          <p role="status" className="px-6 py-6 text-[14px]">
            {note}
          </p>
        ) : (
          <ul id="command-list" role="listbox" aria-label="Commands" className="max-h-[50vh] overflow-y-auto p-2">
            {shown.map((c, i) => (
              <li key={c.id} role="option" aria-selected={i === pos}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => void c.run()}
                  className={`flex w-full items-center gap-4 rounded-2xl px-4 py-3 text-left ${i === pos ? "bg-blush" : ""}`}
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sand text-ink">
                    <c.icon size={16} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium">{c.label}</span>
                    <span className="block truncate text-[12px] text-ink-soft">{c.hint}</span>
                  </span>
                  {i === pos && <ArrowRight size={15} aria-hidden="true" className="text-ink-soft" />}
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="px-4 py-6 text-[14px] text-ink-soft">Type to search, or write a question for Nexi.</li>}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Phones: a search icon in the top bar opens the same command box. */
export function SearchIcon({ className = "" }: { className?: string }) {
  return (
    <button type="button" onClick={openCommandPalette} aria-label="Search" className={`${className} grid h-9 w-9 place-items-center rounded-md border border-line text-ink-soft hover:bg-sand hover:text-ink`}>
      <Search size={18} aria-hidden="true" />
    </button>
  );
}
