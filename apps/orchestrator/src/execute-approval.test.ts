import { describe, expect, it } from "vitest";
import { approvals, auditLog, clients, codeProjects, codingTasks, decideApproval, invoices, messages, retryApproval, undoApproval } from "@nexi/db";
import { createTestDb } from "@nexi/db/testing";
import type { BridgeRequest, BridgeResult } from "@nexi/shared";
import { eq } from "drizzle-orm";
import { BridgeOfflineError } from "./bridge-errors";
import { createApprovalExecutor } from "./execute-approval";

async function setup(send?: (r: BridgeRequest) => Promise<BridgeResult>, onFailed?: (id: number) => void) {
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
    onFailed: async (failedId) => onFailed?.(failedId),
    undoMs: 0,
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
    expect(sent[0]).toEqual({ type: "wa.send", chatId: "92300@s.whatsapp.net", text: "Price 60 dollars hogi, 3 din mein.", key: "approval:" + id });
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
    const ready = await executor.findReady();
    expect(ready.map((r) => r.id)).toEqual([id]);
    expect(ready[0]!.key.startsWith(`approval:${id}:`)).toBe(true);
    await executor.execute(id);
    expect(await executor.findReady()).toEqual([]);
  });

  it("M5: a claim left behind by a crash is picked up again after 10 minutes, with the same send key", async () => {
    const { db, id, sent, executor } = await setup();
    await decideApproval(db, id, { decision: "approve" });
    // The orchestrator claimed it and died before finishing.
    await db.update(approvals).set({ executedAt: new Date(Date.now() - 2 * 60 * 1000) }).where(eq(approvals.id, id));
    expect(await executor.findReady()).toEqual([]);
    await executor.execute(id);
    expect(sent).toHaveLength(0);
    await db.update(approvals).set({ executedAt: new Date(Date.now() - 11 * 60 * 1000) }).where(eq(approvals.id, id));
    const ready = await executor.findReady();
    expect(ready.map((r) => r.id)).toEqual([id]);
    await executor.execute(id);
    expect(sent.map((r) => r.key)).toEqual([`approval:${id}`]);
    const [row] = await db.select().from(approvals).where(eq(approvals.id, id));
    expect(row!.status).toBe("executed");
    expect(await executor.findReady()).toEqual([]);
  });

  it("approving coding_start queues the task; rejecting cancels it", async () => {
    const { db, executor } = await setup();
    const [p] = await db.insert(codeProjects).values({ name: "juc site", kind: "repo", deployTarget: "vps" }).returning();
    const [t1, t2] = await db
      .insert(codingTasks)
      .values([
        { projectId: p!.id, summary: "Add blog", size: "big", status: "waiting_start" },
        { projectId: p!.id, summary: "Redo nav", size: "big", status: "waiting_start" },
      ])
      .returning();
    const [a1, a2] = await db
      .insert(approvals)
      .values([
        { kind: "coding_start", payload: { taskId: t1!.id }, preview: "Add blog", reason: "Big coding task" },
        { kind: "coding_start", payload: { taskId: t2!.id }, preview: "Redo nav", reason: "Big coding task" },
      ])
      .returning();
    await decideApproval(db, a1!.id, { decision: "approve" });
    await executor.execute(a1!.id);
    await decideApproval(db, a2!.id, { decision: "reject" });
    const rows = await db.select().from(codingTasks);
    expect(rows.find((r) => r.id === t1!.id)!.status).toBe("queued");
    expect(rows.find((r) => r.id === t2!.id)!.status).toBe("cancelled");
    const [done] = await db.select().from(approvals).where(eq(approvals.id, a1!.id));
    expect(done!.status).toBe("executed");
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

  it("I1: a refused send marks the approval failed with the reason, tells the owner, and is not retried silently", async () => {
    const failed: number[] = [];
    const { db, id, sent, executor } = await setup(async () => ({ ok: false, error: "kill switch on" }), (n) => void failed.push(n));
    await decideApproval(db, id, { decision: "approve" });
    await executor.execute(id); // no throw: nothing for the queue to retry
    await executor.execute(id);
    const [row] = await db.select().from(approvals).where(eq(approvals.id, id));
    expect(row).toMatchObject({ status: "failed", executedAt: null });
    expect(row!.lastError).toMatch(/kill switch on/);
    expect(sent).toHaveLength(1);
    expect(failed).toEqual([id]);
    expect(await executor.findReady()).toEqual([]);
  });

  it("I1: the owner can retry a failed approval, and it gets a new queue key", async () => {
    let refuse = true;
    const { db, id, sent, executor } = await setup(async () => (refuse ? { ok: false, error: "kill switch on" } : { ok: true }));
    await decideApproval(db, id, { decision: "approve" });
    const firstKey = (await executor.findReady())[0]!.key;
    await executor.execute(id);
    refuse = false;
    await new Promise((r) => setTimeout(r, 5));
    expect(await retryApproval(db, id)).toBe("ok");
    expect(await retryApproval(db, id)).toBe("conflict");
    const ready = await executor.findReady();
    expect(ready[0]!.key).not.toBe(firstKey);
    await executor.execute(id);
    expect(sent).toHaveLength(2);
    const [row] = await db.select().from(approvals).where(eq(approvals.id, id));
    expect(row!.status).toBe("executed");
  });

  it("I2: each send carries the approval's key so the PC sends it once even after a timeout retry", async () => {
    const { db, id, sent, executor } = await setup();
    await decideApproval(db, id, { decision: "approve" });
    await executor.execute(id);
    expect(sent[0]).toMatchObject({ key: "approval:" + id });
  });

  it("Undo: an approval waits out the window, can be taken back, and is never sent", async () => {
    const { db, id, sent } = await setup();
    let t = new Date("2026-12-05T10:00:00Z");
    const executor = createApprovalExecutor({ db, bridge: { request: async (r) => (sent.push(r), { ok: true }) }, undoMs: 10_000, now: () => t });
    await db.update(approvals).set({ status: "approved", decidedAt: new Date("2026-12-05T09:59:55Z") }).where(eq(approvals.id, id));
    expect(await executor.findReady()).toEqual([]); // 5 s ago: still inside the window
    await executor.execute(id);
    expect(sent).toHaveLength(0);
    expect(await undoApproval(db, id, t)).toBe("ok");
    const [row] = await db.select().from(approvals).where(eq(approvals.id, id));
    expect(row!.status).toBe("pending");
    expect(row!.decidedAt).toBeNull();
    const audit = await db.select().from(auditLog).where(eq(auditLog.action, "approval.undone"));
    expect(audit).toHaveLength(1);
    // Approved again: after the window it runs once.
    await db.update(approvals).set({ status: "approved", decidedAt: new Date("2026-12-05T09:59:55Z") }).where(eq(approvals.id, id));
    t = new Date("2026-12-05T10:00:06Z");
    expect((await executor.findReady()).map((r) => r.id)).toEqual([id]);
    await executor.execute(id);
    expect(sent).toHaveLength(1);
  });

  it("Undo is refused once the window is over or the send has started", async () => {
    const { db, id } = await setup();
    await db.update(approvals).set({ status: "approved", decidedAt: new Date("2026-12-05T09:59:00Z") }).where(eq(approvals.id, id));
    expect(await undoApproval(db, id, new Date("2026-12-05T10:00:00Z"))).toBe("too_late");
    await db.update(approvals).set({ decidedAt: new Date("2026-12-05T09:59:58Z"), executedAt: new Date() }).where(eq(approvals.id, id));
    expect(await undoApproval(db, id, new Date("2026-12-05T10:00:00Z"))).toBe("too_late");
    expect(await undoApproval(db, 9999, new Date())).toBe("not_found");
  });
  it("an approved website lead welcome is sent on WhatsApp once and logged on the order", async () => {
    const { db, sent, executor } = await setup();
    const [a] = await db
      .insert(approvals)
      .values({
        kind: "lead_welcome",
        payload: { orderId: 7, chatId: "923001234567@s.whatsapp.net", text: "Hi Ali, thank you.", author: "Ali" },
        preview: "Hi Ali, thank you.",
        reason: "New website enquiry",
      })
      .returning();
    await decideApproval(db, a!.id, { decision: "approve", editedText: "Hi Ali, thanks a lot." });
    await executor.execute(a!.id);
    await executor.execute(a!.id);
    expect(sent).toEqual([{ type: "wa.send", chatId: "923001234567@s.whatsapp.net", text: "Hi Ali, thanks a lot.", key: `approval:${a!.id}` }]);
    const [row] = await db.select().from(approvals).where(eq(approvals.id, a!.id));
    expect(row!.status).toBe("executed");
    const log = await db.select().from(auditLog);
    expect(log.some((l) => l.action === "order.welcome_sent" && l.target === "7")).toBe(true);
  });
});
