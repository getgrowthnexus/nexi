import "server-only";
import { cache } from "react";
import { getDb, settings } from "@nexi/db";
import { eq } from "drizzle-orm";
import { isValidTimeZone } from "./timezones";

export const DEFAULT_TZ = "Asia/Karachi";

/** The owner's timezone from Settings (once per request); an unknown value falls back to Karachi. */
export const ownerTimezone = cache(async (): Promise<string> => {
  const [row] = await getDb()
    .select()
    .from(settings)
    .where(eq(settings.key, "timezone"));
  const tz = typeof row?.value === "string" ? row.value : "";
  return tz && isValidTimeZone(tz) ? tz : DEFAULT_TZ;
});
