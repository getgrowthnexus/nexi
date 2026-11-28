# Phase 2: Coding (Alice + Iqra) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner asks Nexi in Home chat for a code change on one of their projects; the PC bridge runs Alice (code) and Iqra (checks), then pushes, merges, deploys where allowed and reports live on a new Code page.

**Architecture:** The VPS keeps the data and the decisions (projects, coding tasks, encrypted tokens, which task runs next). The PC bridge does all coding work: it prepares a workspace, runs Alice and Iqra through the Claude Agent SDK on the PC's own (general) Claude login, and itself does git push, GitHub PR/merge and Vercel/Netlify deploys with tokens the agents never see. New bridge messages `code.run` / `code.cancel` (VPS→PC) and `code.progress` / `code.result` (PC→VPS) are fire-and-forget, not the 60-second request/response used by `wa.send`.

**Tech Stack:** existing monorepo (Next.js 16 web, orchestrator, bridge, Drizzle/Postgres, pg-boss, vitest, Playwright). New in the bridge: `@anthropic-ai/claude-agent-sdk` (same version as the orchestrator, 0.3.332). GitHub REST, Vercel REST, Netlify REST via `fetch`; git and PowerShell `Compress-Archive` via `child_process.execFile`.

**Spec:** `docs/superpowers/specs/2026-11-28-phase-2-coding-design.md` (approved 2026-11-28). Read it with this plan.

## Global Constraints

- No Claude API, ever: every agent run on the PC stops at the init message when `apiKeySource` is not `"none"` (same rule as `apps/orchestrator/src/agents/run-agent.ts`).
- Tokens (GitHub, Vercel, Netlify) never appear in an agent prompt, agent env, log line, audit row, coding event, error text sent to the VPS, or file on disk. The browser only ever sees the last 4 characters.
- Tokens are stored with AES-256-GCM, key from env `NEXI_SECRET_KEY` (32 bytes, hex) on the VPS; missing key → token features refuse with a clear error, the rest of Nexi runs.
- Agents never delete: blocked commands are rm, del, erase, rd, rmdir, Remove-Item, ri, git clean, git branch -D / -d, git push with --force/-f/--force-with-lease or a `:branch` delete refspec, git reset --hard, git checkout -- ., git restore, gh repo delete. Build output (`.next`, `dist`, `build`, `out`, `node_modules`, `.turbo`, `.cache`) cleaned by builds is allowed.
- Snapshot before every task: repo and git folders work on a new branch (`nexi/<taskId>-<slug>`, slug ≤ 40 chars of [a-z0-9-]) in a separate clone or `git worktree`; non-git folders get `C:\Users\infog\NexiBackups\<folderName>-<yyyyMMdd-HHmmss>.zip` before the first edit.
- Work folder for clones: `C:\Users\infog\NexiWork\<githubLogin>\<repo>` (configurable `NEXI_WORK_DIR`, backups `NEXI_BACKUP_DIR`).
- One coding task at a time. Iqra fail → at most 2 fix rounds by Alice.
- VPS-hosted projects (deploy target `vps`): merge only, the end message says the deploy is the owner's.
- Coding runs on the PC's general Claude login: a usage limit during coding pauses the `general` account in the usage gate.
- Agent text is plain (no markdown); owner-facing agent text is Roman Urdu with feminine grammar. UI copy is English. All code/comments/docs English.
- Every page under `app/(app)` calls `await requireOwner()` first; every non-GET `/api` route is same-origin (proxy already enforces) and requires a 2FA session.
- UI follows CLAUDE.md conventions (8px grid, custom `<Select>`, motion classes, owner timezone helpers).

## Review Focus

1. **A token leaking into what the agent or the VPS sees** — git clone/push errors echo the remote URL; the bridge must pass the token as an `http.extraheader` (never in the URL) and scrub it from any error string before sending `code.result`. Test in Task 6.
2. **The PC restarts or the bridge reconnects mid-task** — the VPS must not wait forever on a task marked `running`. Test in Task 5 (running task with no progress for 30 minutes → `failed` "PC stopped during the task", alert).
3. **The owner names a project ambiguously or one Nexi does not know** — Nexi must ask, not guess, and must not create a task with no project. Test in Task 4.
4. **A repo whose default branch is not `main`** (e.g. `master`) — branch, PR base and merge must use the repo's real default branch. Test in Task 6.
5. **A merge blocked by GitHub** (branch protection, conflict, required checks) — task ends `failed` with GitHub's reason and the PR link kept; nothing is force-merged. Test in Task 7.

---

### Task 1: Data model and secret encryption

**Files:**
- Create: `packages/db/src/schema/coding.ts`, `packages/db/src/secrets.ts`, `packages/db/src/secrets.test.ts`
- Modify: `packages/db/src/schema/index.ts` (or wherever schemas are re-exported), `packages/db/src/index.ts`
- Create: migration `packages/db/drizzle/0006_coding.sql` (+ meta via `drizzle-kit generate`, rename to `0006_coding`)
- Modify: `.env.production.example`, `apps/web/.env.local` example in docs (add `NEXI_SECRET_KEY`)

**Interfaces:**
- Produces (tables, Drizzle names):
  - `integrationAccounts`: id serial, kind enum `integration_kind` (`github` | `vercel` | `netlify`), label text, login text null (GitHub login / Vercel team / Netlify account), tokenEnc text, tokenLast4 text, createdAt.
  - `projects`: id serial, name text unique (lower-cased), aliases text[] default '{}', kind enum `project_kind` (`repo` | `pc_git` | `pc_folder`), githubAccountId int null → integrationAccounts, repo text null (`owner/name`), pcPath text null, liveUrl text null, deployTarget enum `deploy_target` (`vercel` | `netlify` | `vps` | `none`), deployAccountId int null → integrationAccounts, deployProjectId text null, createdAt.
  - `codingTasks`: id serial, projectId int not null, summary text, size enum `task_size` (`small` | `big`), status enum `coding_status` (`waiting_start` | `queued` | `running` | `done` | `done_with_problem` | `failed` | `needs_ok` | `cancelled`), branch text null, prUrl text null, liveUrl text null, backupPath text null, attempts int default 0, result text null (plain summary), lastError text null, notBefore timestamptz null, cancelRequestedAt timestamptz null, startedAt, lastProgressAt, endedAt, createdAt.
  - `codingEvents`: id serial, taskId int, agent text (`alice` | `iqra` | `bridge`), text text, at timestamptz default now.
- Produces (functions in `packages/db/src/secrets.ts`, exported from `@nexi/db`):
  - `encryptSecret(plain: string, keyHex = process.env.NEXI_SECRET_KEY): string` → `v1:<ivB64>:<tagB64>:<dataB64>`
  - `decryptSecret(enc: string, keyHex = process.env.NEXI_SECRET_KEY): string`
  - `class SecretKeyMissingError extends Error`

- [ ] **Step 1: Write the failing tests** in `secrets.test.ts`:
  - `"round-trips a token and never contains it in the stored form"`: `const key = "11".repeat(32)`; `enc = encryptSecret("ghp_abc123", key)`; `expect(enc).not.toContain("ghp_abc123")`; `expect(decryptSecret(enc, key)).toBe("ghp_abc123")`; two encryptions of the same text differ.
  - `"a wrong key or tampered data throws"`: decrypt with `"22".repeat(32)` throws; flipping one char of the data part throws.
  - `"no key gives SecretKeyMissingError"`: `encryptSecret("x", undefined)` rejects with `SecretKeyMissingError`; a key that is not 64 hex chars also throws `SecretKeyMissingError`.
- [ ] **Step 2:** `pnpm vitest run packages/db/src/secrets.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement `secrets.ts` with `node:crypto` `aes-256-gcm`, 12-byte random IV. Add `schema/coding.ts`, export it, run `cd packages/db && npx drizzle-kit generate --name coding` and check the SQL.
- [ ] **Step 4:** Tests PASS; `createTestDb()` (PGlite) migrates the new tables (add `"migrates the coding tables"` to the same test file: insert one project + task + event and read them back).
- [ ] **Step 5:** Add `NEXI_SECRET_KEY=` with a comment "openssl rand -hex 32" to `.env.production.example`. Commit `feat(db): coding tables and encrypted secrets`.

### Task 2: Shared protocol, delete guard, subscription guard

**Files:**
- Modify: `packages/shared/src/bridge-protocol.ts`, `packages/shared/src/bridge-protocol.test.ts`
- Create: `packages/shared/src/coding-guard.ts`, `packages/shared/src/coding-guard.test.ts`
- Modify: `packages/shared/src/index.ts`
- Modify: `apps/orchestrator/src/agents/run-agent.ts` (use the shared subscription check)

**Interfaces:**
- Produces (zod + types in `bridge-protocol.ts`):
  - `CodeRun` (VPS→bridge): `{ type: "code.run", taskId: number, project: { kind: "repo" | "pc_git" | "pc_folder", repo?: string, pcPath?: string, liveUrl?: string, deployTarget: "vercel" | "netlify" | "vps" | "none", deployProjectId?: string }, summary: string, credentials: { github?: { token: string, login: string }, deploy?: { kind: "vercel" | "netlify", token: string } } }`
  - `CodeCancel`: `{ type: "code.cancel", taskId: number }`
  - `CodeProgress` (bridge→VPS): `{ type: "code.progress", taskId: number, agent: "alice" | "iqra" | "bridge", text: string (max 500) }`
  - `CodeResult`: `{ type: "code.result", taskId: number, status: "done" | "done_with_problem" | "failed" | "needs_ok" | "limit" | "busy", summary: string, branch?: string, prUrl?: string, liveUrl?: string, backupPath?: string, attempts: number, resetAt?: string (ISO), error?: string }`
  - Both unions (`VpsToBridge`, `BridgeToVps`) extended; `BridgeRequest` unchanged (wa.send only).
- Produces (`coding-guard.ts`):
  - `blockedCommand(cmd: string): string | null` → the matched rule name, or null when allowed.
  - `assertSubscription(msg: unknown, who: string): void` → throws `Error` containing "subscription" when `msg` is a system init message with `apiKeySource !== "none"`; no-op otherwise.
  - `scrubSecrets(text: string, secrets: string[]): string` → every secret (and `x-access-token:<secret>`) replaced by `***`.

- [ ] **Step 1: Failing tests** in `coding-guard.test.ts`:
  - blocked (each returns non-null): `"rm -rf src"`, `"del /q a.txt"`, `"Remove-Item -Recurse x"`, `"powershell -c \"ri foo\""`, `"git clean -fdx"`, `"git branch -D old"`, `"git push --force origin x"`, `"git push origin :old"`, `"git reset --hard HEAD~1"`, `"rmdir build2"`, `"npm run a && rm b"`.
  - allowed (null): `"rm -rf .next"`, `"rm -rf node_modules dist"`, `"pnpm build"`, `"git push origin nexi/4-fix"`, `"git commit -m \"remove old button\""`, `"grep -r rmdir ."`.
  - `assertSubscription({type:"system",subtype:"init",apiKeySource:"ANTHROPIC_API_KEY"},"alice")` throws /subscription/; with `"none"` and with `{type:"assistant"}` it does not.
  - `scrubSecrets("fatal: https://x-access-token:ghp_1@github.com", ["ghp_1"])` → no `ghp_1` left.
  - In `bridge-protocol.test.ts`: a valid `code.run` and `code.result` parse; `code.progress` with 501 chars fails.
- [ ] **Step 2:** Run `pnpm vitest run packages/shared` → FAIL.
- [ ] **Step 3:** Implement. `blockedCommand` splits on `&&`, `||`, `;`, `|` and newlines, checks each part's first word(s) against the rule list; a delete whose every path argument is a build-output name from Global Constraints is allowed. Replace the inline check in `run-agent.ts` with `assertSubscription(msg, opts.account)` (its existing tests must still pass).
- [ ] **Step 4:** `pnpm vitest run packages/shared apps/orchestrator/src/agents` → PASS.
- [ ] **Step 5:** Commit `feat(shared): coding bridge messages, delete and subscription guards`.

### Task 3: Settings — connected accounts (tokens)

**Files:**
- Create: `apps/web/src/app/api/integrations/route.ts` (GET list, POST add), `apps/web/src/app/api/integrations/[id]/route.ts` (DELETE)
- Create: `apps/web/src/components/integrations-settings.tsx`
- Modify: `apps/web/src/app/(app)/settings/page.tsx` (new "Connected accounts" region)
- Test: `apps/web/e2e/integrations.spec.ts`

**Interfaces:**
- Consumes: `integrationAccounts`, `encryptSecret`, `SecretKeyMissingError` (Task 1).
- Produces: `GET /api/integrations` → `{ accounts: { id, kind, label, login, last4 }[] }`; `POST` body `{ kind, label (1-60), token (10-400) }` → 200 `{ id }`; for `github` the route calls `GET https://api.github.com/user` with the token and stores `login` (401 from GitHub → 400 `{ error: "token_rejected" }`); for vercel/netlify it calls `GET https://api.vercel.com/v2/user` / `GET https://api.netlify.com/api/v1/user` the same way. Base URLs come from env `GITHUB_API_URL`, `VERCEL_API_URL`, `NETLIFY_API_URL` (defaults above) so E2E can point them at a fake. `DELETE /api/integrations/:id` → 200; refuses 409 `{ error: "in_use" }` when a project uses it. No route ever returns the token or `tokenEnc`.

- [ ] **Step 1: Failing E2E** (`integrations.spec.ts`, fake API server like the fake ElevenLabs in `e2e/`):
  - `"owner adds a GitHub token and only the last 4 characters come back"`: POST then GET; response JSON text does not contain the token; `last4` equals its last 4; `login` equals the fake's login; DB `token_enc` does not contain the token.
  - `"a token GitHub rejects is not saved"` → 400 `token_rejected`, list empty.
  - `"Settings shows connected accounts and remove asks first"`: UI lists the label and `…abcd`; Remove opens a confirm; confirming deletes.
  - `"no session → 401"` for GET and POST.
- [ ] **Step 2:** Run `cd apps/web && pnpm test:e2e e2e/integrations.spec.ts` → FAIL.
- [ ] **Step 3:** Implement routes and the Settings region (form: kind `<Select>`, label, token password input; list with Remove). Add `NEXI_SECRET_KEY` to the E2E env.
- [ ] **Step 4:** E2E PASS.
- [ ] **Step 5:** Commit `feat(web): connected GitHub, Vercel and Netlify accounts in Settings`.

### Task 4: Nexi turns chat into projects and coding tasks

**Files:**
- Modify: `apps/orchestrator/src/pipelines/brief.ts` (`answerOwnerMessages`), `apps/orchestrator/roles/manager.md` (or wherever the manager prompt lives)
- Create: `apps/orchestrator/src/pipelines/coding-intake.ts`, `apps/orchestrator/src/pipelines/coding-intake.test.ts`
- Modify: `apps/orchestrator/src/execute-approval.ts` (+ test) for kind `coding_start`

**Interfaces:**
- Consumes: `projects`, `codingTasks`, `integrationAccounts` (Task 1); `runAgent` with `outputSchema`.
- Produces:
  - `ManagerTurn` zod schema: `{ reply: string, coding?: { projectName: string, summary: string, size: "small" | "big" }, newProject?: { name: string, aliases: string[], kind: "repo" | "pc_git" | "pc_folder", githubLogin?: string, repo?: string, pcPath?: string, liveUrl?: string, deployTarget: "vercel" | "netlify" | "vps" | "none" } }`.
  - `intakeCoding(db, turn: ManagerTurn, notify): Promise<{ taskId?: number; asked?: string }>` in `coding-intake.ts`: saves `newProject` (matching `githubLogin` to an `integrationAccounts` row of kind github; Vercel/Netlify account = the only one of that kind, else null), then for `coding` finds the project by name or alias (case-insensitive); unknown → no task, returns `asked`. Small → task `queued`. Big → task `waiting_start` + approval `{ kind: "coding_start", payload: { taskId }, preview: summary, reason: "Big coding task: press Approve to start" }` and `onApprovalCreated`.
  - The manager prompt gets the known project list (name, aliases, kind, liveUrl) in its input, and the rule: unknown or ambiguous project → ask for account+repo or PC folder, live URL and deploy target; never invent one.
  - Executor: `coding_start` approved → task `waiting_start` → `queued`, approval `executed`; rejected → task `cancelled` (in `decideApproval` reject path or executor; builder picks, test pins behavior).

- [ ] **Step 1: Failing tests** (`coding-intake.test.ts`, PGlite):
  - `"a small task for a known project is queued"`; `"a big task waits with a coding_start approval"`; `"an alias matches case-insensitively"` ("juc" → project "JUC site" with alias "juc").
  - `"an unknown project creates no task"` (Review Focus 3) → no rows, `asked` set.
  - `"a new project from chat is saved and linked to the GitHub account by login"`, then a task for it in the same turn is queued.
  - In `execute-approval.test.ts`: `"approving coding_start queues the task; rejecting cancels it"`.
  - In `brief.test.ts`: `"the owner gets Nexi's reply and the coding task is handed over"` with a fake `runAgent` returning a `ManagerTurn`.
- [ ] **Step 2:** Run `pnpm vitest run apps/orchestrator` → new tests FAIL.
- [ ] **Step 3:** Implement; `answerOne` calls `runAgent({ agent: "manager", ..., outputSchema: ManagerTurn })`, stores `reply` as the chat line, then `intakeCoding`. The schema goes through `cliJsonSchema` (existing run-agent test compiles real schemas with Ajv: add `ManagerTurn` there).
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(orchestrator): Nexi learns projects and creates coding tasks from chat`.

### Task 5: Orchestrator dispatches tasks and records progress

**Files:**
- Create: `apps/orchestrator/src/coding-dispatch.ts`, `apps/orchestrator/src/coding-dispatch.test.ts`
- Modify: `apps/orchestrator/src/bridge-server.ts` (+ test): `send(msg: VpsToBridge): boolean` and `onCode(handler)` for `code.progress` / `code.result`
- Modify: `apps/orchestrator/src/scheduler.ts` (tick calls `dispatch.tick()`), `apps/orchestrator/src/index.ts`, `apps/orchestrator/src/pipelines/brief.ts` (`buildBriefInput` lists coding tasks of the period)

**Interfaces:**
- Consumes: Task 1 tables + `decryptSecret`; Task 2 messages; `UsageGate`; notifier `notify({ title, body, url, urgent? })`.
- Produces `createCodingDispatch({ db, bridge: { isOnline(): boolean; send(m: VpsToBridge): boolean }, gate, notify, now? })` with:
  - `tick(): Promise<void>` — no task `running`, bridge online, `general` not paused → oldest `queued` task with `notBefore` null or past → status `running`, `startedAt`, `lastProgressAt` = now, sends `code.run` with decrypted credentials. A `running` task with `lastProgressAt` older than 30 minutes → `failed`, lastError "The PC stopped during the task", alert (Review Focus 2).
  - `onProgress(m: CodeProgress)` — inserts `codingEvents`, updates `lastProgressAt`.
  - `onResult(m: CodeResult)` — `limit` → `gate.pause("general", resetAt)`, task back to `queued` with `notBefore = resetAt`, event "Paused until <time>"; `busy` → back to `queued`; others → store fields, `endedAt`, alert: done "Alice: <project> done" with prUrl/liveUrl, failed/needs_ok/done_with_problem urgent.
  - In `tick()`: a `running` task with `cancelRequestedAt` set and not yet sent → `code.cancel` once (the web only writes the column).

- [ ] **Step 1: Failing tests** (PGlite, fake bridge and gate):
  - `"dispatches the oldest queued task once, with credentials, and nothing while one runs"`.
  - `"does nothing while the bridge is offline or general is paused"`.
  - `"a usage limit pauses general and requeues the task after the reset"`.
  - `"a finished task stores PR and live links and alerts the owner"`; `"a failed task alerts as urgent"`.
  - `"a running task silent for 30 minutes fails with 'The PC stopped during the task'"`.
  - `"progress events are stored in order"`.
  - `"a cancel request on a running task sends code.cancel once"`.
  - `"credentials never reach coding_events or audit_log"`: after a full run, no row text contains the token.
  - bridge-server: `"code.progress and code.result from an authed bridge reach onCode; before hello they are ignored"`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implement and wire into `index.ts` and the scheduler tick.
- [ ] **Step 4:** PASS (whole orchestrator suite).
- [ ] **Step 5:** Commit `feat(orchestrator): dispatch coding tasks to the PC and track them`.

### Task 6: Bridge workspace (clone, branch, worktree, backup)

**Files:**
- Create: `apps/bridge/src/coding/workspace.ts`, `apps/bridge/src/coding/workspace.test.ts`, `apps/bridge/src/coding/git.ts`

**Interfaces:**
- Consumes: `CodeRun` (Task 2), `scrubSecrets`.
- Produces:
  - `git(args: string[], opts: { cwd: string; token?: string }): Promise<string>` — runs `git` via `execFile`; with a token adds `-c http.extraheader=AUTHORIZATION: basic <base64("x-access-token:"+token)>`; errors are scrubbed.
  - `prepareWorkspace(run: CodeRun, dirs: { work: string; backups: string }, now = new Date()): Promise<Workspace>` with `type Workspace = { dir: string; kind: CodeRun["project"]["kind"]; branch?: string; baseBranch?: string; backupPath?: string; hasRemote: boolean }`.
    - repo: clone `https://github.com/<repo>.git` into `<work>\<login>\<name>` if missing, else fetch; base = remote default branch (`git remote show origin` / `symbolic-ref refs/remotes/origin/HEAD`); `checkout -B nexi/<id>-<slug> origin/<base>` (Review Focus 4).
    - pc_git: `git worktree add <work>\worktrees\<id> -b nexi/<id>-<slug> <current default branch>`; `hasRemote` from `git remote get-url origin` pointing at github.com.
    - pc_folder: `Compress-Archive -Path <pcPath>\* -DestinationPath <backup zip>` via `powershell.exe -NoProfile`; dir = pcPath.
  - `slug(summary: string): string`.

- [ ] **Step 1: Failing tests** (real git in temp dirs; a local bare repo stands in for GitHub via an injectable `remoteUrl` option):
  - `"a repo task clones once, branches from the real default branch (master), and refetches next time"`.
  - `"a pc_git task uses a worktree and leaves the owner's working copy and branch untouched"`.
  - `"a pc_folder task writes a zip backup before anything else"` (Windows only; `it.skipIf(process.platform !== "win32")`).
  - `"a failing clone never shows the token in the error"`: token `"ghp_SECRET"`, bad remote → error message has no `ghp_SECRET`.
  - `"slug keeps 40 lowercase letters, digits and dashes"`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(bridge): coding workspaces with branch, worktree or backup`.

### Task 7: Bridge runs Alice and Iqra, then publishes

**Files:**
- Modify: `apps/bridge/package.json` (add `@anthropic-ai/claude-agent-sdk` 0.3.332, `@nexi/shared` already there)
- Create: `apps/bridge/src/coding/roles/alice.md`, `apps/bridge/src/coding/roles/iqra.md`
- Create: `apps/bridge/src/coding/run-claude.ts`, `apps/bridge/src/coding/task-runner.ts`, `apps/bridge/src/coding/publish.ts` and tests `task-runner.test.ts`, `publish.test.ts`, `run-claude.test.ts`

**Interfaces:**
- Consumes: Tasks 2 and 6.
- Produces:
  - `runClaude(opts: { role: "alice" | "iqra"; cwd: string; prompt: string; schema?: ZodType; onStep: (text: string) => void; signal: AbortSignal }, query = sdkQuery): Promise<{ text: string; data?: unknown }>` — Agent SDK `query` with `cwd`, tools Read/Edit/Write/Glob/Grep/Bash, `settingSources: []`, `env` = allowlist like `agentEnv` but without `CLAUDE_CONFIG_DIR` (uses the PC's default login), a `PreToolUse` hook (or `canUseTool`) that denies Bash commands for which `blockedCommand` is non-null and any tool call whose path is outside `cwd` for Write/Edit (deny message tells Alice to report the need instead); `assertSubscription` on init; rate-limit → throws `UsageLimitError`-like `{ resetAt }` (shared class or bridge-local `CodingLimitError`); assistant text and tool use become short `onStep` lines; output through `toPlainText`.
  - `IqraReport` zod: `{ pass: boolean, checks: { name: string, ok: boolean, note: string }[], problems: string[] }`.
  - `runCodingTask(run: CodeRun, deps: { prepare, claude, publish, report: (m: BridgeToVps) => void, signal }): Promise<void>` — prepare → Alice → Iqra → up to 2 fix rounds → publish (pass) → final `code.result`. Alice reporting a needed delete (her summary starts with `NEEDS_OK:` per her prompt) → `needs_ok`.
  - `publish(ws: Workspace, run: CodeRun, iqra: IqraReport, alice: string, deps: { git, fetch, sleep }): Promise<{ status: "done" | "done_with_problem" | "failed"; prUrl?: string; liveUrl?: string; note: string }>`:
    - commit all changes (`git add -A`, message `nexi: <summary>`), push branch with token, `POST /repos/{repo}/pulls` (base = `ws.baseBranch`), `PUT /repos/{repo}/pulls/{n}/merge` `merge_method: "squash"`; 405/409 → `failed` with GitHub's message, PR link kept (Review Focus 5).
    - pc_git without remote: `git merge --no-ff` into the default branch in the owner's folder only if its working tree is clean, else `failed` "your copy has uncommitted changes".
    - deploy: `vps`/`none` → note "Deploy is yours"; `vercel`/`netlify` → poll for a deployment of the merge commit for 3 minutes (`GET /v6/deployments?projectId=..`, Netlify `GET /api/v1/sites/{id}/deploys`), none → trigger (Vercel `POST /v13/deployments` with `gitSource`, Netlify `POST /api/v1/sites/{id}/builds`), wait until ready (max 15 min), then the live check.
  - Iqra's live check runs after publish when `liveUrl` exists: a second, short Iqra run with prompt "check <liveUrl> for <summary>"; fail → `done_with_problem`.
  - Prompts (`alice.md`, `iqra.md`) state: plain text, the delete rule and `NEEDS_OK:`, stay in the folder, Iqra runs the repo's test/lint/build scripts from package.json and checks the diff against the task (`git diff <base>`), page check by starting the dev server or fetching the URL, report via schema.

- [ ] **Step 1: Failing tests** (fake `query`, fake fetch, fake git):
  - run-claude: `"an API-key login stops before any tool runs"`; `"a blocked delete command is denied and the agent is told why"`; `"a write outside the task folder is denied"`; `"the PC's own login is used (no CLAUDE_CONFIG_DIR) and no token env var is passed"`.
  - task-runner: `"Iqra pass → publish once → done"`; `"Iqra fails twice then passes → 3 attempts, done"`; `"Iqra fails three times → failed, nothing published"`; `"NEEDS_OK from Alice ends the task as needs_ok without publishing"`; `"a usage limit reports status limit with resetAt"`; `"cancel aborts the agents and reports cancelled as failed 'Cancelled by you'"`.
  - publish: `"PR goes to the repo's default branch and is squash-merged"`; `"GitHub refusing the merge (405) ends failed with its message and keeps the PR link"` (Review Focus 5); `"a vps project merges and says the deploy is the owner's"`; `"Vercel: an automatic deployment for the commit is waited for, not triggered twice"`; `"Vercel: no deployment in 3 minutes → one is triggered"`; `"pc_git without remote and a dirty owner copy → failed, no merge"`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(bridge): Alice codes, Iqra checks, the bridge publishes`.

### Task 8: Bridge wiring and the real check on the PC

**Files:**
- Modify: `apps/bridge/src/index.ts`, `apps/bridge/src/link.ts` (no change expected beyond types), `docs/runbook.md` (PC section)
- Create: `apps/bridge/src/coding/coding-host.ts`, `apps/bridge/src/coding/coding-host.test.ts`

**Interfaces:**
- Consumes: Task 7 `runCodingTask`, `createLink` `onMessage`.
- Produces `createCodingHost({ report, run = runCodingTask })` with `handle(msg: VpsToBridge): boolean` (true when it was a code message): one task at a time (second `code.run` → immediate `code.result` status `busy`), `code.cancel` aborts the running task's `AbortController`.

- [ ] **Step 1: Failing tests:** `"a second code.run while one runs is answered busy"`; `"code.cancel aborts the running task"`; `"a crash inside the run reports failed with a scrubbed error and frees the host"`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement; in `index.ts` route `wa.send` as today and code messages to the host. Runbook: install step `pnpm install` in apps/bridge, `NEXI_WORK_DIR`/`NEXI_BACKUP_DIR` optional, the restart gotcha (stop the task, then end the node processes running `apps\bridge\src\index.ts`, then start the task).
- [ ] **Step 4:** PASS. Then a real check on this PC: restart the bridge as the runbook says, confirm VPS health shows `bridgeOnline: true`.
- [ ] **Step 5:** Commit `feat(bridge): host coding tasks next to WhatsApp`.

### Task 9: Code page, Home strip, live events

**Files:**
- Create: `apps/web/src/app/(app)/code/page.tsx`, `apps/web/src/app/(app)/code/loading.tsx`, `apps/web/src/components/coding-task-card.tsx`, `apps/web/src/components/projects-list.tsx`
- Create: `apps/web/src/app/api/coding/[id]/cancel/route.ts`, `apps/web/src/app/api/projects/[id]/route.ts` (PATCH name/aliases/liveUrl/deployTarget/deployProjectId; DELETE refused while tasks reference it → 409)
- Modify: `apps/web/src/lib/queries.ts` (`codingTasks()`, `codingEventsAfter(taskId, afterId)`), `apps/web/src/app/api/events/route.ts` (event `coding` with new events and task status), `apps/web/src/components/app-nav.tsx` (NAV entry `{ href: "/code", label: "Code", icon: Code2 }` between Calendar and Settings), `apps/web/src/app/(app)/page.tsx` (strip "Coding needs you": failed / needs_ok / done_with_problem in the last 7 days, linking to /code)
- Test: `apps/web/e2e/code.spec.ts`; screenshots via `e2e/screens.spec.ts` (add /code)

**Interfaces:**
- Consumes: Task 1 tables; cancel only writes rows (web never talks to the bridge or pg-boss): `queued`/`waiting_start` → `status = "cancelled"`; `running` → `cancelRequestedAt = now()`, which Task 5's `tick()` turns into `code.cancel`.

- [ ] **Step 1: Failing E2E** (seeded rows): `"Code page shows the running task with its live steps, newest last"`; `"a new event appears without reload"` (insert a row, expect it within 5 s); `"finished tasks show PR and live links"`; `"Cancel on a queued task cancels it"`; `"Home shows a failed task under Coding needs you"`; `"projects list edits the live URL"`; `"Code page needs the owner (requireOwner)"`: signed-out request redirects.
- [ ] **Step 2:** FAIL. **Step 3:** Implement (time stamps via `useTimezone()`/`stamp()`, plain text).
- [ ] **Step 4:** PASS, full `pnpm vitest run` and `pnpm test:e2e` green.
- [ ] **Step 5:** Commit `feat(web): Code page with live coding progress`.

### Task 10: Deploy, real end-to-end check, docs

**Files:**
- Modify: `CLAUDE.md`, `docs/design-spec.md` (approval table: "Code changes: auto-merge after Iqra passes (owner, 2026-11-28)"; Phase 2 row), `docs/runbook.md`, VPS `/opt/nexi/.env.production` (owner-side: `NEXI_SECRET_KEY`, generated on the VPS with `openssl rand -hex 32`, never printed)

- [ ] **Step 1:** Generate `NEXI_SECRET_KEY` on the VPS straight into `.env.production` (no echo), deploy (build, migrate, up), check orchestrator healthy and `/login` 200.
- [ ] **Step 2:** Restart the PC bridge (runbook gotcha), check `bridgeOnline: true`.
- [ ] **Step 3: Real check with the owner:** the owner adds one GitHub token in Settings and names a throwaway test repo; in Home chat: "test-repo mein README mein ek line add karo". Expected: Nexi asks for the project once, then a small task runs; Code page shows Alice and Iqra steps; a PR is created and merged; the owner gets the alert. Record what happened in the session log.
- [ ] **Step 4:** Update CLAUDE.md (status, conventions: coding on the PC general login, token rules, bridge restart gotcha, NEXI_SECRET_KEY), design-spec approval row, docs commit and push.
