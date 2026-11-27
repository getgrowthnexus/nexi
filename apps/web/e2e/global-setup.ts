import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { E2E_DATABASE_URL } from "../playwright.config";
import { resetDb } from "./helpers";

/**
 * E2E runs in its own database (nexi_e2e) so it never touches the owner's local data.
 * Creates it on first run, applies migrations, then empties it.
 */
export default async function globalSetup() {
  const url = new URL(E2E_DATABASE_URL);
  const dbName = url.pathname.slice(1);
  if (!/^[a-z0-9_]+$/.test(dbName)) throw new Error(`unexpected E2E database name: ${dbName}`);
  const admin = postgres({ ...parse(url), database: "postgres", max: 1 });
  const [exists] = await admin`select 1 from pg_database where datname = ${dbName}`;
  if (!exists) await admin.unsafe(`create database ${dbName}`);
  await admin.end();

  const client = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
  await migrate(drizzle(client), { migrationsFolder: resolve(process.cwd(), "../../packages/db/drizzle") });
  await client.end();
  await resetDb();
}

function parse(u: URL) {
  return { host: u.hostname, port: Number(u.port || 5432), username: decodeURIComponent(u.username), password: decodeURIComponent(u.password) };
}
