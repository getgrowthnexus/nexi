/**
 * Nexi PC bridge. Runs on the owner's Windows PC, dials out to the VPS, and does local work:
 * in Phase 1 that is reading unread WhatsApp messages and sending replies through the
 * owner's existing WhatsApp MCP server.
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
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

  const link = createLink({
    url,
    token,
    onStatus: (online) => console.log(new Date().toISOString(), online ? "connected to VPS" : "VPS connection lost"),
    async onMessage(msg, send) {
      if (msg.type !== "wa.send") return;
      try {
        const r = msg.key ? await sentLog.once(msg.key, () => wa.send(msg.chatId, msg.text)) : await wa.send(msg.chatId, msg.text);
        send({ type: "result", requestId: msg.requestId, ok: true, data: r });
      } catch (e) {
        send({ type: "result", requestId: msg.requestId, ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    },
  });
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
