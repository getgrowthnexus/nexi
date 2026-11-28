# Nexi Phase 2: Coding (Alice + Iqra) — Design

Status: draft for owner approval, 2026-11-28. Decisions below were made by the owner in a one-by-one question round on 2026-11-28 unless marked "builder's call".

## 1. Intent

The owner wants to hand coding work on their **own projects** to Nexi by chatting, the same way they talk to Nexi today, and come back to finished, checked, merged and deployed work. Alice (coding) writes the code, Iqra (tester) checks it before anything is called done. Client WhatsApp requests turning into coding tasks are not the focus of this phase.

Success: the owner types "JUC site par contact form ka button theek karo" in Home chat; Nexi picks the repo, Alice makes the change on a branch, Iqra runs the tests and build and looks at the page, the PR is merged, the site deploys, and the owner gets an alert with the PR and live link. The Code page shows every step live.

## 2. Goals

1. Work comes in through Home chat with Nexi (the Manager). Nexi turns a coding request into a **coding task**: project, a short summary of what to do, and a size (small or big).
   - **Projects are learned, not configured up front** (owner's choice): the first time the owner names a project Nexi does not know, she asks in chat for the GitHub account + repo or the PC folder, the live URL (if any) and where it deploys (Vercel, Netlify, VPS, none), then saves it to a **projects** list. Next time "JUC site" matches by name. The Code page shows the list so the owner can fix an entry.
2. **Small** tasks start at once. **Big** tasks become a card on Home with a Start button. Nexi decides the size (builder's call: small = clear change in one or two files with no new dependency; everything else is big; when unsure, big).
3. Alice works on:
   - **GitHub repos** from 3-4 accounts. Branch per task, PR, auto-merge after Iqra passes.
   - **PC folders**, anywhere on the PC (owner's choice: whole PC).
     - Git folder **with a GitHub remote**: works like a repo (branch in a separate worktree, push, PR, auto-merge); the end message reminds the owner to pull in their own copy.
     - Git folder **without a remote**: task branch merged into the local default branch after Iqra passes.
     - Folder **without git**: zip backup first, then Alice edits in place.
4. **Everything runs on the owner's PC** through the existing bridge (owner's choice), using the PC's **existing Claude login** (owner's choice). That login is the **general** Pro account (owner, 2026-11-28), the same one Nexi's chat and client replies use on the VPS. So coding jobs count against the `general` account in the usage gate: a limit hit by Alice also pauses Nexi's chat and client replies until the reset, and the Code page and Home say so. Client replies keep their higher queue priority. The VPS only queues, stores and shows.
5. Iqra checks, all three every time:
   - the repo's own tests, lint and build;
   - the page itself (preview or live URL, or a local dev server) opens and works;
   - the diff matches what was asked, with no unrelated changes.
6. Iqra fail: her report goes back to Alice, **at most 2 fix rounds**; still failing → stop, Home card + alert, nothing merged.
7. Iqra pass → PR merged automatically (owner's choice, replaces the spec's "no auto-merge" rule).
8. Deploy (owner said "mix / not sure"). **VPS-hosted projects** (JUC site, Studio, Nexi itself): Alice only merges and tells the owner "deploy is yours" (owner's choice; no VPS access for Alice). **Vercel/Netlify projects**: after merge, if Vercel or Netlify starts a deployment for the merge commit by itself, Alice only watches it; if none starts within a few minutes and the project has a Vercel/Netlify token and project link, Alice starts the deploy herself. Iqra then checks the live URL.
9. Live progress on a new **Code** page, and an alert (phone push + owner WhatsApp) when a task ends (done or failed). Every task also appears in the morning brief.
10. Settings gets **GitHub accounts** (one fine-grained token per account) and **Vercel / Netlify** tokens. The owner creates and pastes tokens; stored encrypted.

## 3. Non-goals (this phase)

- Noor (general "doer") — later (owner's choice).
- Client WhatsApp requests becoming coding tasks.
- GitHub App, the coding Pro account on the VPS running code, a VPS sandbox.
- YouTube (Phase 3), desktop control and Urdu voice (Phase 4).

## 4. Anti-goals (a failure even if it "works")

- Any use of a Claude API key. Alice and Iqra run only on the PC's Claude subscription login; the same apiKeySource guard as Phase 1 applies.
- The agent seeing tokens. GitHub/Vercel/Netlify tokens never go into an agent prompt, agent environment, log, audit row or file. The bridge itself does push, PR, merge and deploy; the agents only edit files and run local commands.
- Deleting without approval (standing rule: any delete needs approval). Alice may not delete files or folders, delete branches or repos, force-push or rewrite history. Removing lines inside a file is editing, not deleting; build output (`.next`, `dist`, `build`, `node_modules`, caches) being cleaned by a build is not a delete. If a task truly needs a delete, Alice stops and reports it; the task ends as "needs your OK" with a card.
  - Guard level (owner's choice): **block + snapshot**. Plain delete commands are blocked (rm, del, rmdir, Remove-Item, git clean, git branch -D, push --force, git reset --hard and similar), and **before every task the target is snapshotted** (repo/git folder: the task branch or worktree leaves the original untouched; non-git folder: the zip backup), so a hidden delete (inside an npm script, say) can still be undone.
- Touching main directly. All repo changes reach main only by merging the task's PR.
- Two coding tasks at once (one at a time, queue waits).
- Losing work in a non-git folder (backup must exist before the first edit).

## 5. Constraints

- Claude Pro limits: coding uses them fast. On a usage-limit error the task pauses and resumes after the reset (existing usage gate), and the Code page says "paused until HH:MM".
- PC off (power cut) → coding waits in the queue; the task shows "waiting for PC".
- Policy: unmodified Claude Code / Agent SDK, sign-in only through Anthropic's own flow, no credential handling (Key decisions, 2026-11-27).
- Existing rules hold: plain text agent output (no markdown), requireOwner on every page, same-origin API writes, owner timezone, Roman Urdu with feminine grammar for agents talking to the owner.

## 6. Approaches considered

| Approach | Trade-off | Picked? |
|---|---|---|
| A. VPS worker container with the coding account, PC only for local folders | Works when the PC is off, isolated from server secrets; more setup, two places code runs | No |
| B. Everything on the PC through the bridge, PC's existing Claude login | Least setup, one place for all coding, owner's folders are right there; no coding during power cuts, coding shares the owner's own Claude limits | **Yes (owner's choice)** |
| C. Inside the orchestrator container | Least code, but the agent with Bash sits next to the database and bridge token | No |

## 7. How it works

### 7.1 Flow

1. Owner writes in Home chat. Nexi (manager chat job) recognises a coding request and returns a structured `codingTask` (target, summary, size) along with her reply. Unclear target → she asks the owner in chat instead of guessing.
2. A `coding_tasks` row is written (status `queued` for small, `waiting_start` for big with a Home card).
3. The scheduler enqueues a `coding` job (existing job type, one at a time). The orchestrator sends `code.run` to the bridge with the task, plus, for repo tasks, the account's GitHub token (and Vercel/Netlify token if the project has one) for the bridge's own use.
4. The bridge prepares the workspace:
   - Repo: clone or fetch into a work folder (builder's call: `C:\Users\infog\NexiWork\<account>\<repo>`), new branch `nexi/<taskId>-<slug>` from the default branch.
   - PC git folder: a separate `git worktree` on a new branch, so the owner's open working copy is not disturbed (builder's call).
   - PC folder without git: zip backup to `C:\Users\infog\NexiBackups\<folder>-<time>.zip`, then work in place.
5. Alice runs (Agent SDK on the PC, tools: read, edit, write, search, shell; no network tools beyond what shell commands do; delete guard as in section 4). She ends with a plain-text summary.
6. Iqra runs in the same workspace and returns structured `{ pass, checks: [...], problems: [...] }`.
7. Fail → Alice gets Iqra's problems (round 1, round 2). Still failing → task `failed`, card + alert, branch kept, nothing merged.
8. Pass, repo task → bridge commits (if Alice did not), pushes the branch, opens the PR (title and body from Alice's summary and Iqra's checks), merges it (squash), then deploy step (goal 8), then Iqra checks the live URL. Live check failing after merge → task `done_with_problem`, alert says so (no automatic revert; reverting is the owner's call).
9. Pass, folder task → task `done`, summary names the backup.
10. Every step streams a progress event (`code.progress`) to the VPS, shown live on the Code page; end → alert + brief.

### 7.2 Data (new tables, builder names them)

- `projects`: name (and aliases), kind (repo / pc_git / pc_folder), GitHub account id + repo or PC path, live URL, deploy target (vercel / netlify / vps / none), Vercel/Netlify project id, learned-at.
- `coding_tasks`: id, project id, target kind (repo / folder), account id, repo, folder path, summary, size, status, branch, pr url, deploy url, backup path, attempts, last error, timestamps.
- `coding_events`: task id, at, agent, step text (plain), for the live view.
- `secrets` (or `integration_accounts`): kind (github / vercel / netlify), label, encrypted token, owner login or team, repo/project hints. AES-256-GCM with a key from a new env var on the VPS (builder's call: `NEXI_SECRET_KEY`); the token is never sent back to the browser (only "…last 4").

### 7.3 Bridge protocol additions

VPS → bridge: `code.run` (task + per-task credentials), `code.cancel`. Bridge → VPS: `code.progress`, `code.result`. Long-running: `code.run` is acknowledged at once and the result arrives later (not the 60s request/response used by `wa.send`). The bridge runs one task at a time and refuses a second.

### 7.4 Screens

- **Home**: big-task cards (Start / Cancel), failed-task cards, chat as today.
- **Code** (new page, in sidebar and mobile tab bar): current task with live steps, queue, recent tasks with status, PR link, live link, backup path.
- **Settings**: GitHub accounts, Vercel/Netlify accounts (add, label, remove; remove needs confirmation).

## 8. Left to the builder

Exact schemas and names, the small/big rule wording in Nexi's prompt, how Iqra finds test/build commands (package.json scripts first), how she checks a page (HTTP check plus a screenshot through Playwright on the PC if it is installed, otherwise HTTP and HTML check), how the deploy step finds the Vercel/Netlify project for a repo, retry and timeout values, and the delete guard's exact mechanism (Agent SDK permission rules or a pre-tool hook).
