import { approvals, auditLog, invoices, messages, ytComments, type Db } from "@nexi/db";
import { startApprovedTask } from "./pipelines/coding-intake";
import { UNDO_MS, type BridgeRequest, type BridgeResult } from "@nexi/shared";
import { and, asc, eq, isNull, lt, lte, or } from "drizzle-orm";
import { BridgeOfflineError } from "./bridge-errors";

type Deps = {
  db: Db;
  bridge: { request: (r: BridgeRequest) => Promise<BridgeResult> };
  /** Called when an approved action could not be done; the card shows on Home with a Retry button. */
  onFailed?: (approvalId: number) => Promise<void>;
  /** Posts a YouTube comment reply (from youtube-sync). */
  youtube?: { reply: (channelId: number, ytCommentId: string, text: string) => Promise<void> };
  /** The Undo window: an approval runs only this long after the decision (tests pass 0). */
  undoMs?: number;
  now?: () => Date;
};

/**
 * M5: a claim older than this belongs to a run that died (a send waits 60s at most), so it may be
 * taken again. The send key stays `approval:<id>`, so the PC still sends the message only once.
 */
export const STALE_CLAIM_MS = 10 * 60 * 1000;

const unclaimedOrStale = () =>
  or(isNull(approvals.executedAt), lt(approvals.executedAt, new Date(Date.now() - STALE_CLAIM_MS)));

/** Runs approved actions exactly once. Kinds: client_reply and lead_welcome (WhatsApp send), invoice and payment (invoice status), coding_start, yt_comment_reply. */
export function createApprovalExecutor({ db, bridge, onFailed, youtube, undoMs = UNDO_MS, now = () => new Date() }: Deps) {
  /** Decided long enough ago that Undo is no longer possible. */
  const pastUndo = () => lte(approvals.decidedAt, new Date(now().getTime() - undoMs));

  /** Claims the approval by setting executedAt; returns undefined when it is not ready or already claimed. */
  async function claim(id: number) {
    const rows = await db
      .update(approvals)
      .set({ executedAt: new Date() })
      .where(and(eq(approvals.id, id), eq(approvals.status, "approved"), pastUndo(), unclaimedOrStale()))
      .returning();
    return rows[0];
  }

  const release = (id: number) => db.update(approvals).set({ executedAt: null }).where(eq(approvals.id, id));

  async function markFailed(id: number, error: string) {
    await db.update(approvals).set({ status: "failed", executedAt: null, lastError: error.slice(0, 500) }).where(eq(approvals.id, id));
    await db.insert(auditLog).values({ actor: "whatsapp-client", action: "approval.execute_failed", target: String(id), details: { error } });
    await onFailed?.(id).catch((e) => console.error("onFailed hook failed", e));
  }

  return {
    /**
     * Approved, unexecuted approvals with a queue key. The key includes the decision time, so a
     * retry by the owner (which sets a new decidedAt) is queued again instead of being de-duplicated.
     */
    async findReady(): Promise<{ id: number; key: string }[]> {
      const rows = await db
        .select({ id: approvals.id, decidedAt: approvals.decidedAt, executedAt: approvals.executedAt })
        .from(approvals)
        .where(and(eq(approvals.status, "approved"), pastUndo(), unclaimedOrStale()))
        .orderBy(asc(approvals.decidedAt));
      // A stale claim gets its own key, or the queue would skip it as already enqueued.
      return rows.map((r) => ({
        id: r.id,
        key: `approval:${r.id}:${r.decidedAt?.getTime() ?? 0}${r.executedAt ? `:stale:${r.executedAt.getTime()}` : ""}`,
      }));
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
        if (a.kind === "coding_start") {
          await startApprovedTask(db, Number((a.payload as { taskId: number }).taskId));
          await db.update(approvals).set({ status: "executed" }).where(eq(approvals.id, id));
          await db.insert(auditLog).values({ actor: "owner", action: "coding.started", target: String(id), details: { approval: id } });
          return;
        }
        if (a.kind === "yt_comment_reply") {
          const p = a.payload as { commentId: number; channelId: number; ytCommentId: string; text: string };
          if (!youtube) throw new Error("YouTube is not set up on the server");
          await youtube.reply(p.channelId, p.ytCommentId, p.text);
          await db.update(ytComments).set({ status: "replied" }).where(eq(ytComments.id, p.commentId));
          await db.update(approvals).set({ status: "executed", lastError: null }).where(eq(approvals.id, id));
          await db.insert(auditLog).values({ actor: "youtube", action: "youtube.comment_replied", target: String(p.commentId), details: { approval: id } });
          return;
        }
        if (a.kind === "lead_welcome") {
          const p = a.payload as { orderId: number; chatId: string; text: string };
          const res = await bridge.request({ type: "wa.send", chatId: p.chatId, text: p.text, key: `approval:${a.id}` });
          if (!res.ok) throw new Error(`WhatsApp send failed: ${res.error ?? "unknown error"}`);
          await db.update(approvals).set({ status: "executed", lastError: null }).where(eq(approvals.id, id));
          await db.insert(auditLog).values({ actor: "whatsapp-client", action: "order.welcome_sent", target: String(p.orderId), details: { approval: id } });
          return;
        }
        if (a.kind !== "client_reply") throw new Error(`No executor for approval kind ${a.kind}`);
        const p = a.payload as { chatId: string; text: string; clientId: number; messageId?: number };
        // Same key on every attempt: the PC sends it once even if this request is retried after a timeout.
        const res = await bridge.request({ type: "wa.send", chatId: p.chatId, text: p.text, key: `approval:${a.id}` });
        if (!res.ok) throw new Error(`WhatsApp send failed: ${res.error ?? "unknown error"}`);
        await db
          .insert(messages)
          .values({ clientId: p.clientId, waMessageId: `approval:${a.id}`, direction: "out", body: p.text, receivedAt: new Date(), handledAt: new Date() })
          .onConflictDoNothing();
        await db.update(approvals).set({ status: "executed", lastError: null }).where(eq(approvals.id, id));
        await db.insert(auditLog).values({ actor: "whatsapp-client", action: "whatsapp.sent", target: String(id), details: { approval: true } });
      } catch (err) {
        if (err instanceof BridgeOfflineError) {
          // PC offline or no answer in time: wait and try again; the send key prevents a double send.
          await release(id);
          throw err;
        }
        // Anything else would fail again: stop, show it on Home, tell the owner.
        await markFailed(id, err instanceof Error ? err.message : String(err));
      }
    },
  };
}
