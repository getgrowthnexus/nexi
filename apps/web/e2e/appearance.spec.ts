import { expect, test } from "@playwright/test";
import { ready } from "./helpers";

test("a mode picked in Settings stays after a reload, and an old accent preset is dropped", async ({ page }) => {
  // A browser that used Nexi before 2026-12-09 still has an accent preset saved.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("nexi-theme", "sky");
      sessionStorage.setItem("seeded", "1");
    }
  });
  await page.goto("/settings");
  await ready(page);
  const html = page.locator("html");
  await expect(html).not.toHaveAttribute("data-theme", /.+/);
  await expect(page.getByRole("radio", { name: "Sky" })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("nexi-theme"))).toBeNull();

  await page.getByRole("radio", { name: "Light" }).click();
  await page.reload();
  await ready(page);
  await expect(html).not.toHaveClass(/dark/);
  await expect(page.getByRole("radio", { name: "Light" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(html).toHaveClass(/dark/);
});
