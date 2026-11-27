import { approvals, auditLog, clients, messages, projects, tasks, type Db } from "@nexi/db";
import { decide, type BridgeRequest, type BridgeResult, type WaMessage } from "@nexi/shared";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { runAgent as RunAgent } from "../agents/run-agent";
import type { NexiQueue } from "../queue";

export const ClientAnalysis = z.object({
  needsReply: z.boolean(),
  category: z.enum(["simple", "important"]),
  clientRequest: z.string().optional(),
  newTask: z.object({ title: z.string().min(1), dueAt: z.string().optional() }).optional(),
});
export type ClientAnalysis = z.infer<typeof ClientAnalysis>;

export type WhatsAppPipelineDeps = {
  db: Db;
  queue: Pick<NexiQueue, "enqueue">;
  bridge: { request: (r: BridgeRequest) => Promise<BridgeResult> };
  runAgent: typeof RunAgent;
  onApprovalCreated?: (approvalId: number) => Promise<void>;
};

const HISTORY = 10;

export function createWhatsAppPipeline(deps: WhatsAppPipelineDeps) {
  const { db } = deps;
  const audit = (action: string, target: string, details: Record<string, unknown>) =>
    db.insert(auditLog).values({ actor: "whatsapp-client", action, target, details });

  async function clientFor(m: WaMessage): Promise<number> {
    const [existing] = await db.select({ id: clients.id }).from(clients).where(eq(clients.whatsappJid, m.chatId));
    if (existing) return existing.id;
    const [created] = await db
      .insert(clients)
      .values({ name: m.from || m.chatId, whatsappJid: m.chatId })
      .onConflictDoNothing()
      .returning({ id: clients.id });
    if (created) return created.id;
    const [row] = await db.select({ id: clients.id }).from(clients).where(eq(clients.whatsappJid, m.chatId));
    return row!.id;
  }

  async function activeProject(clientId: number): Promise<number> {
    const [p] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.clientId, clientId), eq(projects.status, "active")))
      .orderBy(desc(projects.createdAt))
      .limit(1);
    if (p) return p.id;
    const [created] = await db.insert(projects).values({ clientId, title: "General" }).returning({ id: projects.id });
    return created!.id;
  }

  async function createApproval(payload: Record<string, unknown>, text: string, reason: string) {
    const [a] = await db
      .insert(approvals)
      .values({ kind: "client_reply", payload, preview: text, reason })
      .returning({ id: approvals.id });
    await audit("approval.created", String(a!.id), { reason });
    await deps.onApprovalCreated?.(a!.id);
  }

  return {
    /** Stores new incoming messages (once per WhatsApp message id) and queues a reply job for each. */
    async ingest(batch: WaMessage[]): Promise<void> {
      for (const m of batch) {
        const clientId = await clientFor(m);
        const at = new Date(m.at);
        const [row] = await db
          .insert(messages)
          .values({ clientId, waMessageId: m.id, direction: "in", body: m.text, receivedAt: Number.isNaN(at.getTime()) ? new Date() : at })
          .onConflictDoNothing()
          .returning({ id: messages.id });
        if (!row) continue;
        await audit("whatsapp.received", String(row.id), { clientId, from: m.from });
        await deps.queue.enqueue("client_reply", { messageId: row.id, chatId: m.chatId }, { singletonKey: `wa:${m.id}` });
      }
    },

    async handleClientReply(data: Record<string, unknown>, jobId?: string): Promise<void> {
      const messageId = Number(data.messageId);
      const chatId = String(data.chatId);
      const [m] = await db.select().from(messages).where(eq(messages.id, messageId));
      if (!m || m.handledAt) return;
      const [client] = await db.select().from(clients).where(eq(clients.id, m.clientId));

      const history = (
        await db.select().from(messages).where(eq(messages.clientId, m.clientId)).orderBy(desc(messages.receivedAt)).limit(HISTORY)
      )
        .reverse()
        .map((h) => `${h.direction === "in" ? client?.name ?? "Client" : "Owner"}: ${h.body}`)
        .join("\n");

      const input = `Client: ${client?.name}\nRecent chat:\n${history}\n\nNew message:\n${m.body}`;
      const { data: analysis } = await deps.runAgent(
        { agent: "whatsapp-client", account: "general", input, outputSchema: ClientAnalysis, jobId },
        { db },
      );
      const a = analysis!;
      await audit("whatsapp.analyzed", String(m.id), { category: a.category, needsReply: a.needsReply, request: a.clientRequest });

      if (a.newTask) {
        const projectId = await activeProject(m.clientId);
        const due = a.newTask.dueAt ? new Date(a.newTask.dueAt) : null;
        await db.insert(tasks).values({ projectId, title: a.newTask.title, dueAt: due && !Number.isNaN(due.getTime()) ? due : null });
      }

      const markHandled = () => db.update(messages).set({ handledAt: new Date() }).where(eq(messages.id, m.id));
      if (!a.needsReply) {
        await markHandled();
        return;
      }

      const { text } = await deps.runAgent(
        {
          agent: "reply-writer",
          account: "general",
          input: `${input}\n\nCategory: ${a.category}\nRequest: ${a.clientRequest ?? "none"}`,
          jobId,
        },
        { db },
      );
      const reply = text.trim();
      await audit("whatsapp.reply_drafted", String(m.id), { category: a.category });

      const payload = { messageId: m.id, clientId: m.clientId, chatId, text: reply };
      if (decide({ kind: "client_reply", category: a.category }) === "approval") {
        await createApproval(payload, reply, a.clientRequest ?? "Important client message");
        await markHandled();
        return;
      }

      // BridgeOfflineError propagates on purpose: the queue retries when the PC is back.
      const res = await deps.bridge.request({ type: "wa.send", chatId, text: reply });
      if (!res.ok) {
        await createApproval(payload, reply, `Auto-send failed: ${res.error ?? "unknown error"}`);
        await markHandled();
        return;
      }
      await db.insert(messages).values({
        clientId: m.clientId,
        waMessageId: `out:${m.waMessageId}`,
        direction: "out",
        body: reply,
        receivedAt: new Date(),
        handledAt: new Date(),
      });
      await audit("whatsapp.sent", String(m.id), { auto: true });
      await markHandled();
    },
  };
}
