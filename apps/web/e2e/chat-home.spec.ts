import { expect, test } from "@playwright/test";
import { ready, resetData, sql } from "./helpers";

test.beforeEach(async () => {
  await resetData();
});

test("attach a text file: Nexi gets the content, the chat shows a chip", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await page.getByLabel("Choose files").setInputFiles({ name: "notes.md", mimeType: "text/markdown", buffer: Buffer.from("# Logo\nGreen, minimal") });
  await expect(page.getByRole("list", { name: "Attached files" })).toContainText("notes.md");
  await page.getByLabel("Message to Nexi").filter({ visible: true }).fill("Ye dekho");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator("li", { hasText: "Ye dekho" }).filter({ visible: true }).last()).toContainText("notes.md");
  await expect(page.getByText("Green, minimal")).toHaveCount(0); // the file text is not shown in the chat

  const db = sql();
  const [row] = await db`select body from chat_messages where role = 'owner'`;
  await db.end();
  expect(row!.body).toContain("Ye dekho");
  expect(row!.body).toContain("[Attached file: notes.md]\n# Logo\nGreen, minimal");
});

test("binary and oversized files are refused with a message", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await page.getByLabel("Choose files").setInputFiles({ name: "big.txt", mimeType: "text/plain", buffer: Buffer.alloc(70_000, "a") });
  await expect(page.getByText("big.txt is too big")).toBeVisible();
  await page.getByLabel("Choose files").setInputFiles({ name: "pic.png", mimeType: "image/png", buffer: Buffer.from([0x89, 0x50, 0, 0, 0, 1, 2]) });
  await expect(page.getByText(/pic.png is not a text file/)).toBeVisible();
  await expect(page.getByRole("list", { name: "Attached files" })).toHaveCount(0);
});

test("the + menu starts a task for an agent, and the tone switch saves", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await page.getByRole("button", { name: "More" }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Video ideas from Mahi" }).click();
  await expect(page.getByLabel("Message to Nexi").filter({ visible: true })).toHaveValue(/^Mahi se ideas mangwao/);

  await page.getByRole("button", { name: /Nexi's tone: playful/ }).click();
  await expect(page.getByRole("button", { name: /Nexi's tone: professional/ })).toBeVisible();
  const db = sql();
  await expect.poll(async () => (await db`select value from settings where key = 'nexiTone'`)[0]?.value).toBe("professional");
  await db.end();
});

test("the decisions rail closes and opens again", async ({ page }) => {
  const db = sql();
  await db`insert into approvals (kind, payload, preview, reason) values ('client_reply', ${db.json({ text: "Ji zaroor" })}, 'Ji zaroor', 'Asks for a price')`;
  await db.end();
  await page.goto("/");
  await ready(page);
  await expect(page.getByRole("heading", { name: "Waiting for you" })).toBeVisible();
  await page.getByRole("button", { name: "Close decisions" }).click();
  await expect(page.getByRole("heading", { name: "Waiting for you" })).toBeHidden();
  await page.getByRole("button", { name: "1 decision" }).click();
  await expect(page.getByRole("heading", { name: "Waiting for you" })).toBeVisible();
});
