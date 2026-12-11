import { describe, expect, it } from "vitest";
import { createTestDb } from "./testing";
import { auditLog, clients, orders } from "./schema";
import { IntakeSchema, createOrderFromIntake, linkOrderClient, listOrders, setOrderStage } from "./orders";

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
