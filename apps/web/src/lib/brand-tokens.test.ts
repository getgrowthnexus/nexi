import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Nexi wears the Growth Nexus "Warm Editorial" system (spec 2026-12-09). Light mode copies the portal's app
 * palette (growth-nexus src/lib/brand.ts) value for value; dark mode ("Warm Night") is built from the same
 * warm family. These tests pin the brand values and keep every pairing readable in both modes.
 */
const css = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf8");

function block(selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  if (!match) throw new Error(`no ${selector} block in globals.css`);
  const vars: Record<string, string> = {};
  for (const m of match[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}

const light = block(":root");
const dark = { ...light, ...block(".dark") };

function resolve(vars: Record<string, string>, name: string, depth = 0): string {
  const value = vars[name];
  if (value === undefined) throw new Error(`${name} is not defined`);
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  if (ref && depth < 8) return resolve(vars, ref[1], depth + 1);
  return value.toLowerCase();
}

function rgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/.exec(hex);
  if (!m) throw new Error(`expected a #rrggbb colour, got ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const lin = (c: number) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function oklab(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const distance = (a: string, b: string) => {
  const [x, y] = [oklab(a), oklab(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};

describe("brand tokens", () => {
  it("light mode uses the portal's app palette", () => {
    expect(resolve(light, "--chrome")).toBe("#f1e3d3");
    expect(resolve(light, "--cream")).toBe("#f8f4de");
    expect(resolve(light, "--paper")).toBe("#fffdf8");
    expect(resolve(light, "--sand")).toBe("#f5e9de");
    expect(resolve(light, "--blush")).toBe("#fdf2ee");
    expect(resolve(light, "--line")).toBe("#ead8c6");
    expect(resolve(light, "--line-strong")).toBe("#e0cab5");
    expect(resolve(light, "--ink")).toBe("#33241f");
    expect(resolve(light, "--ink-soft")).toBe("#6e5a52");
    expect(resolve(light, "--rust")).toBe("#ba4c33");
    expect(resolve(light, "--rust-fill")).toBe("#ba4c33");
    expect(resolve(light, "--rust-hover")).toBe("#863a2a");
    expect(resolve(light, "--rust-deep")).toBe("#b3261e");
    expect(resolve(light, "--ok")).toBe("#4a6b4f");
    expect(resolve(light, "--warn")).toBe("#8a5f1a");
  });

  it("dark mode puts the accent as text in the portal's on-dark blush", () => {
    expect(resolve(dark, "--rust")).toBe("#e8a891");
  });

  for (const [mode, vars] of [
    ["light", light],
    ["dark", dark],
  ] as const) {
    describe(mode, () => {
      it("body text is readable on every surface (4.5:1)", () => {
        for (const surface of ["--paper", "--cream", "--sand", "--blush"]) {
          for (const text of ["--ink", "--ink-soft"]) {
            expect(contrast(resolve(vars, text), resolve(vars, surface)), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
          }
        }
      });

      it("accent text, status text and button labels are readable (4.5:1)", () => {
        for (const text of ["--rust", "--rust-deep", "--ok", "--warn"]) {
          expect(contrast(resolve(vars, text), resolve(vars, "--paper")), `${text} on --paper`).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrast(resolve(vars, "--on-rust"), resolve(vars, "--rust-fill"))).toBeGreaterThanOrEqual(4.5);
      });

      it("every agent has her own colour, apart from Nexi's terracotta and visible on the page", () => {
        const agents = Object.keys(vars).filter((k) => k.startsWith("--agent-") && k !== "--agent-nexi");
        expect(agents.length).toBeGreaterThanOrEqual(8);
        const fill = resolve(vars, "--rust-fill");
        const colours = agents.map((a) => resolve(vars, a));
        agents.forEach((agent, i) => {
          expect(distance(colours[i], fill), `${agent} vs Nexi`).toBeGreaterThanOrEqual(0.08);
          expect(contrast(colours[i], resolve(vars, "--paper")), `${agent} on --paper`).toBeGreaterThanOrEqual(3);
          colours.forEach((other, j) => {
            if (j > i) expect(distance(colours[i], other), `${agent} vs ${agents[j]}`).toBeGreaterThanOrEqual(0.05);
          });
        });
      });
    });
  }

  it("has one accent: no theme presets and no decorative gradients", () => {
    expect(css).not.toMatch(/\[data-theme=/);
    const orb = /\.nexi-orb\s*\{([^}]*)\}/.exec(css);
    expect(orb?.[1]).not.toMatch(/gradient/);
  });

  it("uses Manrope for UI and display type", () => {
    const theme = /@theme inline\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(theme).toMatch(/--font-sans:\s*var\(--font-manrope\)/);
    expect(theme).toMatch(/--font-display:\s*var\(--font-manrope\)/);
  });
});
