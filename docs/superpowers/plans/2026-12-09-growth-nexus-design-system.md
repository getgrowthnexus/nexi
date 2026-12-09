# Nexi on the Growth Nexus design system — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nexi's dashboard looks, reads and behaves like a room of the Growth Nexus portal, in light and a warm dark.

**Architecture:** Keep Nexi's token names, swap their values to the portal palette (light) and a warm-brown dark; one font (Manrope); drop the accent picker and gradients; then rebuild the shell and shared components on the portal's patterns. Page layouts and behaviour do not change.

**Tech Stack:** Next.js 16 (apps/web), Tailwind v4 `@theme inline`, next-themes, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-growth-nexus-design-system-design.md`

## Global Constraints

- Light values exactly as the spec's token table (source: growth-nexus `src/lib/brand.ts`).
- Contrast: text 4.5:1, large text and UI marks 3:1, both modes. On dark, accent as text = `#e8a891`.
- Terracotta for action only; no gradients; shadows warm brown `rgba(51,36,31,…)`, popovers/modals only.
- Radii 4 / 8 / 12; 999 for dots and avatars only. Font: Manrope only.
- Modes: Light / Dark / System, default Dark. No accent themes.
- Keep token names (`rust`, `cream`, `paper`, `sand`, `blush`, `line`, `line-strong`, `ink`, `ink-soft`, `ok`, `warn`, `rust-deep`, `agent-*`).
- 8px/4px spacing grid; motion only answers actions; English UI and code.

## Review Focus

- A browser with an old `nexi-theme` value in localStorage (e.g. "sky") — the app must still render the brand accent, no broken colours (Task 2 test).
- Dark mode text on every surface (paper, cream, sand, blush) — ink and ink-soft must pass 4.5:1 (Task 1 test).
- Agent monograms: each agent colour must stay distinct from terracotta and readable on its own tint (Task 1 test).
- System mode on a light OS — the light palette applies, theme-color meta is warm, not grey (Task 2).
- Phone width 375px after the shell rebuild — rail/tab bar and top bar fit without horizontal scroll (Task 3 screenshot check).

---

### Task 1: Brand tokens with a contrast test

**Files:**
- Modify: `apps/web/src/app/globals.css` (accent theme blocks, `:root`, `.dark`, `@theme inline`, `.nexi-orb`, `.nexi-display`, `body`)
- Create: `apps/web/src/lib/brand-tokens.test.ts`

**Interfaces:**
- Produces: CSS variables with unchanged names; `--font-sans` and `--font-display` both point to `var(--font-manrope)`.

- [ ] **Step 1: Write the failing test** `brand-tokens.test.ts`: reads globals.css, extracts the `:root {…}` and `.dark {…}` custom properties, and asserts
  - light: `--cream #f8f4de`, `--paper #fffdf8`, `--ink #33241f`, `--rust #ba4c33`, `--line #ead8c6`, `--rust-deep #b3261e`;
  - contrast ≥ 4.5 for `ink` and `ink-soft` on `paper`, `cream`, `sand` in both modes; `on-rust` on `rust-fill` ≥ 4.5 both modes; dark accent text `--rust` on `--paper` ≥ 4.5;
  - every `--agent-*` (except nexi) differs from `--rust-fill` by ΔE (oklab distance) ≥ 0.08 in both modes;
  - the file contains no `linear-gradient` and no `[data-theme=` selector.
- [ ] **Step 2: Run** `pnpm vitest run apps/web/src/lib/brand-tokens.test.ts` — expect FAIL on the light values.
- [ ] **Step 3: Implement** the spec's light table and Warm Night values in `:root` / `.dark`, remove the six `[data-theme]` blocks (accent vars become direct values), `.nexi-orb` = solid `var(--rust-fill)`, radii 4/8/12 in `@theme inline` (`--radius-sm 4px`, `--radius-md 8px`, `--radius-lg … --radius-3xl 12px`, `--radius-band 12px`), warm-brown shadows, `.nexi-display` = Manrope 700, tracking -0.02em.
- [ ] **Step 4: Run** the test — PASS. Tune dark values/agent colours until it does.
- [ ] **Step 5: Commit** `feat(web): Growth Nexus brand tokens, warm dark`.

### Task 2: Manrope, modes only, warm meta

**Files:**
- Modify: `apps/web/src/app/layout.tsx` (fonts, `data-theme` attribute removed, themeColor `#f1e3d3` light / `#1c1411` dark)
- Modify: `apps/web/src/components/appearance.tsx` (remove `THEMES`, `ThemeId`, `useThemePreset`, theme grid; `THEME_BOOT` clears a stale `nexi-theme` key)
- Modify: `apps/web/e2e/appearance.spec.ts`

**Interfaces:**
- Consumes: Task 1 variables.
- Produces: `THEME_BOOT: string` (still exported, used by layout); `AppearanceSettings()` renders only the Mode radiogroup.

- [ ] **Step 1: Rewrite the E2E** "a mode picked in Settings stays after a reload": set localStorage `nexi-theme=sky` first, pick Light, reload → html has no `dark` class and no `data-theme` attribute; no radio named "Sky" exists; pick Dark → `dark` class.
- [ ] **Step 2: Run** `pnpm test:e2e e2e/appearance.spec.ts` (or, if E2E cannot run here, `pnpm typecheck` + the unit suite) — expect FAIL.
- [ ] **Step 3: Implement** Manrope via `next/font/google` as `--font-manrope` (weights 400–800), drop Geist and Instrument Serif, the theme grid and its copy.
- [ ] **Step 4: Run** the E2E, `pnpm --filter @nexi/web typecheck`, `pnpm --filter @nexi/web lint`, `pnpm vitest run` — all green.
- [ ] **Step 5: Screenshots** Home, Settings, Code at 1280 in light and dark (seed-demo DB) for the owner. **Commit** `feat(web): Manrope, light/dark only`.

### Task 3: Shell on the portal admin pattern

**Files:** `components/brand.tsx` (Wordmark: arch mark + "Nexi" Manrope 800, eyebrow "Growth Nexus"), `components/app-nav.tsx` (rail: active = blush fill + 2px terracotta rule on the leading edge, labels Manrope 12/600), `components/page-header.tsx` (toolbar: eyebrow + title like portal `AdminTopbar`), `components/presence.tsx`, `components/command-palette.tsx`, `app/(app)/layout.tsx` (sheet radius 12).
- [ ] Update any E2E that reads changed text; run unit + affected E2E; screenshots at 375 and 1280, both modes (no horizontal scroll at 375). Commit `feat(web): portal-style shell`.

### Task 4: Shared components and copy

**Files:** `field.tsx`, `select.tsx`, `skeleton.tsx`, `approval-card.tsx`, `inbox.tsx`, `nexi-chat.tsx` (composer radius 12, send = solid terracotta), `illustrations.tsx` / empty states, `undo-toast.tsx`, plus a `globals.css` button layer matching the portal's primary / secondary / ghost / danger (`gn-btn` shapes: 8px radius, 40px height, Manrope 600 14px, focus ring terracotta 22%).
- [ ] Copy pass: verb-first buttons, errors that never blame, empty states that say what to do next (portal voice). Run unit + full E2E; screenshots. Commit `feat(web): portal-style components`.

### Task 5: Page pass and handoff

- [ ] Walk Home, Code, Calendar, Studio, Activity, Clients, client, Settings, login, setup at 375 and 1280, light and dark; fix stray hard-coded colours (`grep -rn "#[0-9a-f]\{6\}" src/components src/app` outside globals.css), serif leftovers, pill buttons.
- [ ] Full unit + E2E green; update `CLAUDE.md` (Key decisions: 2026-12-09 Growth Nexus design system replaces Night Desk; Conventions: tokens/fonts); PR; owner deploys with the runbook "Update" step.
