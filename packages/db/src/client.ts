import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = ReturnType<typeof drizzle<typeof schema>>;

let cached: Db | undefined;

/** Production/dev database from DATABASE_URL (Postgres 17). */
export function getDb(): Db {
  if (!cached) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    // The local PGlite dev server cannot interleave queries from several connections; set
    // DATABASE_POOL_MAX=1 there. Real Postgres uses the default pool.
    const max = Number(process.env.DATABASE_POOL_MAX) || 10;
    cached = drizzle(postgres(url, { max }), { schema });
  }
  return cached;
}
