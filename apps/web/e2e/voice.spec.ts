import { expect, test } from "@playwright/test";
import { createOwnerAndLogin, ORIGIN, resetDb, sql } from "./helpers";
import { FAKE_ELEVENLABS_PORT } from "./fake-elevenlabs";

const headers = { origin: ORIGIN };
const ttsCalls = async () => ((await (await fetch(`http://127.0.0.1:${FAKE_ELEVENLABS_PORT}/__calls`)).json()) as { tts: number }).tts;

test.beforeEach(async ({ page }) => {
  await resetDb();
  await createOwnerAndLogin(page);
});

test("speaks a line as audio, and a replay comes from the cache without another paid call", async ({ page }) => {
  const line = `Salam boss, aaj ka brief tayyar hai ${Date.now()}`;
  const before = await ttsCalls();
  const first = await page.request.post("/api/voice/speak", { data: { agent: "manager", text: line }, headers });
  expect(first.status()).toBe(200);
  expect(first.headers()["content-type"]).toBe("audio/mpeg");
  expect(first.headers()["x-nexi-cache"]).toBe("miss");
  const again = await page.request.post("/api/voice/speak", { data: { agent: "manager", text: line }, headers });
  expect(again.headers()["x-nexi-cache"]).toBe("hit");
  expect((await ttsCalls()) - before).toBe(1);
});

test("the monthly cap refuses a line before anything is spent", async ({ page }) => {
  const db = sql();
  await db`insert into settings (key, value) values ('voiceMonthlyCharCap', ${db.json(10)})`;
  await db.end();
  const before = await ttsCalls();
  const res = await page.request.post("/api/voice/speak", { data: { agent: "manager", text: `This line is longer than ten ${Date.now()}` }, headers });
  expect(res.status()).toBe(402);
  expect(await res.json()).toMatchObject({ error: "cap", cap: 10 });
  expect(await ttsCalls()).toBe(before);
});

test("status reports the key, usage and the female voices on the account", async ({ page }) => {
  const res = await page.request.get("/api/voice/status");
  expect(await res.json()).toMatchObject({
    hasKey: true,
    cap: 50000,
    quality: "standard",
    voices: [{ id: "voice-a", name: "Soft Aleena" }, { id: "voice-b", name: "Calm Rida" }],
  });
});

test("voice API refuses requests without a session", async ({ request }) => {
  const res = await request.post("/api/voice/speak", { data: { agent: "manager", text: "hi" }, headers });
  expect(res.status()).toBe(401);
});

test("Listen on the brief asks for Nexi's voice", async ({ page }) => {
  const db = sql();
  const brief = { text: "Aaj 2 approvals baqi hain.", createdAt: new Date().toISOString(), since: new Date(0).toISOString(), pending: 2 };
  await db`insert into settings (key, value) values ('latestBrief', ${db.json(brief)})`;
  await db.end();
  await page.goto("/");
  const req = page.waitForRequest((r) => r.url().endsWith("/api/voice/speak") && r.method() === "POST");
  await page.getByRole("button", { name: "Listen to the brief" }).click();
  expect((await req).postDataJSON()).toMatchObject({ agent: "manager", text: "Aaj 2 approvals baqi hain." });
});

test("each Nexi chat reply has its own listen button", async ({ page }) => {
  const db = sql();
  await db`insert into chat_messages (role, body, answered_at) values ('owner', 'kya haal hai?', now())`;
  await db`insert into chat_messages (role, body) values ('manager', 'Bilkul theek, boss.')`;
  await db.end();
  await page.goto("/");
  const req = page.waitForRequest((r) => r.url().endsWith("/api/voice/speak"));
  await page.getByRole("button", { name: "Listen to Nexi's reply" }).click();
  expect((await req).postDataJSON()).toMatchObject({ agent: "manager", text: "Bilkul theek, boss." });
});

test("Settings lets the owner pick each agent's voice, quality, cap and auto-read", async ({ page }) => {
  await page.goto("/settings");
  const voices = page.getByRole("region", { name: "Voices" });
  await voices.getByRole("button", { name: /Nexi's voice/ }).click();
  await page.getByRole("option", { name: /Calm Rida/ }).click();
  await voices.getByText("Premium", { exact: true }).click();
  await voices.getByLabel("Monthly limit (characters)").fill("20000");
  await voices.getByLabel("Read Nexi's new replies aloud").check();
  await voices.getByRole("button", { name: "Save voices" }).click();
  await expect(voices.getByText("Saved")).toBeVisible();
  const db = sql();
  const rows = await db`select key, value from settings where key in ('agentVoices','voiceQuality','voiceMonthlyCharCap','voiceAutoRead') order by key`;
  await db.end();
  expect(Object.fromEntries(rows.map((r) => [r.key, r.value]))).toEqual({
    agentVoices: { manager: "voice-b" },
    voiceAutoRead: true,
    voiceMonthlyCharCap: 20000,
    voiceQuality: "premium",
  });
});

test("voice settings reject a cap below zero or an unknown agent", async ({ page }) => {
  const bad = await page.request.post("/api/voice/settings", {
    data: { agentVoices: { hacker: "x" }, quality: "standard", cap: -5, autoRead: false },
    headers,
  });
  expect(bad.status()).toBe(400);
});
