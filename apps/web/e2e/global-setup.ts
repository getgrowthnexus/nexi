import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { E2E_DATABASE_URL, E2E_VOICE_CACHE } from "../playwright.config";
import { rm } from "node:fs/promises";
import { request } from "@playwright/test";
import { createOwner, OWNER_STATE, resetDb } from "./helpers";
import { startFakeElevenLabs } from "./fake-elevenlabs";

/**
 * E2E runs in its own database (nexi_e2e) so it never touches the owner's local data.
 * Creates it on first run, applies migrations, then empties it.
 */
export default async function globalSetup() {
  const url = new URL(E2E_DATABASE_URL);
  const dbName = url.pathname.slice(1);
  if (!/^[a-z0-9_]+$/.test(dbName)) throw new Error(`unexpected E2E database name: ${dbName}`);
  const admin = postgres({ ...parse(url), database: "postgres", max: 1 });
  const [existing] = await admin`select pg_encoding_to_char(encoding) as enc from pg_database where datname = ${dbName}`;
  if (existing && existing.enc !== "UTF8") await admin.unsafe(`drop database ${dbName} with (force)`);
  if (!existing || existing.enc !== "UTF8") {
    // UTF-8 so Urdu text works, as on the VPS.
    await admin.unsafe(`create database ${dbName} template template0 encoding 'UTF8' lc_collate 'C' lc_ctype 'C'`);
  }
  await admin.end();

  const client = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
  await migrate(drizzle(client), { migrationsFolder: resolve(process.cwd(), "../../packages/db/drizzle") });
  await client.end();
  await resetDb();

  await rm(E2E_VOICE_CACHE, { recursive: true, force: true });
  const fake = await startFakeElevenLabs();

  // One owner for the whole run; auth limits sign-ups, so tests reuse this login.
  const api = await request.newContext({ baseURL: "http://localhost:3100" });
  await createOwner(api);
  await api.storageState({ path: OWNER_STATE });
  await api.dispose();
  return async () => {
    await new Promise<void>((r) => fake.close(() => r()));
  };
}

function parse(u: URL) {
  return { host: u.hostname, port: Number(u.port || 5432), username: decodeURIComponent(u.username), password: decodeURIComponent(u.password) };
}
