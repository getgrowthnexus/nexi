import { describe, expect, it } from "vitest";
import { pushSubscriptions, settings } from "@nexi/db";
import { createTestDb } from "@nexi/db/testing";
import type { BridgeRequest } from "@nexi/shared";
import { BridgeOfflineError } from "./bridge-errors";
import { createNotifier, type PushSender } from "./notify";

async function setup(opts: { pushStatus?: number; bridgeOffline?: boolean; ownerChat?: string } = {}) {
  const db = await createTestDb();
  await db.insert(pushSubscriptions).values([
    { endpoint: "https://fcm.googleapis.com/fcm/send/a", keys: { p256dh: "p", auth: "a" } },
    { endpoint: "https://fcm.googleapis.com/fcm/send/b", keys: { p256dh: "p", auth: "a" } },
  ]);
  if (opts.ownerChat) await db.insert(settings).values({ key: "ownerWhatsappChatId", value: opts.ownerChat });
  const pushed: { endpoint: string; payload: string }[] = [];
  const sendPush: PushSender = async (sub, payload) => {
    pushed.push({ endpoint: sub.endpoint, payload });
    if (opts.pushStatus && sub.endpoint.endsWith("/a")) {
      const err = new Error("gone") as Error & { statusCode: number };
      err.statusCode = opts.pushStatus;
      throw err;
    }
  };
  const whatsapp: BridgeRequest[] = [];
  const notifier = createNotifier({
    db,
    sendPush,
    bridge: {
      request: async (r) => {
        if (opts.bridgeOffline) throw new BridgeOfflineError();
        whatsapp.push(r);
        return { ok: true };
      },
    },
  });
  return { db, notifier, pushed, whatsapp };
}

const event = { title: "Approval needed", body: "Ali Khan asks for a price", url: "/" };

describe("notify", () => {
  it("sends a web push to every subscription with title, body and url", async () => {
    const { notifier, pushed } = await setup();
    await notifier.notify(event);
    expect(pushed.map((p) => p.endpoint)).toEqual(["https://fcm.googleapis.com/fcm/send/a", "https://fcm.googleapis.com/fcm/send/b"]);
    expect(JSON.parse(pushed[0]!.payload)).toEqual(event);
  });

  it("a 410 response deletes that subscription and keeps the others", async () => {
    const { db, notifier } = await setup({ pushStatus: 410 });
    await notifier.notify(event);
    const left = await db.select().from(pushSubscriptions);
    expect(left.map((s) => s.endpoint)).toEqual(["https://fcm.googleapis.com/fcm/send/b"]);
  });

  it("M9: a saved endpoint that is not a browser push service is never called and is removed", async () => {
    const { db, notifier, pushed } = await setup();
    await db.insert(pushSubscriptions).values({ endpoint: "http://169.254.169.254/latest", keys: { p256dh: "p", auth: "a" } });
    await notifier.notify(event);
    expect(pushed.map((p) => p.endpoint)).not.toContain("http://169.254.169.254/latest");
    expect((await db.select().from(pushSubscriptions)).map((s) => s.endpoint)).not.toContain("http://169.254.169.254/latest");
  });

  it("a 404 response also deletes the subscription", async () => {
    const { db, notifier } = await setup({ pushStatus: 404 });
    await notifier.notify(event);
    expect(await db.select().from(pushSubscriptions)).toHaveLength(1);
  });

  it("urgent events also go to the owner's own WhatsApp chat", async () => {
    const { notifier, whatsapp } = await setup({ ownerChat: "923001112222@s.whatsapp.net" });
    await notifier.notify({ ...event, urgent: true });
    expect(whatsapp).toEqual([{ type: "wa.send", chatId: "923001112222@s.whatsapp.net", text: "Nexi: Approval needed\nAli Khan asks for a price" }]);
  });

  it("a wa.me link saved as the owner chat is sent as a plain number the connector can match", async () => {
    const { notifier, whatsapp } = await setup({ ownerChat: "https://wa.me/923001112222" });
    await notifier.notify({ ...event, urgent: true });
    expect(whatsapp[0]).toMatchObject({ type: "wa.send", chatId: "923001112222" });
  });

  it("non-urgent events do not send WhatsApp", async () => {
    const { notifier, whatsapp } = await setup({ ownerChat: "923001112222@s.whatsapp.net" });
    await notifier.notify(event);
    expect(whatsapp).toHaveLength(0);
  });

  it("a missing owner chat or an offline PC never breaks the push", async () => {
    const offline = await setup({ ownerChat: "923001112222@s.whatsapp.net", bridgeOffline: true });
    await expect(offline.notifier.notify({ ...event, urgent: true })).resolves.toBeUndefined();
    expect(offline.pushed).toHaveLength(2);
    const noChat = await setup();
    await expect(noChat.notifier.notify({ ...event, urgent: true })).resolves.toBeUndefined();
    expect(noChat.whatsapp).toHaveLength(0);
  });
});
