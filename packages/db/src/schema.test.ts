import { describe, expect, it } from "vitest";
import { createTestDb } from "./testing";
import { clients, messages } from "./schema";

describe("schema", () => {
  it("messages.waMessageId is unique", async () => {
    const db = await createTestDb();
    const [c] = await db.insert(clients).values({ name: "Ali", whatsappJid: "92300@s.whatsapp.net" }).returning();
    const row = { clientId: c!.id, waMessageId: "WA-1", direction: "in" as const, body: "hi", receivedAt: new Date() };
    await db.insert(messages).values(row);
    await expect(db.insert(messages).values(row)).rejects.toThrow();
  });

  it("clients.whatsappJid is unique", async () => {
    const db = await createTestDb();
    await db.insert(clients).values({ name: "A", whatsappJid: "same" });
    await expect(db.insert(clients).values({ name: "B", whatsappJid: "same" })).rejects.toThrow();
  });
});
