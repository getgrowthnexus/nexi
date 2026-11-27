import { resetDb } from "./helpers";

/** Start every E2E run from an empty database. Specs that need a clean state call resetDb() too. */
export default async function globalSetup() {
  await resetDb();
}
