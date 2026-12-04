import { expect, test } from "@playwright/test";
import { ready } from "./helpers";

test("a theme and a mode picked in Settings stay after a reload", async ({ page }) => {
  await page.goto("/settings");
  await ready(page);
  await page.getByRole("radio", { name: "Sky" }).click();
  await page.getByRole("radio", { name: "Light" }).click();
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "sky");
  await page.reload();
  await ready(page);
  await expect(html).toHaveAttribute("data-theme", "sky");
  await expect(html).not.toHaveClass(/dark/);
  await expect(page.getByRole("radio", { name: "Sky" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(html).toHaveClass(/dark/);
});
