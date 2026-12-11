# Nexi on the Growth Nexus design system — design

Date: 2026-12-09 · Status: approved by the owner ("go", 2026-12-09)

## Intent

The owner wants Nexi to feel like a room of the Growth Nexus portal (getgrowthnexus.com), not a separate
product. In the owner's words: the design system is the portal's, not Nexi's; it may stay dark, but the
looks, UI/UX, style elements and tone are Growth Nexus branding.

This is the first of two projects. The second (later, its own spec) links the data: Nexi's agents use the
portal's MCP server (`getgrowthnexus.com/api/mcp`) so the brief covers portal orders, messages and tickets,
and Dona drafts portal replies as approval cards.

## Goals

- Nexi uses the Growth Nexus "Warm Editorial" system: palette, type, radii, elevation, motion rules, voice.
- Light mode is the portal's app palette, value for value. Dark mode ("Warm Night") is a warm-brown dark
  built from the same family, never graphite or black.
- Someone moving from `/admin` on the portal to Nexi sees the same brand: same font, same terracotta for
  action, same surfaces, same button and field shapes.

## Non-goals

- No change to Nexi's page structure, features or behaviour (Home chat, decisions rail, Code board,
  Studio, Calendar, Activity, Clients, Settings keep their layout and flows).
- No change to the agents, their persona or their Roman Urdu voice (owner's choices stand).
- No shared npm package between the two repos (two repos, one palette copied with a comment naming
  the source: `growth-nexus/src/lib/brand.ts`).
- No portal changes in this project.

## Anti-goals (a failure even if it works)

- Terracotta everywhere. The portal rule holds: terracotta is for action only (buttons, active nav,
  focus, links); if more than ~10% of a screen is terracotta, something is wrong.
- Gradients, glass, coloured shadows (the portal uses none).
- A "brown Linear": graphite structure with a brown tint. Dark must read warm.
- Losing Nexi's "colour means who" system (each agent's colour on her monogram, dot and stripe).

## Constraints

- Nexi's tokens are already central (`apps/web/src/app/globals.css`, Tailwind v4 `@theme inline`), and
  every page uses the old token names (`rust`, `cream`, `paper`, `sand`, `blush`, `line`, `ink`). Keep
  the names; change the values. Renaming would touch every file for no visible gain.
- Contrast: body text AA (4.5:1), large text and UI marks 3:1, on both modes. Terracotta `#ba4c33`
  measures only 2.95:1 on `#33241f`, so on dark the accent as TEXT uses the portal's on-dark blush
  `#e8a891`; terracotta stays a FILL (buttons) with cream text.
- Repo rules: 8px/4px spacing grid, motion only answers actions, reduced motion honoured, every
  `(app)` page calls `requireOwner()`, English UI and code.
- Deploy is manual on the VPS (`git pull` + `docker compose ... up -d --build`, runbook "Update").

## Approaches considered

- A. Tokens only: map values, keep components. Fast, but Nexi's shapes (serif titles, iris orb,
  pill tabs, six accent themes) stay, so it reads as "Nexi in our colours", not our system.
- **B. Tokens + components (chosen).** A, plus the shared components rebuilt on the portal's patterns:
  shell, buttons, fields, badges, cards, tables, empty and loading states, copy. Layouts stay.
- C. Rebuild Nexi's screens inside the portal's `/admin`. Rejected: Nexi's backend (always-on
  orchestrator, Postgres queue, Claude CLI logins) cannot run on Hostinger's Node hosting, and two
  logins plus duplicated features would follow.

## The design

### 1. Tokens (globals.css)

Light = portal app values (from `growth-nexus/src/lib/brand.ts`):

| Nexi token | Light | Portal source |
|---|---|---|
| chrome (rail, top bar) | `#f1e3d3` | sand (admin sidebar) |
| cream (sheet/page) | `#f8f4de` | canvas |
| paper (panels) | `#fffdf8` | surface |
| sand (hover, wells) | `#f5e9de` | surfaceSunken |
| blush (selected) | `#fdf2ee` | container |
| line | `#ead8c6` | line |
| line-strong | `#e0cab5` | outline |
| ink | `#33241f` | text |
| ink-soft | `#6e5a52` | textSec |
| rust (accent fill + text) | `#ba4c33` | primary |
| rust-hover | `#863a2a` | primaryHover |
| rust-deep (danger) | `#b3261e` | danger |
| ok / ok-tint | `#4a6b4f` / `#eaf0ea` | success |
| warn / warn-tint | `#8a5f1a` / `#f7eedd` | warning |

Dark "Warm Night" (builder tunes within these, checking contrast): chrome `#1c1411`, cream `#241a16`,
paper `#2c211c`, sand `#352821`, blush = terracotta 14% over paper, line `#3d2e27`, line-strong
`#544038`, ink `#f6eee4` (cream), ink-soft `#bfaea3` (≥4.5:1 on paper), accent text `#e8a891`,
accent fill `#c4573d` with cream text, danger `#f08a7c`, ok `#9cbf9f`, warn `#e0b25e`.

Shadows: warm brown only, as the portal (`rgba(51,36,31,…)`); panels separate by fill + 1px line, only
popovers and modals cast a shadow.

Agent colours ("colour means who" stays): retuned to the warm family. Nexi = terracotta. Others are
picked from the portal's accents and close relatives (sage, ochre, clay, plum-brown, teal-sage, slate,
sand), each distinct from its neighbours and from terracotta, monogram text ≥3:1 on its tint, per mode.
Builder's call on exact values; a contrast check script is part of the work.

### 2. Type, shape, motion

- One family: Manrope (portal), via `next/font/google`, replacing Geist and Instrument Serif.
  `.nexi-display` becomes Manrope bold with tight tracking (portal headings), not a serif.
- Radii: 4 (chips, badges), 8 (buttons, fields, nav items), 12 (cards, panels, modals, composer);
  999 for dots and avatars only.
- No gradients: `.nexi-orb` becomes solid terracotta.
- Motion keeps Nexi's rules (they match the portal's): answers actions only; reduced motion respected.

### 3. Themes

The accent picker (iris, saffron, sky, rose, jade, chalk) goes: the brand has one accent. Settings >
Appearance keeps Light / Dark / System. Default is Dark (Warm Night). A stored old theme value is
ignored, not an error.

### 4. Shell and components

- Wordmark: the Growth Nexus arch mark (already in `brand.tsx`) + "Nexi" in Manrope, with
  "Growth Nexus" as a small eyebrow where room allows.
- Rail + top bar follow the portal admin shell: sand rail (light) / chrome (dark), active item with a
  terracotta rule and blush fill, top bar with eyebrow + title like `AdminTopbar`.
- Buttons, fields, select, badges, tabs, cards, tables, skeletons, empty states follow the portal's
  `gn-*` patterns (filled terracotta primary, outline secondary, quiet ghost; focus ring = terracotta
  at low alpha).
- Approval cards, inbox rows and the chat keep their structure; they inherit the above.

### 5. Voice

UI microcopy (labels, buttons, empty states, errors) follows the portal: plain, warm, verb-first,
never blaming. Agents' own messages are unchanged.

## Delivery (batches, screenshots after each)

1. Tokens, fonts, themes (light/dark only), no gradients. Whole app recolours.
2. Shell: rail, top bar, sheet, wordmark, presence, command palette.
3. Components: buttons, fields, select, badges, tabs, cards, tables, approval card, inbox, composer,
   skeletons, empty states, copy pass.
4. Page pass: Home, Code, Calendar, Studio, Activity, Clients, client, Settings, login/setup at 375 and
   1280, light and dark.

Each batch: unit tests and lint green, E2E where the change touches tested UI, screenshots shown to the
owner, one PR. Deploy is the owner's VPS step after merge (or ours if access is given).

## Left to the builder

Exact dark values and agent colours within the rules above; which Nexi components merge into shared
primitives; E2E selector updates where text or roles change.
