import { describe, expect, it } from "vitest";
import { approvals, auditLog, clients, messages, projects, tasks } from "@nexi/db";
import { createTestDb } from "@nexi/db/testing";
import type { BridgeRequest, BridgeResult, WaMessage } from "@nexi/shared";
import { BridgeOfflineError } from "../bridge-errors";
import { createWhatsAppPipeline, type ClientAnalysis } from "./whatsapp";

const msg = (id: string, text = "salam, website ka kya status hai?"): WaMessage => ({
  id,
  chatId: "923001234567@s.whatsapp.net",
  from: "Ali Khan",
  text,
  at: "2026-11-27T10:00:00",
});

async function setup(opts: { analysis: ClientAnalysis; reply?: string; send?: (r: BridgeRequest) => Promise<BridgeResult> }) {
  const db = await createTestDb();
  const enqueued: { type: string; data: Record<string, unknown>; key?: string }[] = [];
  const keys = new Set<string>();
  const sent: BridgeRequest[] = [];
  const approvalsCreated: number[] = [];
  const pipeline = createWhatsAppPipeline({
    db,
    queue: {
      async enqueue(type, data, o) {
        if (o?.singletonKey) {
          if (keys.has(o.singletonKey)) return null;
          keys.add(o.singletonKey);
        }
        enqueued.push({ type, data, key: o?.singletonKey });
        return `job-${enqueued.length}`;
      },
    },
    bridge: {
      request: async (r) => {
        sent.push(r);
        return opts.send ? opts.send(r) : { ok: true, data: { sent: true } };
      },
    },
    runAgent: (async (o: { agent: string }) =>
      o.agent === "whatsapp-client" ? { text: "", data: opts.analysis } : { text: opts.reply ?? "Wa alaikum salam! Kaam chal raha hai." }) as never,
    onApprovalCreated: async (id) => void approvalsCreated.push(id),
  });
  return { db, pipeline, enqueued, sent, approvalsCreated };
}

const simple: ClientAnalysis = { needsReply: true, category: "simple", clientRequest: "Asks for website status" };

describe("whatsapp pipeline", () => {
  it("same waMessageId ingested twice gives one row and one job", async () => {
    const { db, pipeline, enqueued } = await setup({ analysis: simple });
    await pipeline.ingest([msg("WA-1")]);
    await pipeline.ingest([msg("WA-1")]);
    expect(await db.select().from(messages)).toHaveLength(1);
    expect(enqueued).toHaveLength(1);
    expect(enqueued[0]).toMatchObject({ type: "client_reply", key: "wa:WA-1" });
  });

  it("creates a client row for an unknown sender, named from WhatsApp", async () => {
    const { db, pipeline } = await setup({ analysis: simple });
    await pipeline.ingest([msg("WA-1")]);
    const rows = await db.select().from(clients);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "Ali Khan", whatsappJid: "923001234567@s.whatsapp.net" });
  });

  it("simple message is sent and creates no approval", async () => {
    const { db, pipeline, enqueued, sent } = await setup({ analysis: simple });
    await pipeline.ingest([msg("WA-1")]);
    await pipeline.handleClientReply(enqueued[0]!.data);
    expect(sent).toEqual([{ type: "wa.send", chatId: "923001234567@s.whatsapp.net", text: "Wa alaikum salam! Kaam chal raha hai." }]);
    expect(await db.select().from(approvals)).toHaveLength(0);
    const out = (await db.select().from(messages)).filter((m) => m.direction === "out");
    expect(out).toHaveLength(1);
    expect(out[0]!.body).toBe("Wa alaikum salam! Kaam chal raha hai.");
  });

  it("important message creates an approval and sends nothing", async () => {
    const { db, pipeline, enqueued, sent, approvalsCreated } = await setup({
      analysis: { needsReply: true, category: "important", clientRequest: "Asks for price of a new logo" },
      reply: "Ji zaroor, main price confirm kar ke batata hoon.",
    });
    await pipeline.ingest([msg("WA-2", "logo ka kitna lenge?")]);
    await pipeline.handleClientReply(enqueued[0]!.data);
    expect(sent).toHaveLength(0);
    const rows = await db.select().from(approvals);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "client_reply", status: "pending", preview: "Ji zaroor, main price confirm kar ke batata hoon." });
    expect(rows[0]!.payload).toMatchObject({ chatId: "923001234567@s.whatsapp.net", text: "Ji zaroor, main price confirm kar ke batata hoon." });
    expect(approvalsCreated).toEqual([rows[0]!.id]);
  });

  it("newTask creates a task on the client's active project", async () => {
    const { db, pipeline, enqueued } = await setup({
      analysis: { needsReply: true, category: "important", clientRequest: "Wants a new logo", newTask: { title: "Design new logo", dueAt: "2026-12-05" } },
    });
    await pipeline.ingest([msg("WA-3", "mujhe naya logo chahiye 5 dec tak")]);
    await pipeline.handleClientReply(enqueued[0]!.data);
    const p = await db.select().from(projects);
    expect(p).toHaveLength(1);
    const t = await db.select().from(tasks);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ projectId: p[0]!.id, title: "Design new logo" });
    expect(t[0]!.dueAt?.toISOString().slice(0, 10)).toBe("2026-12-05");
  });

  it("no reply needed: nothing sent, no approval, message marked handled", async () => {
    const { db, pipeline, enqueued, sent } = await setup({ analysis: { needsReply: false, category: "simple" } });
    await pipeline.ingest([msg("WA-4", "ok thanks")]);
    await pipeline.handleClientReply(enqueued[0]!.data);
    expect(sent).toHaveLength(0);
    expect(await db.select().from(approvals)).toHaveLength(0);
    expect((await db.select().from(messages))[0]!.handledAt).not.toBeNull();
  });

  it("a handled message is not answered again when its job runs twice", async () => {
    const { pipeline, enqueued, sent } = await setup({ analysis: simple });
    await pipeline.ingest([msg("WA-5")]);
    await pipeline.handleClientReply(enqueued[0]!.data);
    await pipeline.handleClientReply(enqueued[0]!.data);
    expect(sent).toHaveLength(1);
  });

  it("auto-send refused by the WhatsApp connector becomes an approval", async () => {
    const { db, pipeline, enqueued } = await setup({
      analysis: simple,
      send: async () => ({ ok: false, error: "approve_draft: Approving from Claude is turned off" }),
    });
    await pipeline.ingest([msg("WA-6")]);
    await pipeline.handleClientReply(enqueued[0]!.data);
    const rows = await db.select().from(approvals);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.reason).toMatch(/auto-send failed/i);
  });

  it("PC offline during auto-send propagates BridgeOfflineError so the job waits", async () => {
    const { db, pipeline, enqueued } = await setup({ analysis: simple, send: async () => Promise.reject(new BridgeOfflineError()) });
    await pipeline.ingest([msg("WA-7")]);
    await expect(pipeline.handleClientReply(enqueued[0]!.data)).rejects.toBeInstanceOf(BridgeOfflineError);
    expect((await db.select().from(messages))[0]!.handledAt).toBeNull();
  });

  it("writes one audit entry per step on the simple path", async () => {
    const { db, pipeline, enqueued } = await setup({ analysis: simple });
    await pipeline.ingest([msg("WA-8")]);
    await pipeline.handleClientReply(enqueued[0]!.data);
    const actions = (await db.select().from(auditLog)).map((r) => r.action);
    expect(actions).toEqual(["whatsapp.received", "whatsapp.analyzed", "whatsapp.reply_drafted", "whatsapp.sent"]);
  });
});
