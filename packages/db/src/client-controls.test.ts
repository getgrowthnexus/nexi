import { describe, expect, it } from "vitest";
import { createTestDb } from "./testing";
import { approvals, clients, messages } from "./schema";
import { automationPaused, rejectPendingApprovalsForClient, setMonitorOnly, setSnooze } from "./client-controls";

const NOW = new Date("2026-12-05T10:00:00Z");

async function twoClients() {
  const db = await createTestDb();
  const [a] = await db.insert(clients).values({ name: "A", whatsappJid: "a@s.whatsapp.net" }).returning();
  const [b] = await db.insert(clients).values({ name: "B", whatsappJid: "b@s.whatsapp.net" }).returning();
  return { db, a: a!, b: b! };
}

describe("client automation controls", () => {
  it("monitor only is saved on that client only", async () => {
    const { db, a, b } = await twoClients();
    expect(await setMonitorOnly(db, a.id, true)).toBe("ok");
    const rows = await db.select().from(clients);
    expect(rows.find((r) => r.id === a.id)!.monitorOnly).toBe(true);
    expect(rows.find((r) => r.id === b.id)!.monitorOnly).toBe(false);
    expect(await setMonitorOnly(db, 999, true)).toBe("not_found");
    await setMonitorOnly(db, a.id, false);
    expect((await db.select().from(clients)).every((r) => !r.monitorOnly)).toBe(true);
  });

  it("a snooze stores its end time and expires by itself", async () => {
    const { db, a, b } = await twoClients();
    expect(await setSnooze(db, a.id, 60, NOW)).toBe("ok");
    const rows = await db.select().from(clients);
    const ra = rows.find((r) => r.id === a.id)!;
    const rb = rows.find((r) => r.id === b.id)!;
    expect(ra.snoozedUntil!.toISOString()).toBe("2026-12-05T11:00:00.000Z");
    expect(rb.snoozedUntil).toBeNull();
    expect(automationPaused(ra, new Date("2026-12-05T10:59:59Z"))).toBe(true);
    expect(automationPaused(ra, new Date("2026-12-05T11:00:00Z"))).toBe(false);
    expect(automationPaused(rb, NOW)).toBe(false);
  });

  it("a snooze can be ended early and bad durations are refused", async () => {
    const { db, a } = await twoClients();
    await setSnooze(db, a.id, 30, NOW);
    expect(await setSnooze(db, a.id, null, NOW)).toBe("ok");
    expect((await db.select().from(clients)).find((r) => r.id === a.id)!.snoozedUntil).toBeNull();
    expect(await setSnooze(db, a.id, 0, NOW)).toBe("bad_duration");
    expect(await setSnooze(db, a.id, 1.5, NOW)).toBe("bad_duration");
    expect(await setSnooze(db, a.id, 60 * 24 * 365, NOW)).toBe("bad_duration");
    expect(await setSnooze(db, 999, 30, NOW)).toBe("not_found");
  });

  it("reject all rejects only this client's pending cards and keeps every row", async () => {
    const { db, a, b } = await twoClients();
    const card = (clientId: number | null, status: "pending" | "approved" = "pending", kind = "client_reply") => ({
      kind,
      payload: clientId === null ? {} : { clientId, chatId: "x", text: "hi" },
      preview: "p",
      reason: "r",
      status,
    });
    await db.insert(approvals).values([
      card(a.id),
      card(a.id, "pending", "payment"),
      card(a.id, "approved"),
      card(b.id),
      card(a.id + b.id * 10), // a different id that merely contains similar digits
      card(null, "pending", "coding_start"),
    ]);
    const before = await db.select().from(approvals);
    expect(await rejectPendingApprovalsForClient(db, a.id)).toEqual({ rejected: 2 });
    const after = await db.select().from(approvals);
    expect(after).toHaveLength(before.length);
    const byClient = (id: number) => after.filter((r) => (r.payload as { clientId?: number }).clientId === id);
    expect(byClient(a.id).map((r) => r.status).sort()).toEqual(["approved", "rejected", "rejected"]);
    expect(byClient(b.id).map((r) => r.status)).toEqual(["pending"]);
    expect(after.filter((r) => r.kind === "coding_start")[0]!.status).toBe("pending");
    expect(after.filter((r) => r.status === "pending")).toHaveLength(3);
    expect(await rejectPendingApprovalsForClient(db, a.id)).toEqual({ rejected: 0 });
  });

  it("reject all does not touch messages", async () => {
    const { db, a } = await twoClients();
    await db.insert(messages).values({ clientId: a.id, waMessageId: "W1", direction: "in", body: "hi", receivedAt: NOW });
    await rejectPendingApprovalsForClient(db, a.id);
    expect(await db.select().from(messages)).toHaveLength(1);
  });
});
