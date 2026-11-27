/**
 * The WhatsApp connector matches a chat id ("…@s.whatsapp.net"), a phone number (digits only) or a
 * contact name, but not a wa.me link or "00" prefixes. Turn what the owner pastes into one of those.
 */
export function normalizeOwnerChat(raw: unknown): string {
  // A digits-only value can come back from the jsonb settings column as a number.
  if (typeof raw === "number" && Number.isFinite(raw)) return String(raw);
  if (typeof raw !== "string") return "";
  const v = raw.trim();
  if (!v || v.includes("@")) return v;
  const link = v.match(/wa\.me\/\+?(\d{6,})/i);
  if (link) return link[1]!;
  if (/^[\d\s+\-()]+$/.test(v)) {
    const digits = v.replace(/\D/g, "");
    return digits.startsWith("00") ? digits.slice(2) : digits;
  }
  return v;
}

/** True when a WhatsApp chat id ("923001234567@s.whatsapp.net") is the owner's chat, however it was typed. */
export function isOwnerChat(chatId: string, ownerRaw: unknown): boolean {
  const owner = normalizeOwnerChat(ownerRaw);
  if (!owner) return false;
  if (owner.includes("@")) return chatId === owner;
  return /^\d+$/.test(owner) && chatId.split("@")[0] === owner;
}
