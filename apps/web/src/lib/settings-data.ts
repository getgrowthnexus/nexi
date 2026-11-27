import "server-only";
import { getDb, settings } from "@nexi/db";
import { normalizeOwnerChat } from "@nexi/shared";
import { inArray } from "drizzle-orm";
import { putSetting } from "./home-data";

export const TONES = ["playful", "professional"] as const;
export type SettingsView = {
  timezone: string;
  ownerWhatsappChatId: string;
  nexiTone: (typeof TONES)[number];
  /** Off by default: every client reply waits for the owner. */
  autoReplies: boolean;
};

export async function getSettingsView(): Promise<SettingsView> {
  const rows = await getDb().select().from(settings).where(inArray(settings.key, ["timezone", "ownerWhatsappChatId", "nexiTone", "autoReplies"]));
  const raw = (k: string) => rows.find((r) => r.key === k)?.value;
  const get = (k: string) => raw(k) as string | undefined;
  return {
    timezone: get("timezone") ?? "Asia/Karachi",
    ownerWhatsappChatId: normalizeOwnerChat(raw("ownerWhatsappChatId")),
    nexiTone: get("nexiTone") === "professional" ? "professional" : "playful",
    autoReplies: raw("autoReplies") === true,
  };
}

export async function saveSettings(v: SettingsView) {
  await putSetting("timezone", v.timezone);
  await putSetting("ownerWhatsappChatId", normalizeOwnerChat(v.ownerWhatsappChatId));
  await putSetting("nexiTone", v.nexiTone);
  await putSetting("autoReplies", v.autoReplies);
}
