// Local Postgres 17 for dev and E2E (no Docker needed). Data lives in ./pgdata-dev (git-ignored).
// Usage: pnpm db:dev   → postgres://postgres:postgres@127.0.0.1:5433/postgres
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";

const databaseDir = new URL("../pgdata-dev", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const pg = new EmbeddedPostgres({ databaseDir, port: 5433, user: "postgres", password: "postgres", persistent: true,
  postgresFlags: ["-c", "listen_addresses=127.0.0.1,::1"],
});

if (!existsSync(databaseDir)) await pg.initialise();
await pg.start();
console.log("Postgres 17 listening on 127.0.0.1:5433 (Ctrl+C to stop)");

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
