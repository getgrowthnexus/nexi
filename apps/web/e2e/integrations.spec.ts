import { expect, test } from "@playwright/test";
import { ORIGIN, ready, resetData, sql } from "./helpers";

const headers = { origin: ORIGIN };
const TOKEN = "good-github-token-9f3abcd";

test.beforeEach(async () => {
  await resetData();
});

test("owner adds a GitHub token and only the last 4 characters come back", async ({ page }) => {
  const add = await page.request.post("/api/integrations", { data: { kind: "github", label: "Main GitHub", token: TOKEN }, headers });
  expect(add.status()).toBe(200);
  const list = await page.request.get("/api/integrations");
  const text = await list.text();
  expect(text).not.toContain(TOKEN);
  const { accounts } = JSON.parse(text);
  expect(accounts).toEqual([expect.objectContaining({ kind: "github", label: "Main GitHub", login: "nexi-tester", last4: "abcd" })]);
  const db = sql();
  const [row] = await db`select secret_enc from integrations`;
  expect(String(row!.secret_enc)).not.toContain(TOKEN);
  await db.end();
});

test("a token the provider rejects is not saved", async ({ page }) => {
  const res = await page.request.post("/api/integrations", { data: { kind: "github", label: "Bad", token: "bad-token-123456" }, headers });
  expect(res.status()).toBe(400);
  expect(await res.json()).toEqual({ error: "token_rejected" });
  expect((await (await page.request.get("/api/integrations")).json()).accounts).toEqual([]);
});

test("Vercel and Netlify tokens are checked and saved too", async ({ page }) => {
  for (const kind of ["vercel", "netlify"]) {
    const res = await page.request.post("/api/integrations", { data: { kind, label: kind, token: `good-${kind}-token-0000` }, headers });
    expect(res.status(), kind).toBe(200);
  }
  const { accounts } = await (await page.request.get("/api/integrations")).json();
  expect(accounts.map((a: { login: string }) => a.login).sort()).toEqual(["netlify-tester", "vercel-tester"]);
});

test("an account a project uses cannot be removed", async ({ page }) => {
  await page.request.post("/api/integrations", { data: { kind: "github", label: "Main", token: TOKEN }, headers });
  const db = sql();
  const [acc] = await db`select id from integrations`;
  await db`insert into code_projects (name, kind, github_account_id, repo) values ('juc site', 'repo', ${acc!.id}, 'x/juc')`;
  await db.end();
  const res = await page.request.delete(`/api/integrations/${acc!.id}`, { headers });
  expect(res.status()).toBe(409);
});

test("Settings shows connected accounts and remove asks first", async ({ page }) => {
  await page.goto("/settings");
  await ready(page);
  const region = page.getByRole("region", { name: "Connected accounts" });
  await region.getByLabel("Label").fill("Main GitHub");
  await region.getByLabel("Token").fill(TOKEN);
  await region.getByRole("button", { name: "Add account" }).click();
  await expect(region.getByText("Main GitHub")).toBeVisible();
  await expect(region.getByText("…abcd")).toBeVisible();
  await region.getByRole("button", { name: "Remove Main GitHub" }).click();
  await region.getByRole("button", { name: "Yes, remove" }).click();
  await expect(region.getByText("Main GitHub")).toHaveCount(0);
});

test("without a session the accounts API answers 401", async ({ playwright }) => {
  const anon = await playwright.request.newContext({ baseURL: ORIGIN, storageState: { cookies: [], origins: [] } });
  expect((await anon.get("/api/integrations")).status()).toBe(401);
  expect((await anon.post("/api/integrations", { data: { kind: "github", label: "x", token: TOKEN }, headers })).status()).toBe(401);
});
