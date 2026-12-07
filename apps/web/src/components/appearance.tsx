"use client";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Check, Monitor, Moon, Sun } from "lucide-react";

/** Themes swap Nexi's colour (the accent). id matches [data-theme] in globals.css; colours are for the picker tiles. */
export const THEMES = [
  { id: "iris", name: "Iris", light: ["#e8e8ec", "#ffffff", "#5a4af0"], dark: ["#0c0d10", "#1a1b20", "#a397ff"] },
  { id: "saffron", name: "Saffron", light: ["#e8e8ec", "#ffffff", "#e29a14"], dark: ["#0c0d10", "#1a1b20", "#f2b33d"] },
  { id: "sky", name: "Sky", light: ["#e8e8ec", "#ffffff", "#2f80e4"], dark: ["#0c0d10", "#1a1b20", "#6ab4ff"] },
  { id: "rose", name: "Rose", light: ["#e8e8ec", "#ffffff", "#d9467a"], dark: ["#0c0d10", "#1a1b20", "#ff8fb5"] },
  { id: "jade", name: "Jade", light: ["#e8e8ec", "#ffffff", "#15916b"], dark: ["#0c0d10", "#1a1b20", "#4fd6a6"] },
  { id: "chalk", name: "Chalk", light: ["#e8e8ec", "#ffffff", "#1b1b1f"], dark: ["#0c0d10", "#1a1b20", "#ededef"] },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];

const KEY = "nexi-theme";

/** Runs before paint (in <head>) so a saved theme never flashes the default first. */
export const THEME_BOOT = `try{var t=localStorage.getItem("${KEY}");if(t)document.documentElement.dataset.theme=t}catch(e){}`;

function useThemePreset(): [ThemeId, (t: ThemeId) => void] {
  const [theme, setThemeState] = useState<ThemeId>("iris");
  useEffect(() => {
    const saved = document.documentElement.dataset.theme as ThemeId | undefined;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the theme the boot script already applied
    if (saved && THEMES.some((t) => t.id === saved)) setThemeState(saved);
  }, []);
  const set = (t: ThemeId) => {
    document.documentElement.dataset.theme = t;
    try {
      localStorage.setItem(KEY, t);
    } catch {
      // private mode: the theme still applies for this visit
    }
    setThemeState(t);
  };
  return [theme, set];
}

const MODES = [
  { id: "light", label: "Light", Icon: Sun },
  { id: "dark", label: "Dark", Icon: Moon },
  { id: "system", label: "System", Icon: Monitor },
] as const;

/** Settings > Appearance: light, dark or system, and a theme grid (each theme has both modes). */
export function AppearanceSettings() {
  const { theme: mode, resolvedTheme, setTheme: setMode } = useTheme();
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- next-themes only knows the mode after mount
  useEffect(() => setMounted(true), []);
  const [theme, setTheme] = useThemePreset();
  const dark = mounted && resolvedTheme === "dark";

  return (
    <div className="space-y-8">
      <div role="radiogroup" aria-label="Mode" className="flex max-w-md gap-1 rounded-lg bg-sand p-1">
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
                on ? "bg-paper text-ink shadow-[0_0_0_1px_var(--line)]" : "text-ink-soft hover:text-ink"
              }`}
            >
              <Icon size={15} aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      <div>
        <p className="mb-4 text-[13px] text-ink-soft">A theme picks Nexi&apos;s colour: it marks what is waiting for you. Each one works in light and dark.</p>
        <ul role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {THEMES.map((t) => {
            const [bg, card, accent] = dark ? t.dark : t.light;
            const on = theme === t.id;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={t.name}
                  onClick={() => setTheme(t.id)}
                  className={`w-full rounded-lg p-1 text-left transition-shadow ${on ? "ring-2 ring-ink" : "ring-1 ring-line hover:ring-line-strong"}`}
                >
                  <span className="relative block h-24 rounded-md p-3" style={{ background: bg }}>
                    <span className="block h-full w-3/4 rounded-sm p-2" style={{ background: card }}>
                      <span className="block h-2 w-2/3 rounded-full opacity-20" style={{ background: dark ? "#fff" : "#000" }} />
                      <span className="mt-1 block h-2 w-1/2 rounded-full opacity-20" style={{ background: dark ? "#fff" : "#000" }} />
                    </span>
                    <span className="absolute bottom-3 right-3 h-6 w-6 rounded-full" style={{ background: accent }} />
                    {on && (
                      <span className="absolute right-3 top-3 grid h-6 w-6 place-items-center rounded-full bg-ink text-cream">
                        <Check size={14} aria-hidden="true" />
                      </span>
                    )}
                  </span>
                  <span className={`block px-3 pb-2 pt-3 text-[13px] ${on ? "font-semibold text-ink" : "text-ink-soft"}`}>{t.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
