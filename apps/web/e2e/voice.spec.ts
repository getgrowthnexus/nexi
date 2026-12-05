import { expect, test } from "@playwright/test";
import { ORIGIN, ready, resetData, sql } from "./helpers";
import { FAKE_ELEVENLABS_PORT } from "./fake-elevenlabs";

const headers = { origin: ORIGIN };
const ttsCalls = async () => ((await (await fetch(`http://127.0.0.1:${FAKE_ELEVENLABS_PORT}/__calls`)).json()) as { tts: number }).tts;

test.beforeEach(async ({ page }) => {
  await resetData();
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
    cap: 7000,
    quality: "standard",
    voices: [{ id: "voice-a", name: "Soft Aleena" }, { id: "voice-b", name: "Calm Rida" }],
  });
});

test("voice API refuses requests without a session", async ({ playwright }) => {
  const anon = await playwright.request.newContext({ baseURL: ORIGIN, storageState: { cookies: [], origins: [] } });
  const res = await anon.post("/api/voice/speak", { data: { agent: "manager", text: "hi" }, headers });
  expect(res.status()).toBe(401);
});

test("Listen on the brief asks for Nexi's voice", async ({ page }) => {
  const db = sql();
  const brief = { text: "Aaj 2 approvals baqi hain.", createdAt: new Date().toISOString(), since: new Date(0).toISOString(), pending: 2 };
  await db`insert into settings (key, value) values ('latestBrief', ${db.json(brief)})`;
  await db.end();
  await page.goto("/");
  await ready(page);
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
  await ready(page);
  const req = page.waitForRequest((r) => r.url().endsWith("/api/voice/speak"));
  await page.getByRole("button", { name: "Listen to Nexi's reply" }).click();
  expect((await req).postDataJSON()).toMatchObject({ agent: "manager", text: "Bilkul theek, boss." });
});

test("Settings lets the owner pick each agent's voice, quality, cap and auto-read", async ({ page }) => {
  await page.goto("/settings");
  await ready(page);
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

test("the morning meeting plays each agent in turn and shows the transcript", async ({ page }) => {
  const db = sql();
  const meeting = {
    createdAt: new Date().toISOString(),
    segments: [
      { agent: "manager", text: "Good morning boss, meeting shuru karti hoon." },
      { agent: "whatsapp-client", text: "Ali Khan ne logo ka price poocha hai.", speech: "علی خان نے لوگو کی قیمت پوچھی ہے۔" },
      { agent: "manager", text: "Bas, ek faisla aap ka chahiye." },
    ],
  };
  await db`insert into settings (key, value) values ('latestMeeting', ${db.json(meeting)})`;
  await db.end();
  await page.goto("/");
  await ready(page);

  const spoken: { agent: string; text: string }[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/voice/speak")) spoken.push(r.postDataJSON());
  });
  await page.getByRole("button", { name: "Start meeting" }).click();
  const dialog = page.getByRole("dialog", { name: "Morning meeting" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Meeting finished")).toBeVisible({ timeout: 15_000 });
  expect(spoken.map((s) => s.agent)).toEqual(["manager", "whatsapp-client", "manager"]);
  // The Roman Urdu text is what gets spoken, even when a script line is stored.
  expect(spoken[1]).toMatchObject({ text: "Ali Khan ne logo ka price poocha hai." });
  expect(spoken[1]).not.toHaveProperty("speech");
  await expect(dialog.getByText("Ali Khan ne logo ka price poocha hai.")).toBeVisible();
  await dialog.getByRole("button", { name: "Ask Nexi" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("Message to Nexi").filter({ visible: true })).toBeFocused();
});

test("an automatically chosen voice is saved, so adding voices later never changes who sounds like whom", async ({ page }) => {
  await page.request.post("/api/voice/speak", { data: { agent: "guide", text: `Betsy bol rahi hai ${Date.now()}` }, headers });
  const db = sql();
  const [row] = await db`select value from settings where key = 'agentVoices'`;
  await db.end();
  expect(row?.value).toMatchObject({ guide: expect.any(String) });
});
