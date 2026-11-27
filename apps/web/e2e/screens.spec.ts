import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { test } from "@playwright/test";
import { createOwnerAndLogin } from "./helpers";
import { E2E_DATABASE_URL } from "../playwright.config";

// Design review screenshots, not assertions. Run with: SCREENS=1 pnpm test:e2e e2e/screens.spec.ts
test.skip(!process.env.SCREENS, "screenshots only on demand");

const seed = resolve(process.cwd(), "../../scripts/seed-demo.mjs");
const out = (name: string) => `test-results/screens/${name}.png`;

test("capture main screens", async ({ page }) => {
  execFileSync(process.execPath, [seed], { env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL }, stdio: "ignore" });
  await createOwnerAndLogin(page);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.goto("/");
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
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/settings");
  await page.getByRole("button", { name: /Timezone/ }).click();
  await page.keyboard.type("asia");
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("settings-dropdown") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: out("home-mobile"), fullPage: true });
});
