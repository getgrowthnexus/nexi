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
