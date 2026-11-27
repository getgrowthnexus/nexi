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

## Conventions
- Local dev DB: `pnpm db:dev` (embedded Postgres 17 on 127.0.0.1:5433, data in pgdata-dev/). Migrate: `cd packages/db && DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/postgres npx drizzle-kit migrate`. Unit tests use in-process PGlite (`@nexi/db/testing`).
- Local preview: `pnpm db:dev` (keep running), `pnpm seed:demo` (WIPES local DB, loads demo data), `pnpm --filter @nexi/web dev` → http://localhost:3000/setup. Web env in apps/web/.env.local (git-ignored).
- Tests: `pnpm vitest run` (unit), `cd apps/web && pnpm test:e2e` (needs db:dev running).
- Next.js 16: middleware is `src/proxy.ts`; read `apps/web/node_modules/next/dist/docs/` before using Next APIs.
- Web app never talks to pg-boss: it writes rows (approvals, chat messages, requests) and the orchestrator polls them.
- Dashboard UI language: English. Dark/light theme toggle.
- All code, comments, docs and commits in English.
- Login: password + 2FA, single user.

## Key decisions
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
  - Code lives in a new private GitHub repo (account TBD).
- 2026-11-27: Policy checked (code.claude.com legal-and-compliance). Personal single-user use of the **unmodified** Claude Code binary with own subscription is allowed. Never modify the binary, never collect/store/proxy Claude.ai credentials, sign-in only via Anthropic's own flow. If Nexi becomes a product: customers bring their own API keys, and no "Claude"/"Anthropic" in the product name.
- 2026-11-27: Draft architecture in `docs/design-spec.md` (pnpm/Turborepo monorepo: web + orchestrator + bridge; Postgres + pg-boss; Better Auth 2FA; Docker Compose + Caddy on VPS; PC bridge dials out to VPS over WebSocket).
- Open question: the WhatsApp connector runs on the PC, so WhatsApp may stop during power cuts.
- 2026-11-27: Owner mentioned their client portal getgrowthnexus.com (clients, orders, invoices) as a possible integration, then set it aside. Not in Phase 1; revisit only if the owner brings it up.
- 2026-11-27: WhatsApp MCP lives at `C:\Users\infog\whatsapp-mcp` (stdio, started by Claude Desktop). Nexi bridge sends via draft_reply + approve_draft; auto-send needs `approvals.allowFromClaude: true` in that project's config.json. Bridge never calls mark_as_read.
- Open risk: Pro plan limits are tight for 9 agents.

## Current status
Phase 1 in progress on branch `phase-1-mvp` (plan: docs/superpowers/plans/2026-11-27-phase-1-mvp.md, ledger: .superpowers/sdd/2026-11-27-phase-1-mvp/progress.md, git-ignored). Tasks 1-11 done: monorepo, DB schema, approval policy, auth + mandatory TOTP, pg-boss queue with usage-limit pause, agent runner + 4 roles, PC bridge + WhatsApp MCP adapter, WhatsApp reply pipeline, approval cards, Home (brief, Manager chat, live status) + orchestrator main/scheduler, Clients/Calendar/Settings + theme toggle. 84 unit + 12 E2E tests green. Local preview running with demo data.

## Next steps
1. Owner reviews the local preview (http://localhost:3000, demo data).
2. Tasks 12-13: push + WhatsApp alerts, production deploy files + runbook.
3. Final whole-branch review, then owner steps: VPS deploy, Claude login on VPS, bridge install on PC.

## Session log
- 2026-11-27: Built Phase 1 tasks 1-11 (TDD), switched local DB to embedded Postgres 17, started local preview with demo data for owner review.
- 2026-11-27: Gathered requirements, picked folder `Nexi`, created this brain, checked Claude policy, drafted design spec (approved), wrote Phase 1 plan.
