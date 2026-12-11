"use client";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";

const KEY = "nexi-theme";

/**
 * Nexi has one accent, Growth Nexus terracotta (2026-12-09). Older versions saved an accent preset under
 * "nexi-theme"; this runs before paint (in <head>) and drops it, so nothing is left to switch on.
 */
export const THEME_BOOT = `try{localStorage.removeItem("${KEY}");delete document.documentElement.dataset.theme}catch(e){}`;

const MODES = [
  { id: "light", label: "Light", Icon: Sun },
  { id: "dark", label: "Dark", Icon: Moon },
  { id: "system", label: "System", Icon: Monitor },
] as const;

/** Settings > Appearance: light, dark or follow the system. */
export function AppearanceSettings() {
  const { theme: mode, setTheme: setMode } = useTheme();
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- next-themes only knows the mode after mount
  useEffect(() => setMounted(true), []);

  return (
    <div
      role="radiogroup"
      aria-label="Mode"
      className="flex max-w-md gap-1 rounded-lg bg-sand p-1"
    >
      {MODES.map(({ id, label, Icon }) => {
        const on = mounted && mode === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => setMode(id)}
            className={`flex flex-1 items-center justify-center gap-2 rounded-md px-4 py-2 text-[13px] font-medium transition-colors ${
              on
                ? "bg-paper text-ink shadow-[0_0_0_1px_var(--line)]"
                : "text-ink-soft hover:text-ink"
            }`}
          >
            <Icon size={15} aria-hidden="true" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
