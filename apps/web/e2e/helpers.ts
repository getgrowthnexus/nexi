import type { Page } from "@playwright/test";
import { TOTP } from "otpauth";
import postgres from "postgres";
import { E2E_DATABASE_URL } from "../playwright.config";

export const owner = { name: "Owner", email: "owner@example.com", password: "correct-horse-battery-1" };
export const ORIGIN = "http://localhost:3100";

export function sql() {
  return postgres(E2E_DATABASE_URL, { max: 1 });
}

/** Empties every table the E2E tests touch. */
export async function resetDb() {
  const db = sql();
  await db`truncate table two_factor, session, account, verification, "user", approvals, messages, tasks, invoices, deliverables, projects, clients, audit_log, settings, chat_messages, accounts_state cascade`;
  await db.end();
}

/** Creates the owner with TOTP through the auth API; the page's context keeps the signed-in cookies. */
export async function createOwnerAndLogin(page: Page) {
  const headers = { origin: ORIGIN };
  const up = await page.request.post("/api/auth/sign-up/email", { data: owner, headers });
  if (!up.ok()) throw new Error(`sign-up failed: ${up.status()} ${await up.text()}`);
  const en = await page.request.post("/api/auth/two-factor/enable", { data: { password: owner.password }, headers });
  if (!en.ok()) throw new Error(`2fa enable failed: ${en.status()} ${await en.text()}`);
  const { totpURI } = (await en.json()) as { totpURI: string };
  const secret = new URL(totpURI).searchParams.get("secret")!;
  const code = new TOTP({ secret, digits: 6, period: 30 }).generate();
  const ver = await page.request.post("/api/auth/two-factor/verify-totp", { data: { code }, headers });
  if (!ver.ok()) throw new Error(`2fa verify failed: ${ver.status()} ${await ver.text()}`);
}
