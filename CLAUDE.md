# Nexi — Project Brain

## What this project is
Nexi is a personal multi-agent command center. A Next.js dashboard runs on the owner's VPS. Multiple Claude agents work around the clock: they talk to clients on WhatsApp, write code across several GitHub accounts and local PC folders, manage 2-3 YouTube channels, and control the Windows PC. They all report to one dashboard. When the owner opens it (any time of day), they see a morning brief: what each client asked for, what was built, and what is waiting for approval. Single user for now; keep the door open to turn it into a product later.

## Stack & tools
- Frontend/backend: Next.js (latest, App Router), TypeScript. Exact stack TBD in design spec.
- Agents: Claude Code CLI, logged in with two Claude **Pro** accounts (one general, one for coding). Policy check pending (see Key decisions).
- Hosting: Hostinger KVM4 VPS, owner's own domain (subdomain TBD).
- PC bridge: small agent on the owner's Windows 11 PC for desktop control and local folder coding.
- WhatsApp: the existing WhatsApp Business App connector already used with Claude.
- GitHub: 3-4 accounts connected at once.
- Deploy targets: Vercel and Netlify (per project).
- Video tools in use: RunPod, ElevenLabs.
- Budget: $20-50/month beyond Claude subscriptions.

## Structure
- `CLAUDE.md` — this brain
- `docs/design-spec.md` — design spec and architecture (v0.1, approved 2026-11-27)
- `docs/superpowers/plans/2026-11-27-phase-1-mvp.md` — Phase 1 implementation plan (13 tasks)
- `docs/superpowers/plans/2026-11-27-voices.md` — voices plan (ElevenLabs)
- `docs/runbook.md` — VPS deploy and operations guide
- `docs/phase-1-decisions.md` — every build decision, review fixes, deferred minor issues
- `docs/superpowers/specs/2026-11-28-phase-2-coding-design.md` + `docs/superpowers/plans/2026-11-28-phase-2-coding.md` — Phase 2 (Alice + Iqra) design and plan
- `docs/phase-2-decisions.md` — Phase 2 rulings, review fixes, deferred minors
- `apps/bridge/src/coding/` — coding on the PC: workspace (clone/branch/worktree/zip backup), run-claude (agent runner + tool guard), task-runner (Alice → Iqra → 2 fix rounds), publish (push, PR, squash-merge, Vercel/Netlify deploy), coding-host (one task at a time, outbox), roles/alice.md + iqra.md
- `apps/orchestrator/src/coding-dispatch.ts` (picks the next task, records progress/results), `src/pipelines/coding-intake.ts` (Nexi's chat turn → project + task)
- `Dockerfile`, `docker-compose.prod.yml`, `Caddyfile`, `.env.production.example` — production deploy
- `deploy/caddy-attach.sh` (shared Caddy link, cron 5 min), `deploy/heal.sh` (restarts an unhealthy Nexi container, cron 2 min)

## Conventions
- Local dev DB: `pnpm db:dev` (embedded Postgres 17 on 127.0.0.1:5433). App data is in the UTF-8 database `nexi` (the cluster default on Windows is WIN1252, which cannot store Urdu). Migrate: `cd packages/db && DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/nexi npx drizzle-kit migrate`. Unit tests use in-process PGlite (`@nexi/db/testing`).
- Local preview: `pnpm db:dev` (keep running), `pnpm seed:demo` (WIPES local DB, loads demo data), `pnpm --filter @nexi/web dev` → http://localhost:3000/setup. Web env in apps/web/.env.local (git-ignored).
- Tests: `pnpm vitest run` (unit), `cd apps/web && pnpm test:e2e` (needs db:dev running). E2E runs on a production build (`.next-e2e`) against database `nexi_e2e` and a fake ElevenLabs on port 3199; it can run while the dev preview is up. Screenshots: `SCREENS=1 pnpm test:e2e e2e/screens.spec.ts` → `.superpowers/screens/`.
- Next.js 16: middleware is `src/proxy.ts`; read `apps/web/node_modules/next/dist/docs/` before using Next APIs.
- UI spacing: 8px grid for sections/cards/gutters (16, 24, 32), 4px grid inside components (4, 8, 12). No .5 or odd Tailwind steps. 32px between major sections, 16px between items and under section titles.
- UNIT TEST GOTCHA (2026-12-05): with many Claude processes open, PGlite tests fail at random with "WebAssembly.Memory(): could not allocate memory" / "PGlite failed to initialize". Not a code bug: rerun the file alone (pnpm vitest run <file>), or close other sessions.
- E2E GOTCHA (2026-12-05): next.config cacheComponents keeps hidden copies of earlier renders in the DOM, so a getByTestId can match 2 elements under load. Specs use .filter({ visible: true }) on Home/client testids; getByRole already skips hidden ones.
- Agent switches (2026-12-05): setting `agentSwitches` (packages/shared/src/agent-switches.ts; absent = on, {until} turns itself back on, until null = until turned on, "all" = pause all). Zen off: message saved and marked handled with audit whatsapp.not_read, never analyzed later. Dona off: analyzed, no draft/card. Alice off: queued coding waits (coding-dispatch). Brief off: daily brief not marked sent, goes out when back on that day. Nexi chat is never switched off. UI: components/team-controls.tsx, API /api/agents/switch. Quiet hours: setting `quietHours` {on, from, to} whole hours in owner tz (shared/quiet-hours.ts); notifier drops ordinary pushes and all WhatsApp alerts inside them, urgent pushes still go. Usage meter (lib/usage-data.ts): agent_runs per login in the last 5 h, accounts_state resting time, voice chars vs cap.
- Home is a no-scroll dashboard (2026-12-05, owner wanted no page scrolling): main is viewport height; three panels scroll inside: Inbox (components/inbox.tsx, one decision at a time, tabs All/Replies/Coding/Money/Other, counter, Next chips, keys ← → A E R via data-action on card buttons), Nexi chat (components/nexi-chat.tsx, replies parsed by lib/nexi-reply.ts, "decision" list as a blush card, quick chips, Enter sends), side column (team, brief, numbers). xl shows all three; lg keeps Inbox and switches Nexi/Brief; phones switch Decide/Nexi/Brief. Inbox order (lib/inbox.ts): failed sends, messages Nexi gave up on, coding needing a look, then approvals oldest first.
- UI motion (globals.css): one page entrance via app/(app)/template.tsx, .nexi-lift on clickable cards, .nexi-pop for new items, .nexi-skeleton shimmer, all off under prefers-reduced-motion. Custom <Select> (components/select.tsx) instead of native selects; themed scrollbars.
- Home page stays `instant = false` (blocking): with a streamed loading state, router.refresh() after an approval did not update the list. Other pages stream their loading.tsx skeletons.
- SECURITY RULE: every page under app/(app) must call `await requireOwner()` before loading data. Layout checks are not enough (Next renders page and layout in parallel; a pre-2FA session received Home data before this fix).
- Voices: ElevenLabs via server route /api/voice/speak (key only in env ELEVENLABS_API_KEY). Models eleven_v4_turbo (default) / eleven_v4 (premium), language "ur". Monthly character cap (default 7,000, owner's choice) checked before every call; audio cached in the OS temp dir (VOICE_CACHE_DIR on the VPS). Morning meeting script is generated with each brief (settings.latestMeeting).
- Web app never talks to pg-boss: it writes rows (approvals, chat messages, requests) and the orchestrator polls them.
- Dashboard UI language: English. Dark/light theme toggle.
- All code, comments, docs and commits in English.
- Login: password + 2FA, single user.
- OWNER RULE (2026-11-28): agent text never shows "*" or other markdown, anywhere. Every role prompt gets PLAIN_TEXT_RULE (agents/roles.ts), runAgent passes all text and structured strings through toPlainText (packages/shared/src/plain-text.ts), Home strips stored text on display.
- Structured agent output: the Claude CLI validates --json-schema with Ajv draft-07. Always build schemas with cliJsonSchema() (draft-7, no "$schema"); run-agent.test compiles the real schemas with Ajv. Mocked SDK tests cannot catch CLI-side errors.
- Times in the UI: server code uses `await ownerTimezone()` (lib/owner-timezone.ts), client components `useTimezone()` + `stamp()` (components/timezone.tsx). Never hardcode a timezone.
- API writes must come from the site itself: proxy.ts refuses non-GET /api requests whose Origin host differs from the request host (lib/same-origin.ts). New clients of the API (scripts, the bridge) must send a matching Origin or use their own route outside /api.
- OWNER RULE (2026-11-28): no Claude API, ever. Agents run only on the two Pro subscription logins. runAgent stops at the CLI init message when apiKeySource is not "none" (ANTHROPIC_API_KEY, apiKeyHelper, a Console /login key), before any request is billed. Never add an Anthropic API key to any env file.
- Push alerts: only browser push services (FCM, Mozilla, Apple, WNS) are saved or called (isPushServiceEndpoint in packages/shared).
- Claude Code CLI is pinned in the Dockerfile (2.1.332) to match the Agent SDK in pnpm-lock.yaml; bump both together.
- Phase 2 coding runs on the PC through the bridge, on the PC's own Claude login, which is the GENERAL Pro account: a usage limit during coding pauses `general` (Nexi chat and client replies too). Projects are learned from chat (table `code_projects`; CRM keeps `projects`). Small tasks start at once; big ones need the "Start coding" approval card. Iqra pass → PR squash-merged automatically (owner's choice). VPS projects: merge only, deploy is the owner's.
- Coding tokens (GitHub/Vercel/Netlify) live in `integrations` (encrypted with NEXI_ENCRYPTION_KEY, only last4 shown). They go to the bridge per task and only the bridge uses them (git via GIT_CONFIG_* extraheader, never in a URL or on disk). Agents never see them: their git has an empty credential.helper and `git push`/deletes are blocked by blockedCommand (packages/shared/src/coding-guard.ts).
- Restarting the PC bridge: Stop-ScheduledTask does not stop the node process. Stop the task, end the node processes running apps/bridge/src/index.ts, then Start-ScheduledTask (runbook section 8).
- Agents get only allowlisted env vars (agentEnv in run-agent.ts). If the Claude CLI needs a new variable, add it there; never pass process.env whole.
- Settings jsonb gotcha: a digits-only string (a phone number) comes back as a number. Read settings with type-tolerant helpers (normalizeOwnerChat accepts numbers).
- Folder backups (bridge, pc_folder): never Compress-Archive (exits 0 and writes nothing when one file is locked). zipFolder uses Windows tar.exe, but tar's zip writer drops every file after a locked one, so locked files are found first, excluded and reported ("Not in the backup"), and the zip listing is counted against the files. node_modules/.next/caches are left out. A pc_folder whose folder has .git is run as pc_git (worktree, no zip).
- bridge.log (apps/bridge) now has one line per coding step and result ("task N alice: ...", "task N result failed: ..."), token shapes scrubbed (codingLogLine in coding-host.ts). Read it first when a coding task misbehaves.
- PC Claude login GOTCHA (2026-12-04): the Claude desktop app keeps its own login; it does NOT log in the standalone CLI the bridge runs. Alice/Iqra use the Agent SDK's bundled claude.exe (node_modules/.pnpm/@anthropic-ai+claude-agent-sdk-win32-x64@<ver>/.../claude.exe), which reads ~/.claude/.credentials.json. That file must hold `claudeAiOauth` (owner runs that claude.exe once, /login with the GENERAL Pro account, subscription not API key). Without it every coding task ends "Claude error: authentication_failed" right after the branch is made. Check: node -e "console.log(!!require(require('os').homedir()+'/.claude/.credentials.json').claudeAiOauth)".
- PORT 5433 GOTCHA (2026-12-05): an SSH tunnel (ssh -L 5433 to deploy@2.24.74.240, another project's VPS database) can hold 127.0.0.1:5433. Then E2E/seed would point at that database (they wipe data). Check `netstat -ano | grep :5433` first; if it is ssh.exe, run `DEV_DB_PORT=5434 pnpm db:dev` and pass `E2E_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5434/nexi_e2e`. Never stop that tunnel.
- Auto-replies: Settings "Client replies" (key `autoReplies`, default off = every reply is an approval card). The whatsapp-mcp connector's own allowFromClaude is ON because Claude Desktop uses it, so Nexi's switch is the one that matters.

## Key decisions
- 2026-12-05: REDESIGN (owner disliked the cream/rust look; picked "pro dark tool" like Linear, roomier, pill buttons; mint rejected, accent is monochrome white #EDEDED (ink in light)). Dark is the default theme (light still on the toggle). Inter font, radii 8/12/16/20, buttons are pills (globals.css rule on button.rounded-md), weights semibold max. Token names kept: rust = mint accent, rust-hover, rust-deep = danger/attention red, blush = selected surface. Home: left = greeting, stats line, kind pills, roomy list with Nexi's brief pinned; right = selected item + Nexi chat; sidebar holds Team switches + Usage on every page; phones: Decide / Nexi / Team tabs. (Old: 2026-11-27 Growth Nexus cream/rust design, replaced.) UPDATE same day: owner showed their own app "guardian" (soft, lightly raised, not clay). Now: soft shadows instead of borders (.nexi-raised), radius-band 28px, heavy tight wordmark and numbers, muted small section labels, raised active nav tile. THEMES: globals.css [data-theme] presets (ink default, lime, sky, tangerine, bubblegum, lavender, matcha, mitti, gold); each sets accent per mode + a hue that tints neutrals through color-mix, so every theme has light and dark. Mode = next-themes class (default dark); theme = data-theme from localStorage "nexi-theme" (boot script in app/layout.tsx head). Picker: Settings > Appearance (components/appearance.tsx).
- 2026-11-27: Agents are female personas (roster in packages/shared/src/agents.ts): Nexi (team lead, the only one the owner talks to), Zen (client chats), Dona (client replies, written in the OWNER's voice), Betsy (explainer), Alice (coding, phase 2); Iqra/Mahi/Laila/Noor are placeholders for later phases. Nexi/Betsy use feminine Roman Urdu grammar.
- 2026-11-27: Nexi's persona: charming secretary, sweet on the boss, lightly flirty with playful double meanings, never explicit; drops it for bad news/urgent work; owner-only, never in client messages. Settings has a tone switch (playful default / professional), passed to her as a "Tone:" line.
- 2026-11-27: E2E uses its own database nexi_e2e; dev data lives in the UTF-8 database `nexi` on 5433.
- 2026-11-27: Voices via ElevenLabs (owner's key in apps/web/.env.local). Owner's ElevenLabs plan is pay-as-you-go, 10,000 chars/month; Nexi's monthly cap set to 7,000 (owner's choice). Roman Urdu is spoken as written (owner listened: preferred it over Urdu script). Voices (owner, 2026-11-27): Nexi = "2_eve_american_deep", Dona = "Nexi (Keshavi)", Zen = "3_imogen_british_warm", Betsy = "1_katie_american" (pinned in settings.agentVoices). Automatic picks are pinned on first use so adding account voices never swaps them.
- 2026-11-27: Requirements gathered (36 questions). Summary:
  - Agents: Manager (only agent the owner chats with; hands out work and writes the brief), WhatsApp/Client, Reply Writer, Coding, YouTube, PC/Desktop, Guide/Explainer (explains things to the owner in simple words), Doer (does the work), Tester (checks finished work).
  - Agents may hand work to each other on their own, and start work on events/schedules as well as on command.
  - VPS = dashboard + always-on agents; PC = bridge agent for local work. When the PC is off (power cuts), VPS agents keep working.
  - Smart queue: one coding task at a time; pause when the Pro usage limit is hit and resume later.
  - WhatsApp: simple replies sent automatically, important ones need approval. 1-5 clients (websites/apps, videos, design).
  - Client CRM: profiles, projects/tasks, invoices/payments, files/deliverables, deadlines calendar.
  - Coding: branch + PR per task. Agent deploys on its own.
  - YouTube (2-3 channels): analytics, ideas + scripts, comment replies, upload + SEO. Full AI video pipeline later.
  - Dashboard: approval cards on top + "what's the update" chat below. Voice commands. PWA push + WhatsApp alerts to the owner.
  - ALWAYS need approval: payment/invoice actions, sending files/deliverables to clients, any delete.
  - MVP in 1-2 weeks: dashboard + WhatsApp agent + morning brief + approvals.
  - Code lives in the private GitHub repo `getgrowthnexus/nexi` (created 2026-11-28, remote `origin`). The VPS clones it with a read-only deploy key (runbook section 3).
- 2026-11-27: Policy checked (code.claude.com legal-and-compliance). Personal single-user use of the **unmodified** Claude Code binary with own subscription is allowed. Never modify the binary, never collect/store/proxy Claude.ai credentials, sign-in only via Anthropic's own flow. If Nexi becomes a product: customers bring their own API keys, and no "Claude"/"Anthropic" in the product name.
- 2026-11-27: Draft architecture in `docs/design-spec.md` (pnpm/Turborepo monorepo: web + orchestrator + bridge; Postgres + pg-boss; Better Auth 2FA; Docker Compose + Caddy on VPS; PC bridge dials out to VPS over WebSocket).
- Open question: the WhatsApp connector runs on the PC, so WhatsApp may stop during power cuts.
- 2026-11-27: Owner mentioned their client portal getgrowthnexus.com (clients, orders, invoices) as a possible integration, then set it aside. Not in Phase 1; revisit only if the owner brings it up.
- 2026-11-27: WhatsApp MCP lives at `C:\Users\infog\whatsapp-mcp` (stdio, started by Claude Desktop). Nexi bridge sends via draft_reply + approve_draft; auto-send needs `approvals.allowFromClaude: true` in that project's config.json. Bridge never calls mark_as_read.
- Open risk: Pro plan limits are tight for 9 agents.
- 2026-11-28: Deployed on the owner's Hostinger VPS 2.24.74.240 (Ubuntu 24.04, SSH key `~/.ssh/juc_vps`, root) at https://nexi.getgrowthnexus.com (A record in Hostinger DNS). The VPS also runs the JUC site (/srv/juc, its Caddy `juc-caddy-1` owns 80/443) and Overthought Studio (/opt/overthought-studio, studio.getgrowthnexus.com). Nexi lives in /opt/nexi, has no ports of its own, and attaches to the JUC Caddy with deploy/caddy-attach.sh (cron /etc/cron.d/nexi-caddy every 5 min). Nexi's own Caddy is `--profile own-proxy`, for an empty VPS only.
- 2026-11-28 GOTCHA: never restart juc-caddy-1. JUC deploys (`git checkout -f` in /srv/juc/app) replace its Caddyfile with a new file, but the running container keeps the old single-file mount. On 2026-11-28 the running copy had the Studio block and the host copy did not, so a restart would have dropped Studio. caddy-attach.sh loads "running copy + Nexi block" through `caddy reload` instead.
- 2026-11-28: VPS secrets live only in /opt/nexi/.env.production (mode 600, symlinked as .env so plain `docker compose` reads it). VAPID_SUBJECT is the site URL (no email shared). The VPS clones over SSH alias `github-nexi` with read-only deploy key "nexi-vps (read-only)".

- 2026-11-28: Owner rule: no Claude API (subscription logins only). ElevenLabs stays as the one paid API, for voices (owner confirmed).

## Current status
NOTE 2026-12-05 02:54 PKT: the owner switched Zen, Dona, Alice and the daily brief OFF ("until turned on") from Home. Client messages are saved but not read until Zen is back on. Do not turn them back on without the owner.
Phase 1 complete (2026-11-27). Phase 2 (coding) built and deployed 2026-11-28; 279 unit + 50 E2E tests green (2026-12-04). Decisions and deferred minors: docs/phase-1-decisions.md. Code in the private repo https://github.com/getgrowthnexus/nexi.
Live since 2026-11-28 at https://nexi.getgrowthnexus.com: web, orchestrator, postgres healthy, HTTPS, both Claude accounts signed in (Pro), owner account with 2FA created. PC bridge runs as the "Nexi Bridge" scheduled task (headless, apps/bridge/bridge.log) and is online. Auto-replies OFF (owner's choice): every client reply is an approval card. A real structured agent call was checked on the VPS after the schema fix. Owner's number 923271129295 added to the whatsapp-mcp allowlist for urgent alerts (backup config.json.bak-nexi); the owner chat setting holds it as a wa.me link, which Nexi now normalizes. Nightly DB backup at 03:15 to /opt/nexi-backups (14 days, /etc/cron.d/nexi-backup).
Owner's second live test worked (approval card + WhatsApp alert, 2026-11-28). Messages Nexi gives up on now show on Home under "Needs your reply" (messages.needs_owner_since, cleared by "I answered it"); the old failed test message was backfilled there.

## Next steps
0. List done and DEPLOYED 2026-12-05 (migration 0008 applied live): Code page Retry + "Files changed" + branch (/api/coding/[id]/retry, same task back to queued), Activity page (/activity, lib/activity-text.ts turns audit rows into sentences; agent.ok and whatsapp.superseded hidden), Ctrl+K command box (components/command-palette.tsx; pages, clients, agent switches, theme, else "Ask Nexi"), approval snooze ("Later" 1h/3h/tomorrow, key L, Snoozed tab; approvals.snoozed_until, migration 0008). Owner: link a GitHub account to the nexi project in Code > Projects, else Alice cannot push Nexi tasks.
1. Owner: turn on phone alerts in Settings (add to Home Screen first) and pick voices.
2. Later, when the owner trusts the replies: Settings > Client replies > "Send simple ones".
3. Owner's call (told 2026-11-28): Studio's block is missing from the JUC host Caddyfile, so a JUC Caddy restart would drop studio.getgrowthnexus.com.
4. Owner: add a GitHub token in Settings > Connected accounts, then give Nexi a small task on a test repo in Home chat (Phase 2 real check).
5. Phase 2 deferred minors (docs/phase-2-decisions.md): Vercel deploy name field, cancel during deploy wait, retry button on Code page, PATCH project accounts + 409 on duplicate name, validate repo name, Iqra without Write/Edit.
6. Phase 3: YouTube agent (Mahi).

## Session log
- 2026-12-05: Built the rest of the list: Code Retry/diff link, Activity page, Ctrl+K, approval snooze; greeting now counts coding items; 68 E2E green.
- 2026-12-05: Soft redesign from the owner's guardian screenshots: theme system (9 presets x light/dark), Settings > Appearance, raised surfaces, bold display type; 62 E2E green.  Deployed, live check OK.
- 2026-12-05: Owner did not like the UI (reference courtoflove.art). Showed 4 style mockups; owner chose pro dark (Linear-like) with more breathing room, pill buttons, mint accent. Rebuilt tokens, sidebar (team + usage), Home (list + detail + chat), cards; 61 E2E green.
- 2026-12-05: Built and deployed Controls: per-agent on/off + pause all with auto resume (Home team panel), quiet hours (Settings), usage meter (Home); 317 unit + 61 E2E green; live check OK.
- 2026-12-05: Task 5 (Alice: per-client monitor only, snooze, reject all) finished but could not push (no GitHub account on the nexi project); reviewed, added E2E, merged by hand with the Home redesign (all unit + 56 E2E green), deployed to the VPS (migration 0007). The 54 approvals that vanished were rejected one by one by the owner at 01:35 (audit log).
- 2026-12-05: Owner asked for expert features (agent on/off, master switch, compact approvals, better Nexi box; 16-item list, owner chose Home redesign first). Built the no-scroll Home (inbox, new chat, brief layout), fixed the phone tab bar (5 links in 4 columns); 38 web unit + 54 E2E green on branch home-redesign. Found port 5433 held by an SSH tunnel to the VPS (E2E now run on 5434). Task 5 (Alice, per-client switch) running.
- 2026-12-05: After the owner logged in the bundled claude.exe, test task 4 on nexi-tests passed end to end (Alice, Iqra, PR #1 merged, README checked on GitHub).
- 2026-12-04: Owner made test repos nexi-test and nexi-tests; task 3 (README line on nexi-tests) cloned and branched at 12:37Z, then stopped with no commit and no visible reason. Added coding lines to bridge.log, restarted the bridge. Code page: task 3 failed "Claude error: authentication_failed" because the PC's standalone CLI was never logged in (only the desktop app is); owner to /login the bundled claude.exe.
- 2026-12-04: Reproduced and fixed "Backup failed: no zip was written" (Compress-Archive silent on locked files; tar zip broken after a locked file); git folders saved as pc_folder now use a worktree; 279 unit tests green; pushed, bridge restarted.
- 2026-12-04: Wrote docs/handoff-2026-12-04.md for the next session; found tasks 1-2 failed at the pc_folder zip backup (no GitHub token added yet).
- 2026-11-28: Built Phase 2 (Alice + Iqra coding on the PC, projects learned from chat, Code page, connected accounts) in 10 TDD tasks; final review (2 Critical, 6 Important) fixed with tests; 275 unit + 50 E2E green; merged to main and deployed.
- 2026-11-28: Fixed all remaining deferred minors (M2, M3, M5, M6, M7, M10) with tests; heal cron on the VPS; deployed.
- 2026-11-28: Owner rule "no Claude API": agents refuse to run on any API key (checked on the VPS: no key in env or Claude dirs). Fixed M9 (push endpoints limited to browser push services), deployed.
- 2026-11-28: Fixed M4 (Origin check on API writes) and M8 (agent env allowlist), deployed, checked live (cross-site POST 403, real agent call works).
- 2026-11-28: Checked live: SSE streams fine through Caddy 2.11 with gzip encode (throwaway test container); bridge task restarts at logon and every minute on failure. Fixed M1 (UI timezone follows Settings), deployed.
- 2026-11-28: Owner confirmed the live test. Added "Needs your reply" on Home for messages Nexi gave up on (migration 0005 with backfill, API /api/messages/[id]/answered), deployed. Git push from this PC hangs on the Windows credential prompt: push with `-c credential.helper="!gh auth git-credential"`.
- 2026-11-28: Owner's first live test got no card: every structured agent call failed on the real CLI (zod 2020-12 $schema) and the owner alert failed (wa.me link, +92 number not allowlisted). Fixed with tests, added the auto-reply switch (default off) and the no-markdown rule, allowlisted the owner's number, redeployed.
- 2026-11-28: Both Claude logins and owner /setup done; PC bridge installed (fixed install-service.ps1: cmd /c quoting made the task exit 0x1; now headless via conhost) and online; nightly backup cron.
- 2026-11-28: Deployed to the VPS beside JUC and Studio (shared Caddy via caddy-attach.sh). Fixed the Docker build (embedded-postgres linux script) and an orchestrator start crash (web-push default import) with a plain-Node module-load test.
- 2026-11-28: Created private repo getgrowthnexus/nexi (gh CLI login as getgrowthnexus), pushed main, runbook now clones with a read-only deploy key.
- 2026-11-27: Merged phase-1-mvp into main (fast-forward), 152 unit tests green on main, branch deleted.
- 2026-11-27: Final review (2 Critical, 12 Important) all fixed with tests: agent errors never sent, resumable pipeline, failed-approval retry, send dedup keys, heartbeats, setup code, brief throttle, chat claims, audio overlap.
- 2026-11-27: Task 12 (web push + WhatsApp alerts, installable app) and Task 13 (Docker, compose, Caddy, runbook) done; final review started.
- 2026-11-27: Real ElevenLabs check: key works, Keshavi added as Nexi's voice, cap 7,000, Roman Urdu speech.
- 2026-11-27: ElevenLabs voices (per-agent voices, listen buttons, morning meeting, cap + cache), fixed pre-2FA data leak (requireOwner on every page), E2E on production build, local DB moved to UTF-8.
- 2026-11-27: Requirements, brain, policy check, design spec and Phase 1 plan; built Phase 1 tasks 1-11 (TDD) on embedded Postgres 17; Growth Nexus redesign, female agent team, motion/spacing pass.
