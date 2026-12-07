import { tmpdir } from "node:os";
import { join } from "node:path";
import type { APIRequestContext, Page } from "@playwright/test";
import { TOTP } from "otpauth";
import postgres from "postgres";
import { E2E_DATABASE_URL, E2E_SETUP_TOKEN } from "../playwright.config";

export const owner = { name: "Owner", email: "owner@example.com", password: "correct-horse-battery-1" };
export const ORIGIN = "http://localhost:3100";

export function sql() {
  return postgres(E2E_DATABASE_URL, { max: 1 });
}

/** Waits until React has attached event handlers, so clicks are not lost. */
export async function ready(page: Page) {
  await page.waitForFunction(() => document.documentElement.dataset.hydrated === "true");
}

/** Saved owner login, created once per run in global-setup and reused by every non-auth test. */
export const OWNER_STATE = join(tmpdir(), "nexi-e2e-owner.json");

const DATA_TABLES = `yt_comments, yt_requests, yt_ideas, yt_channels, coding_events, coding_tasks, code_projects, integrations, approvals, messages, tasks, invoices, deliverables, projects, clients, audit_log, settings, chat_messages, accounts_state, job_keys, agent_runs`;

/** Empties the app data but keeps the owner account and its session. */
export async function resetData() {
  const db = sql();
  await db.unsafe(`truncate table ${DATA_TABLES} cascade`);
  await db.end();
}

/** Empties everything, including the owner account (auth tests and global setup only). */
export async function resetDb() {
  const db = sql();
  await db`truncate table two_factor, session, account, verification, "user", approvals, messages, tasks, invoices, deliverables, projects, clients, audit_log, settings, chat_messages, accounts_state cascade`;
  await db.end();
}

/** Creates the owner with TOTP through the auth API; the page's context keeps the signed-in cookies. */
export async function createOwnerAndLogin(page: Page) {
  await createOwner(page.request);
}

export async function createOwner(api: APIRequestContext) {
  const headers = { origin: ORIGIN };
  const up = await api.post("/api/auth/sign-up/email", { data: owner, headers: { ...headers, "x-nexi-setup-token": E2E_SETUP_TOKEN } });
  if (!up.ok()) throw new Error(`sign-up failed: ${up.status()} ${await up.text()}`);
  const en = await api.post("/api/auth/two-factor/enable", { data: { password: owner.password }, headers });
  if (!en.ok()) throw new Error(`2fa enable failed: ${en.status()} ${await en.text()}`);
  const { totpURI } = (await en.json()) as { totpURI: string };
  const secret = new URL(totpURI).searchParams.get("secret")!;
  const code = new TOTP({ secret, digits: 6, period: 30 }).generate();
  const ver = await api.post("/api/auth/two-factor/verify-totp", { data: { code }, headers });
  if (!ver.ok()) throw new Error(`2fa verify failed: ${ver.status()} ${await ver.text()}`);
}

/** The team switches and usage live in the top bar's team sheet; opens it. */
export async function openTeam(page: Page) {
  await page.getByRole("banner").getByRole("button", { name: "Team", exact: true }).click();
  await page.getByRole("dialog", { name: "Your team" }).waitFor();
}
