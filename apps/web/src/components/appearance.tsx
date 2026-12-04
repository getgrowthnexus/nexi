"use client";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Check, Monitor, Moon, Sun } from "lucide-react";

/** Themes: id matches [data-theme] in globals.css. Preview colors are only for the picker tiles. */
export const THEMES = [
  { id: "ink", name: "Ink and paper", light: ["#f1f1f3", "#ffffff", "#17161c"], dark: ["#1d1c25", "#292831", "#f1f0f5"] },
  { id: "lime", name: "Lime", light: ["#f1f1f3", "#ffffff", "#a9d82c"], dark: ["#1e1d26", "#2a2933", "#c6f24e"] },
  { id: "sky", name: "Sky", light: ["#eaeff4", "#ffffff", "#2585e0"], dark: ["#1a2230", "#25303f", "#6cc4ff"] },
  { id: "tangerine", name: "Tangerine", light: ["#f1eeeb", "#ffffff", "#ea6f24"], dark: ["#231d1c", "#2f2826", "#ff8a3d"] },
  { id: "bubblegum", name: "Bubblegum", light: ["#f2ecef", "#ffffff", "#e0508b"], dark: ["#261c22", "#33272e", "#ff9cc8"] },
  { id: "lavender", name: "Lavender", light: ["#edebf6", "#ffffff", "#7357ec"], dark: ["#1f1c2e", "#2b283c", "#a594ff"] },
  { id: "matcha", name: "Matcha", light: ["#ebefea", "#ffffff", "#3d6a33"], dark: ["#1b221c", "#272f27", "#8cc47a"] },
  { id: "mitti", name: "Mitti", light: ["#f2ece8", "#ffffff", "#b4522e"], dark: ["#241d1c", "#302826", "#e58a62"] },
  { id: "gold", name: "Qawwali gold", light: ["#f1ecee", "#ffffff", "#a2780f"], dark: ["#261b21", "#33262d", "#d9b45a"] },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];

const KEY = "nexi-theme";

/** Runs before paint (in <head>) so a saved theme never flashes the default first. */
export const THEME_BOOT = `try{var t=localStorage.getItem("${KEY}");if(t)document.documentElement.dataset.theme=t}catch(e){}`;

function useThemePreset(): [ThemeId, (t: ThemeId) => void] {
  const [theme, setThemeState] = useState<ThemeId>("ink");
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
      <div role="radiogroup" aria-label="Mode" className="nexi-raised flex gap-1 rounded-full p-1">
        {MODES.map(({ id, label, Icon }) => {
          const on = mounted && mode === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setMode(id)}
              className={`flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-3 text-[13px] font-semibold transition-colors ${
                on ? "bg-rust text-on-rust shadow-soft" : "text-ink-soft hover:text-ink"
              }`}
            >
              <Icon size={15} aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      <div>
        <p className="mb-4 text-[13px] text-ink-soft">Every theme has a light and a dark version. Light, Dark and System only change how you see it.</p>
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
                  className={`w-full rounded-[24px] p-1 text-left transition-shadow ${on ? "ring-2 ring-rust" : "ring-1 ring-line hover:ring-ink-soft"}`}
                >
                  <span className="relative block h-24 rounded-[20px] p-4" style={{ background: bg }}>
                    <span className="block h-3 w-3/5 rounded-full" style={{ background: card }} />
                    <span className="mt-2 block h-3 w-2/5 rounded-full" style={{ background: card }} />
                    <span className="absolute bottom-4 right-4 h-6 w-16 rounded-full" style={{ background: accent }} />
                    {on && (
                      <span className="absolute left-3 top-3 grid h-6 w-6 place-items-center rounded-full bg-rust text-on-rust">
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
