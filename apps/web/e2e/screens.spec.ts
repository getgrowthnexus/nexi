import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { test } from "@playwright/test";
import { createOwnerAndLogin } from "./helpers";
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
  await page.evaluate(() => localStorage.setItem("nexi-theme", "lime"));
  for (const scheme of ["dark", "light"] as const) {
    await page.evaluate((m) => localStorage.setItem("theme", m), scheme);
    await page.reload();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: out(`home-lime-${scheme}`) });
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
    localStorage.setItem("nexi-theme", "ink");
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
