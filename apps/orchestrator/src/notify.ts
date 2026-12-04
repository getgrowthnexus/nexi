import { pushSubscriptions, settings, type Db } from "@nexi/db";
import { inQuietHours, isPushServiceEndpoint, normalizeOwnerChat, readQuietHours, type BridgeRequest, type BridgeResult } from "@nexi/shared";
import { eq } from "drizzle-orm";
import * as webpush from "web-push";

export type NotifyEvent = { title: string; body: string; url: string; urgent?: boolean };
export type PushTarget = { endpoint: string; keys: { p256dh: string; auth: string } };
export type PushSender = (sub: PushTarget, payload: string) => Promise<void>;

/** Web push with the VAPID keys from env; returns null when push is not configured. */
export function vapidSender(): PushSender | null {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return null;
  webpush.setVapidDetails(VAPID_SUBJECT || "mailto:owner@example.com", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  return async (sub, payload) => {
    await webpush.sendNotification(sub, payload, { TTL: 60 * 60 * 12 });
  };
}

/**
 * Tells the owner something happened: a phone push to every subscribed device, and for urgent
 * events a WhatsApp message to the owner's own chat. Notification failures never break the caller.
 */
export function createNotifier(deps: {
  db: Db;
  sendPush: PushSender | null;
  bridge: { request: (r: BridgeRequest) => Promise<BridgeResult> };
  /** Owner's timezone, for quiet hours. */
  tz?: () => Promise<string>;
  now?: () => Date;
}) {
  const { db } = deps;

  async function quietNow(): Promise<boolean> {
    const [row] = await db.select().from(settings).where(eq(settings.key, "quietHours"));
    const q = readQuietHours(row?.value);
    return q.on && inQuietHours(q, (deps.now ?? (() => new Date()))(), deps.tz ? await deps.tz() : "Asia/Karachi");
  }

  async function push(event: NotifyEvent) {
    if (!deps.sendPush) return;
    const subs = await db.select().from(pushSubscriptions);
    const payload = JSON.stringify({ title: event.title, body: event.body, url: event.url });
    for (const s of subs) {
      // M9: never POST to anything but a browser push service (rows saved before the check included).
      if (!isPushServiceEndpoint(s.endpoint)) {
        await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
        continue;
      }
      try {
        await deps.sendPush({ endpoint: s.endpoint, keys: s.keys }, payload);
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        // The browser unsubscribed or the subscription expired.
        if (status === 404 || status === 410) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
        else console.error("push failed", status ?? err);
      }
    }
  }

  async function whatsappOwner(event: NotifyEvent) {
    const [row] = await db.select().from(settings).where(eq(settings.key, "ownerWhatsappChatId"));
    const chatId = normalizeOwnerChat(row?.value);
    if (!chatId) return;
    try {
      const res = await deps.bridge.request({ type: "wa.send", chatId, text: `Nexi: ${event.title}\n${event.body}` });
      if (!res.ok) console.error("owner WhatsApp alert refused:", res.error);
    } catch (err) {
      console.error("owner WhatsApp alert failed:", err instanceof Error ? err.message : err);
    }
  }

  return {
    async notify(event: NotifyEvent): Promise<void> {
      // Quiet hours: urgent news still reaches the phone, nothing else, and no WhatsApp at all.
      const quiet = await quietNow().catch(() => false);
      if (quiet && !event.urgent) return;
      await push(event).catch((e) => console.error("push notify failed", e));
      if (event.urgent && !quiet) await whatsappOwner(event);
    },
  };
}
