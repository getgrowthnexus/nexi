import { approvals, auditLog, invoices, messages, type Db } from "@nexi/db";
import type { BridgeRequest, BridgeResult } from "@nexi/shared";
import { and, asc, eq, isNull } from "drizzle-orm";

type Deps = { db: Db; bridge: { request: (r: BridgeRequest) => Promise<BridgeResult> } };

/** Runs approved actions exactly once. Phase 1 kinds: client_reply (WhatsApp send), invoice and payment (invoice status). */
export function createApprovalExecutor({ db, bridge }: Deps) {
  /** Claims the approval by setting executedAt; returns false when it is not ready or already claimed. */
  async function claim(id: number) {
    const rows = await db
      .update(approvals)
      .set({ executedAt: new Date() })
      .where(and(eq(approvals.id, id), eq(approvals.status, "approved"), isNull(approvals.executedAt)))
      .returning();
    return rows[0];
  }

  const release = (id: number) => db.update(approvals).set({ executedAt: null }).where(eq(approvals.id, id));

  return {
    async findReady(): Promise<number[]> {
      const rows = await db
        .select({ id: approvals.id })
        .from(approvals)
        .where(and(eq(approvals.status, "approved"), isNull(approvals.executedAt)))
        .orderBy(asc(approvals.decidedAt));
      return rows.map((r) => r.id);
    },

    async execute(id: number): Promise<void> {
      const a = await claim(id);
      if (!a) return;
      try {
        if (a.kind === "invoice" || a.kind === "payment") {
          const p = a.payload as { invoiceId: number; status: "draft" | "sent" | "paid" };
          await db.update(invoices).set({ status: p.status }).where(eq(invoices.id, p.invoiceId));
          await db.update(approvals).set({ status: "executed" }).where(eq(approvals.id, id));
          await db.insert(auditLog).values({ actor: "owner", action: `invoice.${p.status}`, target: String(p.invoiceId), details: { approval: id } });
          return;
        }
        if (a.kind !== "client_reply") throw new Error(`No executor for approval kind ${a.kind}`);
        const p = a.payload as { chatId: string; text: string; clientId: number; messageId?: number };
        const res = await bridge.request({ type: "wa.send", chatId: p.chatId, text: p.text });
        if (!res.ok) throw new Error(`WhatsApp send failed: ${res.error ?? "unknown error"}`);
        await db.insert(messages).values({
          clientId: p.clientId,
          waMessageId: `approval:${a.id}`,
          direction: "out",
          body: p.text,
          receivedAt: new Date(),
          handledAt: new Date(),
        });
        await db.update(approvals).set({ status: "executed" }).where(eq(approvals.id, id));
        await db.insert(auditLog).values({ actor: "whatsapp-client", action: "whatsapp.sent", target: String(id), details: { approval: true } });
      } catch (err) {
        await release(id);
        await db.insert(auditLog).values({
          actor: "whatsapp-client",
          action: "approval.execute_failed",
          target: String(id),
          details: { error: err instanceof Error ? err.message : String(err) },
        });
        throw err;
      }
    },
  };
}
