/**
 * Nexi orchestrator (runs on the VPS). Hosts the PC bridge endpoint, runs the job queue,
 * and polls the rows the dashboard writes (approvals, chat messages, brief requests).
 */
import { createServer } from "node:http";
import { chatMessages, getDb } from "@nexi/db";
import { and, eq, isNull } from "drizzle-orm";
import { PgBoss } from "pg-boss";
import { runAgent } from "./agents/run-agent";
import { createBridgeServer } from "./bridge-server";
import { createApprovalExecutor } from "./execute-approval";
import { createCodingDispatch, type CodingDispatch } from "./coding-dispatch";
import { answerOwnerMessages, DEFAULT_TZ, getSetting, runBrief, setSetting } from "./pipelines/brief";
import { runMeeting } from "./pipelines/meeting";
import { draftCommentReplies, hasNewComments, pendingStudioRequests, runStudioRequest } from "./pipelines/youtube";
import { createYouTubeSync, YT_SYNC_MS } from "./youtube-sync";
import { createPortalSync, PORTAL_SYNC_MS } from "./portal-sync";
import { googleApp, portalConfig } from "@nexi/shared";
import { createWhatsAppPipeline } from "./pipelines/whatsapp";
import { createQueue } from "./queue";
import { createUsageGate, UsageLimitError } from "./usage-gate";
import { createScheduler } from "./scheduler";
import { createNotifier, vapidSender } from "./notify";
import { approvals } from "@nexi/db";

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

async function main() {
  const db = getDb();
  const tz = async () => (await getSetting<string>(db, "timezone")) ?? DEFAULT_TZ;

  const boss = new PgBoss(required("DATABASE_URL"));
  boss.on("error", (e) => console.error("pg-boss:", e));
  await boss.start();
  const gate = createUsageGate(db);
  const queue = createQueue({ boss, db, gate });

  const http = createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, bridgeOnline: bridge.isOnline() }));
      return;
    }
    res.writeHead(404).end();
  });

  const notifier = createNotifier({ db, sendPush: vapidSender(), bridge: { request: (r) => bridge.request(r) }, tz });
  const whatsapp = createWhatsAppPipeline({
    db,
    queue,
    bridge: { request: (r) => bridge.request(r) },
    runAgent,
    onApprovalCreated: async (id) => {
      const [a] = await db.select().from(approvals).where(eq(approvals.id, id));
      await notifier.notify({ title: "Approval needed", body: a?.reason ?? "A client reply is waiting for you", url: "/", urgent: true });
    },
    onGaveUp: async (messageId, error) => {
      await notifier.notify({ title: "Could not answer a client", body: `Nexi could not reply automatically (${error.slice(0, 120)}). Please answer by hand.`, url: "/clients", urgent: true });
      void messageId;
    },
  });
  // Created after the bridge (it sends through it); the bridge reports coding messages to it.
  let coding: CodingDispatch | undefined;
  const bridge = await createBridgeServer({
    token: required("NEXI_BRIDGE_TOKEN"),
    server: http,
    onIncoming: (m) => whatsapp.ingest(m),
    onCode: async (m) => {
      if (m.type === "code.progress") await coding?.onProgress(m);
      else await coding?.onResult(m);
    },
  });
  coding = createCodingDispatch({ db, bridge, gate, notify: (e) => notifier.notify(e) });
  const youtube = createYouTubeSync({ db, app: googleApp() });
  const portal = createPortalSync({ db, cfg: portalConfig() });
  const executor = createApprovalExecutor({
    db,
    bridge,
    youtube,
    onFailed: async () => {
      await notifier.notify({ title: "A reply was not sent", body: "An approved message could not be sent. Open Home to see why and retry.", url: "/", urgent: true });
    },
  });

  queue.registerWorker("client_reply", (job) => whatsapp.handleClientReply(job.data, job.id));
  queue.registerWorker("approval_followup", (job) => executor.execute(Number(job.data.approvalId)));
  queue.registerWorker("manager_chat", async () =>
    answerOwnerMessages(
      {
        db,
        runAgent,
        onApprovalCreated: async (id) => {
          const [a] = await db.select().from(approvals).where(eq(approvals.id, id));
          await notifier.notify({ title: "Start a coding task?", body: a?.reason ?? "A big coding task is waiting for you", url: "/", urgent: true });
        },
      },
      await tz(),
    ),
  );
  queue.registerWorker("brief", async (job) => {
    const since = new Date(String(job.data.since));
    const brief = await runBrief({ db, runAgent }, since, await tz());
    const firstLine = brief.text.split("\n").find((l) => l.trim()) ?? "Nexi has an update";
    // A brief the owner triggered by opening Home is already on screen: no phone alert for it.
    if (job.data.source !== "visit") await notifier.notify({ title: "Your brief is ready", body: firstLine, url: "/" });
    // The spoken meeting follows the brief; a failure here must not lose the brief.
    await runMeeting({ db, runAgent }, since, await tz()).catch((e) => {
      if (e instanceof UsageLimitError) throw e;
      console.error("meeting script failed", e);
    });
  });
  queue.registerWorker("youtube", async (job) => {
    if (job.data.comments) {
      const ids = await draftCommentReplies({ db, runAgent });
      if (ids.length) await notifier.notify({ title: "Mahi drafted comment replies", body: `${ids.length} YouTube ${ids.length === 1 ? "reply is" : "replies are"} waiting for you`, url: "/" });
      return;
    }
    await runStudioRequest({ db, runAgent }, Number(job.data.requestId));
  });
  await queue.start();

  const scheduler = createScheduler({
    db,
    queue,
    executor,
    isBridgeOnline: () => bridge.isOnline(),
    tz,
    coding,
    studioRequests: () => pendingStudioRequests(db),
    portal: portal.enabled() ? { sync: () => portal.sync(), everyMs: PORTAL_SYNC_MS } : undefined,
    youtube: youtube.enabled() ? { sync: () => youtube.syncAll(), hasNewComments: () => hasNewComments(db), everyMs: YT_SYNC_MS } : undefined,
    hasUnansweredChat: async () =>
      (await db.select({ id: chatMessages.id }).from(chatMessages).where(and(eq(chatMessages.role, "owner"), isNull(chatMessages.answeredAt)))).map(
        (r) => r.id,
      ),
  });
  scheduler.start();

  const port = Number(process.env.PORT ?? 4000);
  http.listen(port, () => console.log(`orchestrator listening on :${port} (bridge at /bridge)`));
  await setSetting(db, "orchestratorStartedAt", new Date().toISOString());

  const shutdown = async () => {
    scheduler.stop();
    await queue.stop();
    await bridge.close();
    http.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
