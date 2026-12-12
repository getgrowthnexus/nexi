import { describe, expect, it } from "vitest";
import { createTestDb } from "./testing";
import { approvals, auditLog, clients, orders } from "./schema";
import { IntakeSchema, createOrderFromIntake, leadWhatsAppChat, leadWelcomeText, linkOrderClient, listOrders, setOrderStage } from "./orders";

describe("website intake", () => {
  it("needs a name and an email or phone", () => {
    expect(IntakeSchema.safeParse({ name: "Ali" }).success).toBe(false);
    expect(IntakeSchema.safeParse({ name: "Ali", email: "not-an-email" }).success).toBe(false);
    expect(IntakeSchema.safeParse({ name: "Ali", phone: "+92 300 1234567" }).success).toBe(true);
    expect(IntakeSchema.safeParse({ name: " ", email: "a@b.co" }).success).toBe(false);
  });

  it("saves a submission as an inquiry from the website", async () => {
    const db = await createTestDb();
    const input = IntakeSchema.parse({ name: "Ali", email: "ali@example.com", service: "Business website", budget: "450", message: "Need 5 pages" });
    const r = await createOrderFromIntake(db, input);
    expect(r.created).toBe(true);
    const [o] = await db.select().from(orders);
    expect(o).toMatchObject({ stage: "inquiry", source: "website", title: "Business website for Ali", price: "450.00", currency: "USD", contactEmail: "ali@example.com" });
    const log = await db.select().from(auditLog);
    expect(log.some((l) => l.action === "order.received" && l.target === String(r.id))).toBe(true);
  });

  it("a resent submission with the same ref does not make a second order", async () => {
    const db = await createTestDb();
    const input = IntakeSchema.parse({ name: "Sara", phone: "+923001234567", ref: "form-77" });
    const a = await createOrderFromIntake(db, input);
    const b = await createOrderFromIntake(db, input);
    expect(b).toEqual({ id: a.id, created: false });
    expect(await db.select().from(orders)).toHaveLength(1);
  });

  it("titles a plain lead and a plain order differently", async () => {
    const db = await createTestDb();
    await createOrderFromIntake(db, IntakeSchema.parse({ name: "A", phone: "+923000000001" }));
    await createOrderFromIntake(db, IntakeSchema.parse({ name: "B", phone: "+923000000002", kind: "order" }));
    const titles = (await db.select().from(orders)).map((o) => o.title).sort();
    expect(titles).toEqual(["Enquiry from A", "Order from B"]);
  });
});

describe("order board", () => {
  it("moves an order between stages and reports a missing one", async () => {
    const db = await createTestDb();
    const { id } = await createOrderFromIntake(db, IntakeSchema.parse({ name: "A", email: "a@example.com" }));
    expect(await setOrderStage(db, id, "quoted")).toBe("ok");
    expect((await db.select().from(orders))[0]!.stage).toBe("quoted");
    expect(await setOrderStage(db, 999, "quoted")).toBe("not_found");
  });

  it("links an order to an existing client only", async () => {
    const db = await createTestDb();
    const [c] = await db.insert(clients).values({ name: "Derion" }).returning();
    const { id } = await createOrderFromIntake(db, IntakeSchema.parse({ name: "Derion", email: "d@example.com" }));
    expect(await linkOrderClient(db, id, 999)).toBe("no_client");
    expect(await linkOrderClient(db, id, c!.id)).toBe("ok");
    const [row] = await listOrders(db);
    expect(row).toMatchObject({ id, clientId: c!.id, clientName: "Derion" });
    expect(await linkOrderClient(db, id, null)).toBe("ok");
    expect((await listOrders(db))[0]!.clientName).toBeNull();
  });
});

describe("WhatsApp welcome for a new website lead", () => {
  it("turns an international number into a chat id and refuses numbers without a country code", () => {
    expect(leadWhatsAppChat("+92 300 1234567")).toBe("923001234567@s.whatsapp.net");
    expect(leadWhatsAppChat("0044 7700 900123")).toBe("447700900123@s.whatsapp.net");
    expect(leadWhatsAppChat("+44 (0)20 7946 0958")).toBe("442079460958@s.whatsapp.net");
    expect(leadWhatsAppChat("923001234567")).toBe("923001234567@s.whatsapp.net");
    expect(leadWhatsAppChat("0300 1234567")).toBeNull();
    expect(leadWhatsAppChat("1234567")).toBeNull();
    expect(leadWhatsAppChat(undefined)).toBeNull();
  });

  it("greets the lead by first name and names the service", () => {
    expect(leadWelcomeText("Ali Khan", "Business website")).toMatch(/^Hi Ali, thank you for contacting Growth Nexus about Business website\./);
    expect(leadWelcomeText("Sara")).toMatch(/^Hi Sara, thank you for contacting Growth Nexus\./);
  });

  it("a new lead with a WhatsApp number gets one welcome card waiting for approval", async () => {
    const db = await createTestDb();
    const input = IntakeSchema.parse({ name: "Ali Khan", phone: "+92 300 1234567", service: "Shopify store", ref: "w-1" });
    const r = await createOrderFromIntake(db, input);
    await createOrderFromIntake(db, input);
    const cards = await db.select().from(approvals);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ kind: "lead_welcome", status: "pending" });
    expect(cards[0]!.payload).toMatchObject({ orderId: r.id, chatId: "923001234567@s.whatsapp.net", author: "Ali Khan" });
    expect(cards[0]!.preview).toBe((cards[0]!.payload as { text: string }).text);
  });

  it("no card for an email-only lead or a local number", async () => {
    const db = await createTestDb();
    await createOrderFromIntake(db, IntakeSchema.parse({ name: "A", email: "a@example.com" }));
    await createOrderFromIntake(db, IntakeSchema.parse({ name: "B", phone: "0300 1234567" }));
    expect(await db.select().from(approvals)).toHaveLength(0);
  });
});
