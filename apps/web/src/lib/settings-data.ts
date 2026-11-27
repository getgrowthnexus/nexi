import "server-only";
import { getDb, settings } from "@nexi/db";
import { inArray } from "drizzle-orm";
import { putSetting } from "./home-data";

export const TIMEZONES = ["Asia/Karachi", "Asia/Dubai", "Asia/Riyadh", "Europe/London", "America/New_York", "UTC"] as const;
export const TONES = ["playful", "professional"] as const;
export type SettingsView = { timezone: string; ownerWhatsappChatId: string; nexiTone: (typeof TONES)[number] };

export async function getSettingsView(): Promise<SettingsView> {
  const rows = await getDb().select().from(settings).where(inArray(settings.key, ["timezone", "ownerWhatsappChatId", "nexiTone"]));
  const get = (k: string) => rows.find((r) => r.key === k)?.value as string | undefined;
  return {
    timezone: get("timezone") ?? "Asia/Karachi",
    ownerWhatsappChatId: get("ownerWhatsappChatId") ?? "",
    nexiTone: get("nexiTone") === "professional" ? "professional" : "playful",
  };
}

export async function saveSettings(v: SettingsView) {
  await putSetting("timezone", v.timezone);
  await putSetting("ownerWhatsappChatId", v.ownerWhatsappChatId);
  await putSetting("nexiTone", v.nexiTone);
}
