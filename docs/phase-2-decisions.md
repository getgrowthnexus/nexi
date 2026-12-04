# Phase 2 (coding) — decisions, review fixes, deferred minors

Built 2026-11-28 from docs/superpowers/plans/2026-11-28-phase-2-coding.md (inline execution, TDD). Final whole-branch review by a separate reviewer: 2 Critical, 6 Important (all fixed with tests), 7 Minor (deferred).

## Rulings made during the build
- Task 1: Ruling: reuse existing crypto.ts encrypt/decrypt with NEXI_ENCRYPTION_KEY (base64, already in .env.production.example) and the existing unused `integrations` table (+ login, last4, createdAt) instead of new NEXI_SECRET_KEY/secrets.ts/integrationAccounts — same AES-256-GCM, avoids a second key — cost if wrong: none functional; later tasks use `integrations`, `encrypt`, `decrypt`, `SecretKeyMissingError`.
- Task 1: Ruling: new table is `code_projects` (codeProjects), not `projects` — the CRM already owns `projects` — cost: later tasks must use codeProjects.
- Task 1: Ruling: added `cancelSentAt` column so dispatch sends code.cancel once.
- Task 3: Ruling: spec written before code but the E2E was first run after the code (a bash heredoc parse error delayed the run) — not seen RED — cost: low, assertions are specific (last4, login, 409, 401).
- Task 4: Ruling: intakeCoding returns { taskId?, unknownProject? } instead of { asked } — Nexi's reply already holds the question; the code only needs to know no task was made — cost: none.
- Task 5: Ruling: a finished task (done too) alerts as urgent (push + owner WhatsApp) — spec goal 9 says the end alert goes to phone and WhatsApp for done or failed; plan said done non-urgent — cost: one extra WhatsApp per finished task.
- Task 5: Ruling: scheduler and brief tests were added together with their code (not run red separately) — small wiring — cost: low.
- Task 6: Ruling: token goes to git via GIT_CONFIG_COUNT/KEY_0/VALUE_0 env (http.extraheader) instead of '-c http.extraheader=...' args — keeps even the base64 token off the process command line — cost: needs git >= 2.31 (PC has newer).
- Task 7: Ruling: publish polls an automatic (provider-started) deployment through the same list call that found it, and only triggered ones through the deployment id — cost: none.
- Task 8: Ruling: added createOutbox — a task's final code.result is kept while the VPS is unreachable and sent on reconnect (progress dropped) — otherwise a finished task would be failed as 'PC stopped' after 30 min — cost: none. Real check: bridge restarted on branch code, VPS health bridgeOnline true.
- Task 9: Ruling: Code page streams through the existing /api/events with ?only=coding&codingAfter= (no second SSE route); status changes trigger router.refresh() — cost: none. Added a 'Start coding' kind on the approval card without Edit (editing a task summary there would not change the task).
- Final: Ruling: Bash writes outside the task folder (echo > C:/..., cp) are not blocked — owner chose "whole PC"; Write/Edit are limited to the folder and pushes/deletes are blocked — cost if wrong: an agent could change a file elsewhere on the PC.
- Final: Ruling: an exact project-name match beats alias matches (e.g. project "juc" vs another project aliased "juc") — the owner's exact name is unambiguous — cost: low.

## Final review fixes
- C1 delete-guard holes (git global options, git rm/stash drop/tag -d/worktree remove/update-ref -d/checkout -f/switch --discard-changes, wrappers xargs/env, subshells, find -delete/-exec, script deletes, gh api mutating/merge/delete, build-output exception only for relative paths) — coding-guard.test "final review C1/C2" RED→GREEN.
- C2 agent push to main — git push blocked for agents, and codingEnv gives agent git an empty credential.helper + GIT_TERMINAL_PROMPT=0 + GCM_INTERACTIVE=never — run-claude.test env assertion RED→GREEN.
- I3 pc_git base — with a remote: fetch and branch from origin/<remote default>; without: main/master else current branch, detached HEAD refused — workspace.test "final review I3" x2 RED→GREEN.
- I4 local merge — only when the owner's copy is on the base branch; a failed merge runs git merge --abort and ends failed — publish.test "final review I4" RED→GREEN (old pc_git clean-copy fixture now answers rev-parse).
- I5 leftovers — a reused clone's leftover work goes to a named stash (kept), a retried pc_git task reuses its worktree — workspace.test "final review I5" x2 RED→GREEN.
- I6 after-merge errors — the live check runs in its own try/catch after publish; crash, usage limit or cancel there ends done_with_problem with the PR link — task-runner.test "final review I6" RED→GREEN.
- I7 late results and busy spin — a result for a task failed by the 30-min "PC stopped" timeout replaces it; busy requeues with notBefore +2 min — coding-dispatch.test "final review I7" x2 RED→GREEN.
- I8 ambiguous names — a name matching more than one project (name or alias) creates no task; an exact project name still wins over aliases — coding-intake.test "final review I8" RED→GREEN.

## After the first real attempt (2026-12-04)
- Fix: tasks 1-2 failed with "Backup failed: no zip was written". Reproduced: Compress-Archive exits 0 and writes no zip when any file is locked (the Nexi folder has bridge.log and the dev Postgres open). Windows tar.exe was tried next, but its zip writer drops every file after a locked one. zipFolder now opens every file first, excludes locked ones (reported as "Not in the backup"), leaves out node_modules/.next/caches, and checks the zip listing holds every other file — workspace.test "handoff 2026-12-04" x4 RED→GREEN.
- Ruling: a pc_folder whose folder has .git runs as pc_git (worktree on a new branch, no zip) on the bridge, so a wrong kind saved from chat cannot hurt — cost if wrong: none; the owner's copy is untouched either way.

## Deferred minors
- Vercel deploy trigger sends name=deployProjectId; Vercel expects the project name.
- cancel is not watched during the deploy wait (up to 18 min); a cancelled running task ends "failed", not "cancelled".
- the "PC stopped" alert says start it again from the Code page, but the page has no retry button.
- PATCH /api/projects cannot set githubAccountId/deployAccountId; a duplicate name gives 500 instead of 409.
- repo "owner/name" from chat is not validated before it becomes folder names (".." could leave NexiWork).
- build-output exception is by folder name; relative paths like "sub/dist" are allowed anywhere inside the task folder (absolute and ".." now refused).
- Iqra has Write/Edit tools though her role only checks.
