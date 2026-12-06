import { expect, test } from "@playwright/test";
import { ORIGIN, ready, resetData, sql } from "./helpers";

test.beforeEach(async () => {
  await resetData();
});

test("add a channel, ask Mahi for ideas, then a script; drop an idea", async ({ page }) => {
  await page.goto("/studio");
  await ready(page);
  const form = page.getByRole("form", { name: "New channel" });
  await form.getByLabel("Channel name").fill("Lost Empires");
  await form.getByLabel("What the channel is about").fill("Forgotten South Asian history");
  await form.getByRole("button", { name: "Save channel" }).click();
  await expect(page.getByRole("link", { name: "Lost Empires" })).toBeVisible();

  await page.getByLabel("Direction for Mahi").fill("more on 1857");
  await page.getByRole("button", { name: "Get 5 ideas" }).click();
  await expect(page.getByRole("heading", { name: "Mahi is finding ideas…" })).toBeVisible();
  const db = sql();
  const [req] = await db`select id, channel_id, note, status from yt_requests where kind = 'ideas'`;
  expect(req).toMatchObject({ note: "more on 1857", status: "pending" });

  // The orchestrator's part, done by hand: ideas arrive, the request is done.
  await db`insert into yt_ideas (channel_id, title, hook, why) values
    (${req!.channel_id}, 'The Rumour That Ended an Empire', 'One rumour set India on fire.', 'Mystery and stakes'),
    (${req!.channel_id}, 'The Lost Library of Nalanda', 'It burned for three months.', 'Big visual story')`;
  await db`update yt_requests set status = 'done' where id = ${req!.id}`;
  await expect(page.getByTestId("studio-idea")).toHaveCount(2, { timeout: 10_000 }); // the page refreshes itself

  await page.getByRole("button", { name: "Drop The Lost Library of Nalanda" }).click();
  await expect(page.getByTestId("studio-idea")).toHaveCount(1);
  await page.getByRole("button", { name: "Write script" }).click();
  await expect(page.getByTestId("studio-idea")).toContainText("Mahi is writing");
  const [idea] = await db`select id, status from yt_ideas where title = 'The Rumour That Ended an Empire'`;
  expect(idea!.status).toBe("scripting");
  const reqs = await db`select kind, idea_id from yt_requests where kind = 'script'`;
  expect(reqs).toHaveLength(1);

  const extras = { titleOptions: ["The Rumour"], description: "How one rumour set India on fire. #history", thumbnailIdeas: ["A cartridge, text: ONE RUMOUR"] };
  await db`update yt_ideas set status = 'scripted', script = ${"[0:00] HOOK\nIn 1857 a single rumour changed an empire.\nVISUAL: a dusty cartridge in a soldier's hand"}, extras = ${db.json(extras)} where id = ${idea!.id}`;
  await db.end();
  await page.getByRole("link", { name: /The Rumour That Ended an Empire/ }).click({ timeout: 10_000 });
  await expect(page.getByTestId("script")).toContainText("In 1857 a single rumour changed an empire.");
  await expect(page.getByTestId("script")).toContainText("VISUAL: a dusty cartridge");
  await expect(page.getByText("How one rumour set India on fire.")).toBeVisible();
});

test("a second script request for the same idea is refused, and Studio APIs need the owner", async ({ page, playwright }) => {
  const db = sql();
  const [c] = await db`insert into yt_channels (name, niche) values ('Lost Empires', 'history') returning id`;
  const [i] = await db`insert into yt_ideas (channel_id, title, hook, why) values (${c!.id}, 'T', 'h', 'w') returning id`;
  await db.end();
  const headers = { origin: ORIGIN };
  await page.goto("/studio");
  expect((await page.request.post("/api/studio/requests", { data: { kind: "script", ideaId: i!.id }, headers })).status()).toBe(200);
  expect((await page.request.post("/api/studio/requests", { data: { kind: "script", ideaId: i!.id }, headers })).status()).toBe(409);
  const anon = await playwright.request.newContext({ baseURL: ORIGIN, storageState: { cookies: [], origins: [] } });
  expect((await anon.post("/api/studio/channels", { data: { name: "x", niche: "xyz" }, headers })).status()).toBe(401);
});

test("Connect YouTube signs in on Google, links the channel by name and stores the login encrypted", async ({ page }) => {
  const db = sql();
  await db`insert into yt_channels (name, niche) values ('lost empires', 'history')`;
  await page.goto("/studio");
  await ready(page);
  await page.getByRole("link", { name: "Connect YouTube" }).click();
  await expect(page).toHaveURL(/\/studio\?yt=connected/);
  await expect(page.getByRole("status").filter({ hasText: "YouTube is connected" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Reconnect YouTube" })).toBeVisible();
  const channels = await db`select name, yt_channel_id, integration_id from yt_channels`;
  expect(channels).toHaveLength(1);
  expect(channels[0]).toMatchObject({ name: "lost empires", yt_channel_id: "UC-lost" });
  const [acc] = await db`select kind, secret_enc, last4 from integrations where id = ${channels[0]!.integration_id}`;
  expect(acc!.kind).toBe("youtube");
  expect(acc!.secret_enc).not.toContain("fake-refresh");
  expect(acc!.last4).toBe("0001");
  await db.end();
});

test("the callback refuses a sign-in this browser did not start", async ({ page }) => {
  await page.goto("/api/youtube/callback?code=x&state=forged");
  await expect(page).toHaveURL(/\/studio\?yt=expired/);
  const db = sql();
  expect(await db`select id from integrations where kind = 'youtube'`).toHaveLength(0);
  await db.end();
});

test("channel numbers show in Studio, and Mahi's comment reply is a card on Home", async ({ page }) => {
  const db = sql();
  const stats = { subscribers: 1200, views: 50000, videos: 12, period: { views: 3000, minutesWatched: 9000, subscribersGained: 40, subscribersLost: 2 }, recent: [{ id: "v1", title: "The Lost Library of Nalanda", publishedAt: "2026-12-01T00:00:00Z", views: 900, likes: 80, comments: 12 }] };
  const [c] = await db`insert into yt_channels (name, niche, yt_channel_id, stats, stats_at) values ('Lost Empires', 'history', 'UC1', ${db.json(stats)}, now()) returning id`;
  const [m] = await db`insert into yt_comments (channel_id, yt_comment_id, video_id, video_title, author, text, published_at, status) values (${c!.id}, 'c1', 'v1', 'The Lost Library of Nalanda', 'Ayesha', 'Part 2 kab?', now(), 'drafted') returning id`;
  await db`insert into approvals (kind, payload, preview, reason) values ('yt_comment_reply', ${db.json({ commentId: m!.id, channelId: c!.id, ytCommentId: "c1", text: "Jaldi aa raha hai!", author: "Ayesha" })}, 'Jaldi aa raha hai!', 'Ayesha on “The Lost Library of Nalanda”: Part 2 kab?')`;
  await db.end();
  await page.goto("/studio");
  const numbers = page.getByTestId("channel-numbers");
  await expect(numbers).toContainText("1,200");
  await expect(numbers).toContainText("+38");
  await expect(numbers).toContainText("150"); // 9000 minutes = 150 hours
  await expect(numbers).toContainText("The Lost Library of Nalanda");
  await expect(numbers).toContainText("1 comment reply waits for you on Home.");
  await page.goto("/");
  const card = page.getByTestId("approval-card").filter({ visible: true });
  await expect(card).toContainText("YouTube comment · Mahi's draft");
  await expect(card).toContainText("Ayesha");
  await expect(card).toContainText("Jaldi aa raha hai!");
  await expect(page.getByRole("tab", { name: /Replies 1/ })).toBeVisible();
});
