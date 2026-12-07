import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { test } from "@playwright/test";
import { withAttachments } from "@nexi/shared";
import { createOwnerAndLogin, sql } from "./helpers";
import { E2E_DATABASE_URL } from "../playwright.config";

// Note: cacheComponents keeps hidden copies of earlier renders in the DOM; specs match visible elements.
// Design review screenshots, not assertions. Run with: SCREENS=1 pnpm test:e2e e2e/screens.spec.ts
test.skip(!process.env.SCREENS, "screenshots only on demand");

const seed = resolve(process.cwd(), "../../scripts/seed-demo.mjs");
const out = (name: string) => `../../.superpowers/screens/${name}.png`; // outside test-results, which Playwright wipes

test("capture main screens", async ({ page }) => {
  test.setTimeout(180_000);
  execFileSync(process.execPath, [seed], { env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL }, stdio: "ignore" });
  // The demo seed wipes accounts too, so sign in as a fresh owner.
  await page.context().clearCookies();
  await createOwnerAndLogin(page);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.goto("/");
    await page.evaluate((m) => localStorage.setItem("theme", m), scheme); // next-themes' saved mode
    await page.reload();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: out(`home-${scheme}`), fullPage: true });
    await page.goto("/clients");
    await page.getByRole("link", { name: /Ali Khan/ }).click();
    await page.waitForURL(/\/clients\/\d+$/);
    await page.waitForTimeout(800);
    await page.screenshot({ path: out(`client-${scheme}`), fullPage: true });
    await page.goto("/calendar");
    await page.waitForTimeout(800);
    await page.screenshot({ path: out(`calendar-${scheme}`), fullPage: true });
    await page.goto("/code");
    await page.waitForTimeout(800);
    await page.screenshot({ path: out(`code-${scheme}`), fullPage: true });
  }
  // Another theme, both modes, and the picker itself.
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("nexi-theme", "sky"));
  for (const scheme of ["dark", "light"] as const) {
    await page.evaluate((m) => localStorage.setItem("theme", m), scheme);
    await page.reload();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: out(`home-sky-${scheme}`) });
  }
  await page.goto("/settings");
  await page.waitForTimeout(800);
  await page.screenshot({ path: out("settings-appearance") });
  await page.goto("/activity");
  await page.waitForTimeout(800);
  await page.screenshot({ path: out("activity") });
  await page.keyboard.press("Control+k");
  await page.keyboard.type("ali");
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("command-box") });
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    localStorage.setItem("nexi-theme", "saffron");
    localStorage.setItem("theme", "light");
  });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/settings");
  await page.getByRole("button", { name: /Timezone/ }).click();
  await page.keyboard.type("asia");
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("settings-dropdown") });
  await page.goto("/");
  await page.waitForTimeout(800);
  await page.route(/_rsc=/, async (r) => {
    await new Promise((res) => setTimeout(res, 2500));
    await r.continue().catch(() => {}); // the route may be gone by the time the delay ends
  });
  await page.getByRole("link", { name: "Clients" }).first().click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: out("skeleton-clients") });
  await page.unroute(/_rsc=/);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: out("home-1024") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: out("home-mobile"), fullPage: true });
});

test("capture sprint screens (undo, live team, impact, client health)", async ({ page }) => {
  test.setTimeout(120_000);
  execFileSync(process.execPath, [seed], { env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL }, stdio: "ignore" });
  await page.context().clearCookies();
  await createOwnerAndLogin(page);
  const db = sql();
  await db`insert into agent_runs (agent, account, status) values ('whatsapp-client', 'general', 'running'), ('reply-writer', 'general', 'running')`;
  for (let i = 0; i < 14; i++) await db`insert into audit_log (actor, action, target) values ('whatsapp-client', 'whatsapp.analyzed', ${String(i)})`;
  for (let i = 0; i < 9; i++) await db`insert into audit_log (actor, action, target) values ('reply-writer', 'whatsapp.reply_drafted', ${String(i)})`;
  await db`insert into audit_log (actor, action, target) values ('coding', 'coding.done', '1'), ('whatsapp-client', 'whatsapp.sent', '1')`;
  await db.end();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.reload();
  await page.waitForTimeout(1500);
  const approve = page.getByTestId("approval-card").filter({ visible: true }).getByRole("button", { name: "Approve" });
  if (await approve.count()) {
    await approve.first().click();
    await page.waitForTimeout(1800);
  }
  await page.screenshot({ path: out("sprint-home-undo") });
  await page.goto("/activity");
  await page.waitForTimeout(1000);
  await page.screenshot({ path: out("sprint-activity-impact") });
  await page.goto("/clients");
  await page.waitForTimeout(1000);
  await page.screenshot({ path: out("sprint-clients-health") });
});

test("capture Studio screens", async ({ page }) => {
  test.setTimeout(90_000);
  const db = sql();
  await db`truncate table yt_requests, yt_ideas, yt_channels cascade`;
  const [c] = await db`insert into yt_channels (name, niche, audience, style, language) values ('Lost Empires', 'Forgotten South Asian history', '18-35, curious', 'Calm documentary narration, 12-15 min', 'English') returning id`;
  await db`insert into yt_channels (name, niche) values ('AI Shorts', 'AI tools in 60 seconds')`;
  await db`insert into yt_ideas (channel_id, title, hook, why) values
    (${c!.id}, 'The Lost Library of Nalanda', 'It burned for three months, and took a civilisation''s memory with it.', 'Huge visual story, strong search interest, open questions'),
    (${c!.id}, 'The Woman Who Ruled Delhi', 'In 1236 a woman took the throne of Delhi. It cost her everything.', 'Under-told story, strong character, clear conflict')`;
  const script = "[0:00] HOOK\nIn 1857 a single rumour changed an empire.\nVISUAL: a dusty cartridge in a soldier's hand, low light\nNo one could prove it. Everyone believed it.\n[0:45] PART 1 - THE CARTRIDGE\nThe new Enfield rifle came with a problem nobody in London saw coming.\nVISUAL: archival map of the Bengal Army cantonments";
  const extras = { titleOptions: ["The Rumour That Ended an Empire", "1857: One Rumour, One Empire", "How a Cartridge Started a War"], description: "In 1857 one rumour set northern India on fire.\n\n#history #1857 #documentary", thumbnailIdeas: ["A cartridge in close-up, red light, text: ONE RUMOUR", "A sepoy's silhouette before a burning fort, text: 1857"] };
  const [s] = await db`insert into yt_ideas (channel_id, title, hook, why, status, script, extras) values (${c!.id}, 'The Rumour That Ended an Empire', 'One rumour set India on fire.', 'Mystery and stakes', 'scripted', ${script}, ${db.json(extras)}) returning id`;
  await db.end();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto("/studio");
  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.reload();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: out("studio"), fullPage: true });
  await page.goto(`/studio/${s!.id}`);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: out("studio-script"), fullPage: true });
});

test("capture the chat Home", async ({ page }) => {
  test.setTimeout(120_000);
  execFileSync(process.execPath, [seed], { env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL }, stdio: "ignore" });
  await page.context().clearCookies();
  await createOwnerAndLogin(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.reload();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: out("chat-home") });
  await page.getByRole("button", { name: "More" }).filter({ visible: true }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("chat-plus-menu") });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Team" }).filter({ visible: true }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("chat-team") });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Close decisions" }).filter({ visible: true }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("chat-rail-closed") });
  const db = sql();
  await db`truncate table chat_messages`;
  await db.end();
  await page.reload();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: out("chat-empty") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: out("chat-mobile") });
  const db2 = sql();
  const file = withAttachments("", [{ name: "logo-brief.md", content: "# Logo brief\nMinimal, green, Urdu wordmark" }]);
  await db2`insert into chat_messages (role, body) values
    ('owner', ${"Ali ke logo ka brief dekho, price kya bataun?" + file}),
    ('manager', 'Brief parh liya boss. Minimal green wordmark ke liye USD 120 se 150 theek rahega. Dona ka draft Approve kar dein to main Ali ko bhej deti hoon.'),
    ('owner', 'Mahi se Lost Empires ke liye 5 ideas mangwao'),
    ('manager', 'Ho gaya. Mahi Lost Empires ke 5 naye ideas likh rahi hai, Studio mein aa jayenge.')`;
  await db2.end();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: out("chat-conversation") });
});
