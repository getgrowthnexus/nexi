import { describe, expect, it } from "vitest";
import { approvals, clients, decideApproval, invoices, messages } from "@nexi/db";
import { createTestDb } from "@nexi/db/testing";
import type { BridgeRequest, BridgeResult } from "@nexi/shared";
import { eq } from "drizzle-orm";
import { BridgeOfflineError } from "./bridge-errors";
import { createApprovalExecutor } from "./execute-approval";

async function setup(send?: (r: BridgeRequest) => Promise<BridgeResult>) {
  const db = await createTestDb();
  const [c] = await db.insert(clients).values({ name: "Ali", whatsappJid: "92300@s.whatsapp.net" }).returning();
  const [a] = await db
    .insert(approvals)
    .values({
      kind: "client_reply",
      payload: { clientId: c!.id, chatId: "92300@s.whatsapp.net", text: "Price 50 dollars hogi." },
      preview: "Price 50 dollars hogi.",
      reason: "Asks for price",
    })
    .returning();
  const sent: BridgeRequest[] = [];
  const executor = createApprovalExecutor({
    db,
    bridge: { request: async (r) => (sent.push(r), send ? send(r) : { ok: true }) },
  });
  return { db, id: a!.id, sent, executor };
}

describe("approval decisions and execution", () => {
  it("second approve returns conflict and the action runs once", async () => {
    const { db, id, sent, executor } = await setup();
    expect(await decideApproval(db, id, { decision: "approve" })).toBe("ok");
    expect(await decideApproval(db, id, { decision: "approve" })).toBe("conflict");
    await executor.execute(id);
    await executor.execute(id);
    expect(sent).toHaveLength(1);
    const [row] = await db.select().from(approvals).where(eq(approvals.id, id));
    expect(row!.status).toBe("executed");
    expect(row!.executedAt).not.toBeNull();
  });

  it("edited text is what gets sent and stored", async () => {
    const { db, id, sent, executor } = await setup();
    await decideApproval(db, id, { decision: "approve", editedText: "Price 60 dollars hogi, 3 din mein." });
    await executor.execute(id);
    expect(sent[0]).toEqual({ type: "wa.send", chatId: "92300@s.whatsapp.net", text: "Price 60 dollars hogi, 3 din mein." });
    const out = await db.select().from(messages);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ direction: "out", body: "Price 60 dollars hogi, 3 din mein." });
  });

  it("reject sends nothing", async () => {
    const { db, id, sent, executor } = await setup();
    expect(await decideApproval(db, id, { decision: "reject" })).toBe("ok");
    await executor.execute(id);
    expect(sent).toHaveLength(0);
    const [row] = await db.select().from(approvals).where(eq(approvals.id, id));
    expect(row!.status).toBe("rejected");
  });

  it("unknown approval id is not_found", async () => {
    const { db } = await setup();
    expect(await decideApproval(db, 9999, { decision: "approve" })).toBe("not_found");
  });

  it("findReady lists approved, not yet executed approvals", async () => {
    const { db, id, executor } = await setup();
    expect(await executor.findReady()).toEqual([]);
    await decideApproval(db, id, { decision: "approve" });
    expect(await executor.findReady()).toEqual([id]);
    await executor.execute(id);
    expect(await executor.findReady()).toEqual([]);
  });

  it("PC offline: the claim is released so a later run can send it", async () => {
    let offline = true;
    const { db, id, sent, executor } = await setup(async () => {
      if (offline) throw new BridgeOfflineError();
      return { ok: true };
    });
    await decideApproval(db, id, { decision: "approve" });
    await expect(executor.execute(id)).rejects.toBeInstanceOf(BridgeOfflineError);
    offline = false;
    await executor.execute(id);
    expect(sent).toHaveLength(2);
    const [row] = await db.select().from(approvals).where(eq(approvals.id, id));
    expect(row!.status).toBe("executed");
  });

  it("an approved invoice change sets the invoice status and sends nothing", async () => {
    const { db, sent, executor } = await setup();
    const [c] = await db.select().from(clients);
    const [inv] = await db.insert(invoices).values({ clientId: c!.id, amount: "120.00" }).returning();
    const [a] = await db
      .insert(approvals)
      .values({ kind: "invoice", payload: { invoiceId: inv!.id, status: "sent", clientId: c!.id }, preview: "Mark invoice sent", reason: "Owner" })
      .returning();
    await decideApproval(db, a!.id, { decision: "approve" });
    await executor.execute(a!.id);
    const [after] = await db.select().from(invoices).where(eq(invoices.id, inv!.id));
    expect(after!.status).toBe("sent");
    expect(sent).toHaveLength(0);
  });

  it("an approved payment marks the invoice paid", async () => {
    const { db, executor } = await setup();
    const [c] = await db.select().from(clients);
    const [inv] = await db.insert(invoices).values({ clientId: c!.id, amount: "80.00", status: "sent" }).returning();
    const [a] = await db
      .insert(approvals)
      .values({ kind: "payment", payload: { invoiceId: inv!.id, status: "paid", clientId: c!.id }, preview: "Mark paid", reason: "Owner" })
      .returning();
    await decideApproval(db, a!.id, { decision: "approve" });
    await executor.execute(a!.id);
    const [after] = await db.select().from(invoices).where(eq(invoices.id, inv!.id));
    expect(after!.status).toBe("paid");
  });

  it("a failed send keeps the approval approved and records the error", async () => {
    const { db, id, executor } = await setup(async () => ({ ok: false, error: "kill switch on" }));
    await decideApproval(db, id, { decision: "approve" });
    await expect(executor.execute(id)).rejects.toThrow(/kill switch on/);
    const [row] = await db.select().from(approvals).where(eq(approvals.id, id));
    expect(row!.status).toBe("approved");
    expect(row!.executedAt).toBeNull();
  });
});
