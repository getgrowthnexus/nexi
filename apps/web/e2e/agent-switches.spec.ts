import { expect, test } from "@playwright/test";
import { openTeam, ORIGIN, ready, resetData, sql } from "./helpers";

const switches = async () => {
  const db = sql();
  const [row] = await db`select value from settings where key = 'agentSwitches'`;
  await db.end();
  return (row?.value ?? {}) as Record<string, { until: string | null }>;
};

test.beforeEach(async () => {
  await resetData();
});

test("turning Dona off asks for how long, saves it and shows when she is back", async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 800 });
  await page.goto("/");
  await ready(page);
  await openTeam(page);
  await page.getByRole("switch", { name: "Dona on or off" }).click();
  await page.getByRole("button", { name: "24 hours" }).click();
  await expect(page.getByRole("switch", { name: "Dona on or off" })).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText(/Off until/)).toBeVisible();
  const s = await switches();
  expect(s.dona?.until).toBeTruthy();
  expect(Date.parse(s.dona!.until!) - Date.now()).toBeGreaterThan(23 * 3600_000);

  await page.getByRole("switch", { name: "Dona on or off" }).click();
  await expect(page.getByRole("switch", { name: "Dona on or off" })).toHaveAttribute("aria-checked", "true");
  expect((await switches()).dona).toBeUndefined();
});

test("pause all stops every agent until resumed, and the state survives a reload", async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 800 });
  await page.goto("/");
  await ready(page);
  await openTeam(page);
  await page.getByRole("button", { name: "Pause all" }).click();
  await page.getByRole("button", { name: "Until I turn it on" }).click();
  await expect(page.getByTestId("paused-banner").filter({ visible: true })).toContainText("Everything is paused");
  await page.reload();
  await ready(page);
  await openTeam(page);
  for (const name of ["Zen", "Dona", "Alice", "Daily brief"]) {
    await expect(page.getByRole("switch", { name: `${name} on or off` })).toHaveAttribute("aria-checked", "false");
  }
  await page.getByRole("button", { name: "Resume all" }).click();
  await expect(page.getByTestId("paused-banner").filter({ visible: true })).toHaveCount(0);
  expect(await switches()).toEqual({});
});

test("the switch API needs the owner and refuses bad durations", async ({ page, playwright }) => {
  const anon = await playwright.request.newContext({ baseURL: ORIGIN, storageState: { cookies: [], origins: [] } });
  expect((await anon.post("/api/agents/switch", { data: { target: "zen", off: false }, headers: { origin: ORIGIN } })).status()).toBe(401);
  const bad = await page.request.post("/api/agents/switch", { data: { target: "zen", off: true, minutes: 0 }, headers: { origin: ORIGIN } });
  expect(bad.status()).toBe(400);
});

test("quiet hours are saved from Settings", async ({ page }) => {
  await page.goto("/settings");
  await ready(page);
  await page.getByText("No WhatsApp or ordinary alerts at night").filter({ visible: true }).click();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Saved")).toBeVisible();
  const db = sql();
  const [row] = await db`select value from settings where key = 'quietHours'`;
  await db.end();
  expect(row!.value).toEqual({ on: true, from: 23, to: 8 });
});

test("Home shows usage per Claude login and the voice budget", async ({ page }) => {
  const db = sql();
  await db`insert into agent_runs (agent, account, status) values ('manager', 'general', 'ok'), ('manager', 'general', 'ok')`;
  await db.end();
  await page.setViewportSize({ width: 1360, height: 800 });
  await page.goto("/");
  await ready(page);
  await openTeam(page);
  const meter = page.getByTestId("usage-meter").filter({ visible: true });
  await expect(meter).toContainText("Main login");
  await expect(meter).toContainText("2 runs in 5 h");
  await expect(meter).toContainText("Voice this month");
});

test("the team panel shows what an agent is doing right now", async ({ page }) => {
  await resetData();
  const db = sql();
  await db`insert into agent_runs (agent, account, status) values ('whatsapp-client', 'general', 'running')`;
  await db.end();
  await page.goto("/activity");
  await ready(page);
  await openTeam(page);
  await expect(page.getByTestId("team-state-zen").filter({ visible: true }).first()).toContainText("Reading a message");
});
