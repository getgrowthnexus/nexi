import postgres from "postgres";
import { E2E_DATABASE_URL } from "../playwright.config";

/** Start every E2E run from an empty owner/session state. */
export default async function globalSetup() {
  const sql = postgres(E2E_DATABASE_URL, { max: 1 });
  await sql`truncate table two_factor, session, account, verification, "user" cascade`;
  await sql.end();
}
