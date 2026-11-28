# Nexi — Design Spec (v0.1, draft for approval)

Date: 2026-11-27
Status: Draft, waiting for owner approval

## 1. Goal

One dashboard where many Claude agents report. The owner opens it at any time and sees:
- what happened since the last visit (morning brief),
- what is waiting for a decision (approval cards),
- a chat with the Manager agent ("what's the update?").

## 2. Policy constraints (checked 2026-11-27)

Source: Claude Code legal and compliance page (code.claude.com/docs/en/legal-and-compliance).

Allowed for us:
- One person signing in to the **unmodified** Claude Code binary with their own subscription.
- Personal, individual use.

Rules we must follow:
- Never modify the Claude Code binary or its auth.
- Sign-in happens only through Anthropic's own flow (`claude` login on the VPS / PC). Nexi never collects, stores or proxies Claude.ai credentials or tokens.
- Nexi is single-user. If it ever becomes a product, every customer must use their own API key, and the product must not use "Claude" or "Anthropic" in its name.

Still to verify: whether a separate monthly "Agent SDK credit" exists for Pro plans and how big it is. Until then, assume agents share the normal Pro limits.

## 3. Architecture

```
            Phone / Laptop browser (PWA)
                       |
                    HTTPS
                       |
  +---------------- Hostinger KVM4 VPS ----------------+
  |  Caddy (HTTPS, auto certificates)                  |
  |    |                                               |
  |  apps/web  (Next.js dashboard + API)               |
  |    |                                               |
  |  Postgres  (data + job queue via pg-boss)          |
  |    |                                               |
  |  apps/orchestrator (Manager + agent runner)        |
  |    - runs Claude Agent SDK / claude CLI            |
  |    - account A (general), account B (coding)       |
  |    - smart queue, usage-limit pause/resume         |
  +-----------------------|----------------------------+
                          | outbound secure WebSocket
                          | (PC dials VPS, no open ports at home)
  +---------------- Owner's Windows PC ----------------+
  |  apps/bridge                                       |
  |    - local folder coding                           |
  |    - desktop control                               |
  |    - WhatsApp connector (if it must stay on PC)    |
  +----------------------------------------------------+
```

When the PC is off (power cut), the VPS keeps running. Jobs that need the PC wait in the queue and run when the bridge reconnects.

## 4. Tech stack

| Part | Choice | Why |
|---|---|---|
| Monorepo | pnpm + Turborepo | web, orchestrator, bridge share types |
| Dashboard | Next.js (latest, App Router), TypeScript, Tailwind CSS, shadcn/ui | modern, fast, easy theming |
| Auth | Better Auth, password + TOTP 2FA | self-hosted, free |
| Database | PostgreSQL + Drizzle ORM | one database for everything |
| Job queue | pg-boss (runs on Postgres) | no Redis needed, cheaper |
| Live updates | Server-Sent Events | simple, works on phones |
| Agents | Claude Agent SDK (TypeScript) on top of the logged-in `claude` CLI | official, unmodified binary |
| PC bridge | Node.js Windows service, outbound WebSocket | no router/port setup at home |
| Push alerts | Web Push (VAPID) + WhatsApp to owner's own number | free |
| Voice | Browser speech input first; better Urdu speech model later | free to start |
| Hosting | Docker Compose + Caddy on the KVM4 | fits the $20-50 budget |

## 5. Agents

All agents are roles run by the orchestrator. Each has its own instructions, tools and permissions.

| Agent | Job |
|---|---|
| Manager | Only agent the owner talks to. Splits work, assigns agents, writes the brief. |
| WhatsApp/Client | Reads client chats, logs requests into the CRM, decides what needs a reply. |
| Reply Writer | Writes client replies in the right tone. |
| Coding | Works on GitHub repos and PC folders. Branch + PR per task, then deploys. |
| YouTube | Analytics, ideas, scripts, comment replies, upload + SEO. |
| PC/Desktop | Controls apps on the PC through the bridge. |
| Doer | General tasks that do not fit another agent. |
| Tester | Checks finished work (tests, screenshots, reads the output) before it is reported done. |
| Guide/Explainer | Explains anything to the owner in simple words. |

Agents can hand work to each other without asking. Every handoff is logged.

## 6. Approval rules

| Action | Rule |
|---|---|
| Simple client reply (greeting, status update) | Auto-send |
| Important client reply (price, deadline, scope) | Approval card |
| Sending files/deliverables to a client | **Always approval** |
| Payment or invoice action | **Always approval** |
| Any delete (files, repos, data, messages) | **Always approval** |
| Code changes | Branch + PR; auto-merged once Iqra passes (owner, 2026-11-28; was "auto-merge not allowed") |
| Deploy | Agent deploys on its own (owner's choice) |
| YouTube upload | Agent does it on its own (owner's choice) |

Approval cards show: what, why, which client/repo, a preview, and Approve / Edit / Reject buttons. The audit log records every action by every agent.

## 7. Smart queue (Pro plan limits)

- One coding task at a time on account B.
- Priority order: client replies > approvals follow-up > coding > YouTube > reports.
- When Claude returns a usage-limit error, the queue pauses that account and resumes after the reset time. The dashboard shows "paused until HH:MM".
- Cheap work (short summaries) is batched to save usage.

## 8. Dashboard screens

1. **Home**: approval cards on top, morning brief, "what's the update?" chat with Manager, mic button.
2. **Clients**: profile, chat summary, projects/tasks, invoices/payments, files/deliverables.
3. **Calendar**: all client deadlines.
4. **Agents**: status of each agent (working / waiting / paused), current task, log.
5. **Code**: connected GitHub accounts (3-4), repos, PC folders, PRs, deploys.
6. **YouTube**: channels (2-3), analytics, ideas, comment queue, uploads.
7. **Settings**: accounts, approval rules, notifications, theme (dark/light).

UI language: English. Single user.

## 9. Integrations

- **WhatsApp**: the existing WhatsApp Business App connector. Open question: it runs on the PC, so when the PC is off WhatsApp stops too. See section 11.
- **GitHub**: 3-4 accounts, each with a fine-grained token, stored encrypted in Postgres.
- **Vercel / Netlify**: tokens per account, stored encrypted.
- **YouTube**: YouTube Data API + YouTube Analytics API, one Google OAuth per channel.
- **Later**: RunPod + ElevenLabs for the video pipeline.

## 10. Phases

| Phase | Scope | Target |
|---|---|---|
| 1 (MVP) | Repo, VPS setup, login + 2FA, Home screen, Manager, WhatsApp/Client + Reply Writer, approvals, brief, push alerts, Clients + Calendar | 1-2 weeks |
| 2 | Coding agent, multi-GitHub, PC bridge for folders, Tester, deploys (built 2026-11-28, see docs/superpowers/specs/2026-11-28-phase-2-coding-design.md) | +1-2 weeks |
| 3 | YouTube agent (analytics, ideas, comments, upload) | +1 week |
| 4 | PC/Desktop control, voice in Urdu | +1 week |
| 5 | AI video pipeline (RunPod, ElevenLabs) | later |

## 11. Open questions

1. WhatsApp connector: can it run on the VPS, or only on the PC? If only on the PC, WhatsApp pauses during power cuts. Option: move to the official Meta Cloud API later.
2. Which GitHub account should own the private `nexi` repo?
3. Dashboard subdomain (for example `nexi.yourdomain.com`).
4. Agent SDK credit for Pro plans: verify size before relying on it.
