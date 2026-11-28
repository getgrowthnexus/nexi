# Phase 1: decisions made during the build

Recorded 2026-11-27 from the build ledger. Each line: what was decided, why, and what it costs if wrong.

## Rulings
- Setup: Ruling: Fresh repo, work on branch phase-1-mvp in place (no worktree) — nothing to isolate from yet — cost if wrong: none.
- Setup: Ruling: Docker is not installed on the dev PC, so tests use PGlite (embedded Postgres) through Drizzle's pglite driver, and pg-boss tests use @electric-sql/pglite-socket; production stays on Postgres 17 in Docker on the VPS — avoids a system install — cost if wrong: a Postgres-only behaviour differs between PGlite and real Postgres; caught at Task 13 deploy check.
- Setup: Ruling: pnpm installed globally with npm (corepack blocked by Program Files permissions).
- Task 1: Ruling: create-next-app 16.4.6 generated a nested pnpm-workspace.yaml; removed it and moved allowBuilds (sharp, unrs-resolver, esbuild) to root — cost if wrong: none.
- Task 2: Ruling: migration verified on PGlite via createTestDb() (packages/db/testing) instead of drizzle-kit migrate on Docker Postgres — no Docker locally — cost if wrong: real-Postgres migrate first runs at Task 13.
- Task 4: Ruling: Next.js 16 renamed middleware to proxy — used src/proxy.ts (optimistic cookie check) + real check in app/(app)/layout.tsx — cost if wrong: none.
- Task 4: Ruling: "2FA verified this session" = user.twoFactorEnabled on a live session, because Better Auth issues the session only after TOTP verify once 2FA is on; /2fa is the sign-in TOTP step — cost if wrong: a session created before 2FA was enabled stays valid; it is the same owner who just enabled it.
- Task 4: Ruling: E2E runs against the local PGlite socket server (`pnpm db:dev`, port 5433) instead of Docker Postgres; setup page also shows the TOTP key as text (needed for the test and for manual entry) — cost if wrong: none.
- Task 4: Ruling: Better Auth tables added to packages/db/src/schema/auth.ts (migration 0001); password minimum 12 chars.
- Task 5: Ruling: one pg-boss queue per Claude account (nexi-general concurrency 3, nexi-coding concurrency 1) with job type in the payload, instead of one queue per job type — priorities only compare inside one queue, and coding must be serial — cost if wrong: a slow general job can delay others; concurrency is a constant to tune.
- Task 5: Ruling: pg-boss "standard" queues ignore singletonKey, so enqueue de-dups through a new job_keys table (migration 0002) — cost if wrong: job_keys grows forever (tiny rows; prune later).
- Task 5: Ruling: createQueue also takes { db } (for job_keys); pendingFor(type) added for status/tests.
- Task 6: Ruling: model is left to the Claude Code default for the account (Pro plan) instead of pinning one — the owner's plan decides what is available — cost if wrong: none; add `model` per role later.
- Task 6: Ruling: runner options tools: [], settingSources: [], maxTurns: 3 — Phase 1 roles only read and write text, and must not load the PC's own Claude settings — cost if wrong: none.
- Task 6: Ruling: added a test + handling for assistant auth errors (authentication_failed etc.): the live smoke run showed "Not logged in" returned as a successful reply — cost if wrong: none.
- Task 6: Ruling: smoke-agent.ts supports NEXI_SMOKE_DEFAULT_LOGIN=1 to use the machine's own login; resetsAt accepted as seconds or ms (SDK types do not state the unit).
- Task 7: Ruling: WhatsApp MCP found in Claude Desktop config (stdio: node C:/Users/infog/whatsapp-mcp/dist/mcp/index.js); sending uses draft_reply + approve_draft so that server's own allowlist, kill switch and approvals.allowFromClaude still apply — auto-send needs allowFromClaude=true in the owner's whatsapp-mcp config.json — cost if wrong: auto replies fail and must become approval cards (Task 8 handles failed sends).
- Task 7: Ruling: the bridge never calls mark_as_read (it would send read receipts to clients); repeats are de-duplicated by WhatsApp message id on the VPS — cost if wrong: get_unread returns the same messages every 20s until the owner reads them; harmless.
- Task 7: Ruling: BridgeOfflineError lives in apps/orchestrator/src/bridge-errors.ts; queue re-enqueues such jobs at +60s. Bridge server rejects tokens shorter than 16 chars and closes with 4401 on bad/missing hello; hello timeout 10s; request timeout 60s.
- Task 7: Ruling: use forward slashes in WA_MCP_* paths in tests (shell heredocs strip backslashes).
- Task 8: Ruling: deps injected (db, queue.enqueue, bridge.request, runAgent, onApprovalCreated) so Task 12 can hook notifications; job data = { messageId, chatId }; singletonKey = "wa:<waMessageId>"; outgoing rows use waMessageId "out:<incoming id>" — cost if wrong: none.
- Task 8: Ruling: a refused auto-send (connector returns ok:false) becomes an approval card; BridgeOfflineError propagates so the queue waits for the PC; a message with handledAt set is never answered twice; a client with no active project gets a "General" project for new tasks — cost if wrong: none.
- Task 9: Ruling: the web app does not talk to pg-boss. POST /api/approvals/:id only records the decision (decideApproval in @nexi/db, atomic UPDATE … WHERE status='pending'; 409 on repeat); the orchestrator's executor polls findReady() and runs each approved item once (claim via executedAt, released on failure) — keeps the web app free of queue internals — cost if wrong: up to one poll interval of delay before a send.
- Task 9: Ruling: replaced the PGlite socket dev DB with embedded-postgres 17.9 (`pnpm db:dev`, real Postgres on 5433, data in pgdata-dev/) after E2E hit "unnamed prepared statement does not exist" from PGlite interleaving connections; supersedes the Setup ruling for dev/E2E (unit tests still use in-process PGlite) — cost if wrong: none; ~30 MB binary download.
- Task 9: Ruling: proxy returns 401 JSON for signed-out /api/* calls instead of a 307 to /login (found by the E2E test); forged session cookies are rejected by the route's getSession() (checked by hand with curl).
- Task 9: Ruling: plain Tailwind components instead of shadcn/ui for now — fewer moving parts in the MVP — cost if wrong: restyle later.
- Task 9: Ruling: vitest projects now inherit testTimeout 30s / hookTimeout 120s from the root config (extends: true); before this, slow PGlite boots made 3 tests time out under full-suite load.
- Task 10: Ruling: Manager chat uses a chat_messages table (migration 0003): the web app inserts owner rows; the orchestrator scheduler queues manager_chat per unanswered row (singletonKey chat:<id>) and inserts the reply; /api/events (SSE, 2s DB poll) streams new rows, status and brief — same "web writes rows, orchestrator polls" rule as Task 9 — cost if wrong: replies show up to ~5s late.
- Task 10: Ruling: Home load calls POST /api/visit (not done during render) which writes settings.briefRequest {since: previous lastVisitAt, requestedAt} and updates lastVisitAt; the scheduler queues one brief per requestedAt plus a daily brief at 08:00 owner time (settings.lastDailyBrief) — cost if wrong: none.
- Task 10: Ruling: added apps/orchestrator/src/index.ts (main) and scheduler.ts (3s tick) — not named in the plan but required to run Tasks 7-10 together; live status = settings.status heartbeat, shown as "PC offline" when older than 60s.
- Task 10: Ruling: voice input uses the browser's Web Speech API with lang ur-PK (Chrome/Edge); no paid speech service in Phase 1 — cost if wrong: Roman Urdu speech may come out in Urdu script; the Manager reads both.
- Task 11: Ruling: "Mark sent" creates an `invoice` approval and "Mark paid" a `payment` approval (POST /api/invoices/:id); the executor applies the status after approval — matches the always-approval rule — cost if wrong: none.
- Task 11: Ruling: client page shows sections (chat, projects/tasks, invoices, files) instead of tabs; Settings saves timezone + owner WhatsApp chat id; push opt-in is added to Settings in Task 12 — cost if wrong: restyle later.
- Task 11: Ruling: dark mode via next-themes class on <html> + Tailwind `@custom-variant dark`; Calendar lists open tasks and unpaid invoices from today on, grouped by Karachi date.
- Preview: Ruling: owner setup now has a confirm-password field and reuses that password to start TOTP (no second prompt); found when the owner got stuck in the local preview after 3 failed 2FA-enable attempts — cost if wrong: none.
- Voices V1-V2: Ruling: default model eleven_v4_turbo ($0.04/1K chars), premium eleven_v4; language_code "ur"; monthly cap default 50,000 chars enforced before any call (402), released on failure; disk cache keyed sha256(model, voice, lang, text). Key only in env ELEVENLABS_API_KEY.
- Voices V3-V5: done. Meeting script generated with each brief (runMeeting after runBrief; a meeting failure never loses the brief). Ruling: meeting script carries Urdu-script `speech` for TTS and Roman Urdu `text` for display — pronunciation to be checked live with the owner's key.
- E2E infra: Ruling: run against `next build && next start` (dist .next-e2e) — dev hot-reload reset pages mid-test; one owner created in global-setup with saved storageState (Better Auth rate limits stay on); auth spec runs last as its own project; Playwright output and voice cache moved to the OS temp dir (the dev server watches apps/web).
- Task 12: Ruling: notify() never throws (push and WhatsApp failures are logged) so a notification problem can't fail an approval or brief job. New approvals = urgent (push + owner WhatsApp); brief ready = push only. Owner WhatsApp alert goes through the same bridge/MCP, so the owner's chat must be allowed in the WhatsApp connector (and the connector may refuse chats that never messaged in) — refused sends are logged, not retried.
- Task 12: Ruling: E2E stubs Notification.permission = "default" because headless Chrome always reports "denied"; a separate test covers the blocked state.
- Task 13: Ruling: Docker is not installed on the dev PC, so images were not built here. Verified instead: compose file parses (5 services, only Caddy publishes ports), and `next build` succeeds with no .env.local, no DATABASE_URL and no secrets (as inside the image). First real `docker compose up --build` and the VPS end-to-end checks (plan Task 13 steps 2-3) are owner steps in docs/runbook.md — cost if wrong: a Dockerfile fix on the VPS.
- Task 13: Ruling: .dockerignore excludes every .env file (apps/web/.env.local holds the ElevenLabs key); images run as user "node"; pnpm installed globally with npm; Claude Code CLI installed in the orchestrator image only for the owner's /login.
- Final: Ruling: final reviewer runs on Opus, not Fable — Fable 5.2 needs extra paid usage credits on the owner's account (paid decision not to take without asking) — cost if wrong: a slightly less capable reviewer.
- Final: Ruling: "Declined to judge" items — Caddy encode on SSE (check on VPS; fix by excluding text/event-stream if events lag), Task Scheduler restart behaviour, usage-limit signal shape, pg-boss long-delay retention, Better Auth rate-limit IP header, allowlisted WhatsApp groups (owner decision) — all left for the VPS check-out; cost if wrong: SSE lag or a bridge that stays down until next login.

## Final review: fixed
- C1 agent API errors became replies — run-agent tests "an API error dressed as a success result…", "an assistant %s error throws…", "an empty text reply throws" RED→GREEN, suite 152/152
- C2 PC-offline retries re-ran agents — whatsapp test "C2: PC offline retries only re-send…" RED→GREEN, suite 152/152
- I1 failed approvals lost — execute-approval tests "I1: a refused send marks the approval failed…", "I1: the owner can retry…"; pipeline "I1: after 3 failed attempts…"; e2e "I1: a failed approval stays on Home…" RED→GREEN, suite 152/152, e2e 32/32
- I2 double sends on timeout — execute-approval "I2: each send carries the approval's key…", sent-log tests (4) RED→GREEN
- I3 no heartbeat — bridge-server "I3: a bridge that stops answering pings is dropped…", link "I3: when the VPS goes silent…" RED→GREEN
- I4 owner account claimable — e2e "I4: without the server's setup code nobody can create the owner account" (written before the code) RED→GREEN
- I5 env template untracked — .gitignore exception; checked with git ls-files (config, no test)
- I6 base64 password broke DB URL — runbook/template use hex (docs, no test)
- I7 brief per Home visit — brief-refresh tests (4), scheduler "brief source (I7)" (2) RED→GREEN
- I8 owner chat treated as client — whatsapp "I8: messages from the owner's own alert chat are ignored" RED→GREEN
- I9 old messages and bursts auto-replied — whatsapp "I9: a message older than a day…", "I9: a burst from one client…" RED→GREEN
- I10 client could steer auto-send — needsOwnerReview tests (14), whatsapp "I10: …needs approval", "I10: client text reaches the agents fenced as data" RED→GREEN
- I11 duplicate chat answers — brief "two jobs running at once answer each owner message only once" RED→GREEN
- I12 audio overlap — audio-player tests (2) RED→GREEN

## Deferred minor issues (not fixed yet)
- ~~M1 web UI hardcodes Asia/Karachi~~ fixed 2026-11-28 (ownerTimezone + TimezoneProvider; e2e/timezone.spec.ts RED→GREEN).
- ~~M2 voice cap 0 falls back to 7,000~~ fixed 2026-11-28 (capFrom in voice/budget.ts; voice.test "M2" RED→GREEN).
- ~~M3 voice budget races~~ fixed 2026-11-28: releaseChars takes the same advisory lock, identical misses share one call (onceFor), a pinned voice skips listVoices (voice.test "M3" RED→GREEN).
- ~~M4 no Origin check on POST routes~~ fixed 2026-11-28 (lib/same-origin.ts in proxy.ts; same-origin.test + e2e "M4: a POST from another site" RED→GREEN).
- ~~M5 crash windows~~ fixed 2026-11-28: a claim older than 10 minutes is taken again with the same send key (execute-approval STALE_CLAIM_MS); the approval card and "message handled" are one transaction (tests "M5" RED→GREEN).
- ~~M6 invalid bridge request waits for the timeout~~ fixed 2026-11-28: bridge-server checks VpsToBridge before sending and answers ok:false at once (bridge-server.test "M6" RED→GREEN).
- ~~M7 bridge JSON.parse outside try~~ fixed 2026-11-28 (link.ts; link.test "M7" RED→GREEN).
- ~~M8 agent subprocess inherits all env secrets~~ fixed 2026-11-28 (agentEnv allowlist in run-agent.ts; run-agent.test "M8" RED→GREEN).
- ~~M9 push endpoint accepts any URL (owner-only SSRF).~~ Fixed 2026-11-28: only FCM, Mozilla, Apple and WNS endpoints are saved (packages/shared push-endpoint.ts), and the sender skips and removes any other row.
- ~~M10~~ fixed 2026-11-28: deploy/heal.sh (cron every 2 min) restarts an unhealthy Nexi container; Claude Code CLI pinned to 2.1.332 in the Dockerfile; voice cache trimmed to 200 MB oldest-first; a failed approve discards its WhatsApp draft (whatsapp.test "M10", voice.test "M10" RED→GREEN).
