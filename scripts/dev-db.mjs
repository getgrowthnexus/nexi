// Local Postgres 17 for dev and E2E (no Docker needed). Data lives in ./pgdata-dev (git-ignored).
// Usage: pnpm db:dev   → postgres://postgres:postgres@127.0.0.1:5433/nexi (DEV_DB_PORT picks another port)
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";

const databaseDir = new URL("../pgdata-dev", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const port = Number(process.env.DEV_DB_PORT || 5433);
const pg = new EmbeddedPostgres({ databaseDir, port, user: "postgres", password: "postgres", persistent: true,
  postgresFlags: ["-c", "listen_addresses=127.0.0.1,::1"],
  // UTF-8 so Urdu text can be stored (Windows would otherwise default to WIN1252).
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
});

if (!existsSync(databaseDir)) await pg.initialise();
await pg.start();
// App data lives in a UTF-8 database called "nexi", whatever the cluster default is.
const client = pg.getPgClient();
await client.connect();
const { rowCount } = await client.query("select 1 from pg_database where datname = 'nexi'");
if (!rowCount) await client.query("create database nexi template template0 encoding 'UTF8' lc_collate 'C' lc_ctype 'C'");
await client.end();
console.log(`Postgres 17 listening: postgres://postgres:postgres@127.0.0.1:${port}/nexi (Ctrl+C to stop)`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
