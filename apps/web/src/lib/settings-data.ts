import "server-only";
import { getDb, settings } from "@nexi/db";
import { normalizeOwnerChat, readQuietHours, type QuietHours } from "@nexi/shared";
import { inArray } from "drizzle-orm";
import { putSetting } from "./home-data";

export const TONES = ["playful", "professional"] as const;
export type SettingsView = {
  timezone: string;
  ownerWhatsappChatId: string;
  nexiTone: (typeof TONES)[number];
  /** Off by default: every client reply waits for the owner. */
  autoReplies: boolean;
  /** Nights without WhatsApp alerts or ordinary phone alerts. */
  quietHours: QuietHours;
};

export async function getSettingsView(): Promise<SettingsView> {
  const rows = await getDb().select().from(settings).where(inArray(settings.key, ["timezone", "ownerWhatsappChatId", "nexiTone", "autoReplies", "quietHours"]));
  const raw = (k: string) => rows.find((r) => r.key === k)?.value;
  const get = (k: string) => raw(k) as string | undefined;
  return {
    timezone: get("timezone") ?? "Asia/Karachi",
    ownerWhatsappChatId: normalizeOwnerChat(raw("ownerWhatsappChatId")),
    nexiTone: get("nexiTone") === "professional" ? "professional" : "playful",
    autoReplies: raw("autoReplies") === true,
    quietHours: readQuietHours(raw("quietHours")),
  };
}

export async function saveSettings(v: Omit<SettingsView, "quietHours"> & { quietHours?: QuietHours }) {
  if (v.quietHours) await putSetting("quietHours", v.quietHours);
  await putSetting("timezone", v.timezone);
  await putSetting("ownerWhatsappChatId", normalizeOwnerChat(v.ownerWhatsappChatId));
  await putSetting("nexiTone", v.nexiTone);
  await putSetting("autoReplies", v.autoReplies);
}
