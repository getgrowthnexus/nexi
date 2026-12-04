/**
 * Nexi PC bridge. Runs on the owner's Windows PC, dials out to the VPS, and does local work:
 * reading unread WhatsApp messages and sending replies through the owner's existing WhatsApp MCP
 * server, and (Phase 2) running coding tasks with Alice and Iqra.
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { CodeRun } from "@nexi/shared";
import { codingLogLine, createCodingHost, createOutbox } from "./coding/coding-host";
import { git } from "./coding/git";
import { publish } from "./coding/publish";
import { runClaude } from "./coding/run-claude";
import { IqraReport, runCodingTask } from "./coding/task-runner";
import { prepareWorkspace } from "./coding/workspace";
import { createLink } from "./link";
import { createSentLog } from "./sent-log";
import { connectWhatsApp } from "./whatsapp";

const envFile = fileURLToPath(new URL("../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set (see apps/bridge/.env.example)`);
  return v;
}

const POLL_MS = 20_000;

async function main() {
  const url = required("NEXI_VPS_URL");
  const token = required("NEXI_BRIDGE_TOKEN");
  const waArgs = JSON.parse(required("WA_MCP_ARGS")) as string[];
  const wa = await connectWhatsApp(required("WA_MCP_COMMAND"), waArgs);
  // Keys already sent (survives restarts): a retried request never messages a client twice.
  const sentLog = createSentLog(fileURLToPath(new URL("../sent-keys.json", import.meta.url)));

  const dirs = {
    work: process.env.NEXI_WORK_DIR || join(homedir(), "NexiWork"),
    backups: process.env.NEXI_BACKUP_DIR || join(homedir(), "NexiBackups"),
  };
  // eslint-disable-next-line prefer-const -- the outbox needs the link, the link needs the host
  let outbox: ReturnType<typeof createOutbox>;
  const coding = createCodingHost({
    report: (m) => outbox.report(m),
    run: (run: CodeRun, signal: AbortSignal) =>
      runCodingTask(run, {
        signal,
        report: (m) => outbox.report(m),
        prepare: (r) => prepareWorkspace(r, dirs),
        claude: (o) => runClaude(o),
        publish: (ws, r, alice) =>
          publish(ws, r, alice, {
            git: (args, cwd, t) => git(args, { cwd, token: t }),
            fetch,
            sleep: (ms) => new Promise((res) => setTimeout(res, ms)),
            now: () => Date.now(),
          }),
        liveCheck: async (liveUrl, r, ws) => {
          const res = await runClaude({
            role: "iqra",
            cwd: ws.dir,
            prompt: `The change for "${r.summary}" is now live at ${liveUrl}. Only check the live site: fetch it, confirm it answers and shows the change. Do not run the project's tests again.`,
            schema: IqraReport,
            onStep: (t) => outbox.report({ type: "code.progress", taskId: r.taskId, agent: "iqra", text: t.slice(0, 500) }),
            signal,
          });
          return IqraReport.parse(res.data);
        },
      }),
  });

  const link = createLink({
    url,
    token,
    onStatus: (online) => {
      console.log(new Date().toISOString(), online ? "connected to VPS" : "VPS connection lost");
      if (online) outbox.flush();
    },
    async onMessage(msg, send) {
      if (coding.handle(msg)) return;
      if (msg.type !== "wa.send") return;
      try {
        const r = msg.key ? await sentLog.once(msg.key, () => wa.send(msg.chatId, msg.text)) : await wa.send(msg.chatId, msg.text);
        send({ type: "result", requestId: msg.requestId, ok: true, data: r });
      } catch (e) {
        send({ type: "result", requestId: msg.requestId, ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    },
  });
  const vpsOutbox = createOutbox({ isOpen: () => link.isOpen(), send: (m) => link.send(m) });
  outbox = {
    ...vpsOutbox,
    report: (m) => {
      const line = codingLogLine(m);
      if (line) console.log(line);
      vpsOutbox.report(m);
    },
  };
  link.start();

  const poll = async () => {
    if (!link.isOpen()) return;
    try {
      const messages = await wa.getUnread();
      if (messages.length) link.send({ type: "wa.incoming", messages });
    } catch (e) {
      console.error("get_unread failed:", e instanceof Error ? e.message : e);
    }
  };
  setInterval(poll, POLL_MS);

  const shutdown = async () => {
    link.stop();
    await wa.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
