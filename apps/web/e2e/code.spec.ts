import { expect, test } from "@playwright/test";
import { ORIGIN, ready, resetData, sql } from "./helpers";

const headers = { origin: ORIGIN };

async function seed() {
  const db = sql();
  const [p] = await db`insert into code_projects (name, aliases, kind, repo, live_url, deploy_target) values ('juc site', '{juc}', 'repo', 'x/juc', 'https://juc.example', 'vps') returning id`;
  const pid = p!.id;
  const [running] = await db`insert into coding_tasks (project_id, summary, size, status, started_at, last_progress_at) values (${pid}, 'Fix the contact button', 'small', 'running', now(), now()) returning id`;
  await db`insert into coding_events (task_id, agent, text, at) values (${running!.id}, 'alice', 'Reading files', now() - interval '2 minutes'), (${running!.id}, 'iqra', 'Running tests', now() - interval '1 minute')`;
  const [queued] = await db`insert into coding_tasks (project_id, summary, size, status) values (${pid}, 'Add a footer link', 'small', 'queued') returning id`;
  await db`insert into coding_tasks (project_id, summary, size, status, pr_url, live_url, result, ended_at) values (${pid}, 'Update the hero text', 'small', 'done', 'https://github.com/x/juc/pull/9', 'https://juc.example', 'Hero text updated. Deploy is yours.', now())`;
  await db`insert into coding_tasks (project_id, summary, size, status, last_error, result, ended_at) values (${pid}, 'Rework the menu', 'big', 'failed', 'Checks did not pass', 'Iqra still found problems', now())`;
  await db.end();
  return { pid, runningId: running!.id as number, queuedId: queued!.id as number };
}

test.beforeEach(async () => {
  await resetData();
});

test("Code page shows the running task with its live steps, newest last", async ({ page }) => {
  await seed();
  await page.goto("/code");
  await ready(page);
  const now = page.getByRole("region", { name: "Working now" });
  await expect(now.getByText("Fix the contact button")).toBeVisible();
  const steps = now.getByRole("listitem");
  await expect(steps.nth(0)).toContainText("Reading files");
  await expect(steps.nth(1)).toContainText("Running tests");
});

test("a new step appears without reload", async ({ page }) => {
  const { runningId } = await seed();
  await page.goto("/code");
  await ready(page);
  const db = sql();
  await db`insert into coding_events (task_id, agent, text) values (${runningId}, 'alice', 'Editing src/contact.tsx')`;
  await db.end();
  await expect(page.getByRole("region", { name: "Working now" }).getByText("Editing src/contact.tsx")).toBeVisible({ timeout: 8_000 });
});

test("finished tasks show their PR and live links", async ({ page }) => {
  await seed();
  await page.goto("/code");
  await ready(page);
  const recent = page.getByRole("region", { name: "Done" });
  await expect(recent.getByRole("link", { name: "Pull request" })).toHaveAttribute("href", "https://github.com/x/juc/pull/9");
  await expect(recent.getByText("Hero text updated. Deploy is yours.")).toBeVisible();
});

test("Cancel on a queued task cancels it; on a running task it asks the PC to stop", async ({ page }) => {
  const { queuedId, runningId } = await seed();
  await page.goto("/code");
  await ready(page);
  await page.getByRole("button", { name: "Cancel Add a footer link" }).click();
  await expect(page.getByRole("region", { name: "Queue" }).getByText("Add a footer link")).toHaveCount(0);
  const res = await page.request.post(`/api/coding/${runningId}/cancel`, { headers });
  expect(res.status()).toBe(200);
  const db = sql();
  const [q] = await db`select status from coding_tasks where id = ${queuedId}`;
  const [r] = await db`select status, cancel_requested_at from coding_tasks where id = ${runningId}`;
  await db.end();
  expect(q!.status).toBe("cancelled");
  expect(r!.status).toBe("running");
  expect(r!.cancel_requested_at).not.toBeNull();
});

test("Home shows a failed task in the Coding tab of the inbox", async ({ page }) => {
  await seed();
  await page.goto("/");
  await ready(page);
  await page.getByRole("tab", { name: /Coding/ }).click();
  const card = page.getByTestId("coding-card").filter({ visible: true }).filter({ hasText: "Rework the menu" });
  await expect(card).toBeVisible();
  await expect(card.getByRole("link", { name: /Open Code/ })).toHaveAttribute("href", "/code");
});

test("the projects list edits a live URL", async ({ page }) => {
  const { pid } = await seed();
  await page.goto("/code?tab=projects");
  await ready(page);
  const projects = page.getByRole("region", { name: "Projects" });
  await projects.getByRole("button", { name: "Edit juc site" }).click();
  await projects.getByLabel("Live URL").fill("https://new.juc.example");
  await projects.getByRole("button", { name: "Save" }).click();
  await expect(projects.getByText("https://new.juc.example")).toBeVisible();
  const db = sql();
  const [row] = await db`select live_url from code_projects where id = ${pid}`;
  await db.end();
  expect(row!.live_url).toBe("https://new.juc.example");
});

test("a big task's Start card says what it is and has no Edit", async ({ page }) => {
  const { pid } = await seed();
  const db = sql();
  const [t] = await db`insert into coding_tasks (project_id, summary, size, status) values (${pid}, 'Add a blog section', 'big', 'waiting_start') returning id`;
  await db`insert into approvals (kind, payload, preview, reason) values ('coding_start', ${db.json({ taskId: t!.id })}, 'Add a blog section', 'Big coding task on juc site: press Approve to start')`;
  await db.end();
  await page.goto("/");
  await ready(page);
  // The failed task from seed() comes first in the inbox; the Start card is next.
  await page.getByRole("button", { name: "Next", exact: true }).click();
  const card = page.getByRole("article").filter({ hasText: "Add a blog section" });
  await expect(card.getByText("Start coding").first()).toBeVisible();
  await expect(card.getByRole("button", { name: "Edit" })).toHaveCount(0);
});

test("the Code page and its APIs need the owner", async ({ playwright }) => {
  const anon = await playwright.request.newContext({ baseURL: ORIGIN, storageState: { cookies: [], origins: [] } });
  const page = await anon.get("/code", { maxRedirects: 0 });
  expect([302, 303, 307, 308]).toContain(page.status());
  expect((await anon.post("/api/coding/1/cancel", { headers })).status()).toBe(401);
  expect((await anon.patch("/api/projects/1", { data: { liveUrl: "https://x.example" }, headers })).status()).toBe(401);
});

test("Retry puts a failed task back in the queue and the API refuses other states", async ({ page }) => {
  const { runningId } = await seed();
  const db = sql();
  const [failed] = await db`select id from coding_tasks where summary = 'Rework the menu'`;
  await page.goto("/code");
  await ready(page);
  await page.getByRole("button", { name: "Retry Rework the menu" }).click();
  await expect(page.getByRole("region", { name: "Queue" }).getByText("Rework the menu")).toBeVisible();
  const [row] = await db`select status, last_error, ended_at from coding_tasks where id = ${failed!.id}`;
  expect(row).toMatchObject({ status: "queued", last_error: null, ended_at: null });
  const res = await page.request.post(`/api/coding/${runningId}/retry`, { headers });
  expect(res.status()).toBe(409);
  await db.end();
});

test("a finished task with a pull request links to its changed files", async ({ page }) => {
  await seed();
  await page.goto("/code");
  await ready(page);
  await expect(page.getByRole("region", { name: "Done" }).getByRole("link", { name: "Files changed" })).toHaveAttribute("href", "https://github.com/x/juc/pull/9/files");
});
