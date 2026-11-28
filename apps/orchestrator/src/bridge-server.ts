import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import type { Server } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { BridgeToVps, VpsToBridge, type BridgeRequest, type BridgeResult, type CodeProgress, type CodeResult, type WaMessage } from "@nexi/shared";
import { BridgeOfflineError } from "./bridge-errors";

export { BridgeOfflineError };

/** Close code for a failed or missing hello. */
const UNAUTHORIZED = 4401;
const HELLO_TIMEOUT_MS = 10_000;

export type BridgeServer = Awaited<ReturnType<typeof createBridgeServer>>;

function sameToken(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * WebSocket endpoint the PC bridge dials into (path /bridge). One bridge at a time:
 * a newer authenticated connection replaces the older one.
 */
export async function createBridgeServer(opts: {
  token: string;
  port?: number;
  server?: Server;
  onIncoming: (messages: WaMessage[]) => Promise<void>;
  /** Coding progress and results from the PC (fire-and-forget, not request/response). */
  onCode?: (msg: CodeProgress | CodeResult) => Promise<void>;
  requestTimeoutMs?: number;
  /** Ping interval; a bridge that misses one pong is dropped (half-open connections). */
  heartbeatMs?: number;
}) {
  if (opts.token.length < 16) throw new Error("NEXI_BRIDGE_TOKEN must be at least 16 characters");
  const wss = opts.server
    ? new WebSocketServer({ server: opts.server, path: "/bridge" })
    : new WebSocketServer({ port: opts.port ?? 0, host: "127.0.0.1", path: "/bridge" });
  if (!opts.server) await new Promise<void>((r) => wss.once("listening", () => r()));

  let active: WebSocket | null = null;
  const pending = new Map<string, { resolve: (r: BridgeResult) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();

  const failPending = () => {
    for (const [id, p] of pending) {
      clearTimeout(p.timer);
      p.reject(new BridgeOfflineError("PC bridge disconnected before answering"));
      pending.delete(id);
    }
  };

  // Heartbeat: ping every bridge; one that did not answer the previous ping is gone.
  const alive = new WeakMap<WebSocket, boolean>();
  const heartbeat = setInterval(() => {
    for (const c of wss.clients) {
      if (alive.get(c) === false) {
        c.terminate();
        continue;
      }
      alive.set(c, false);
      c.ping();
    }
  }, opts.heartbeatMs ?? 30_000);

  wss.on("connection", (ws) => {
    alive.set(ws, true);
    ws.on("pong", () => alive.set(ws, true));
    let authed = false;
    const helloTimer = setTimeout(() => !authed && ws.close(UNAUTHORIZED, "hello required"), HELLO_TIMEOUT_MS);

    ws.on("message", async (raw) => {
      let msg: BridgeToVps;
      try {
        msg = BridgeToVps.parse(JSON.parse(String(raw)));
      } catch {
        if (!authed) ws.close(UNAUTHORIZED, "bad message");
        return;
      }
      if (!authed) {
        if (msg.type !== "hello" || !sameToken(msg.token, opts.token)) {
          ws.close(UNAUTHORIZED, "unauthorized");
          return;
        }
        authed = true;
        clearTimeout(helloTimer);
        if (active && active !== ws) active.close(1000, "replaced");
        active = ws;
        return;
      }
      if (msg.type === "wa.incoming") {
        await opts.onIncoming(msg.messages).catch((e) => console.error("bridge onIncoming failed", e));
      } else if (msg.type === "code.progress" || msg.type === "code.result") {
        await opts.onCode?.(msg).catch((e) => console.error("bridge onCode failed", e));
      } else if (msg.type === "result") {
        const p = pending.get(msg.requestId);
        if (p) {
          clearTimeout(p.timer);
          pending.delete(msg.requestId);
          p.resolve({ ok: msg.ok, data: msg.data, error: msg.error });
        }
      }
    });

    ws.on("close", () => {
      clearTimeout(helloTimer);
      if (active === ws) {
        active = null;
        failPending();
      }
    });
  });

  return {
    get port(): number {
      const addr = wss.address();
      return typeof addr === "object" && addr ? addr.port : 0;
    },

    isOnline(): boolean {
      return active !== null && active.readyState === active.OPEN;
    },

    /** Fire-and-forget message to the bridge (coding). False when no bridge is connected. */
    send(msg: VpsToBridge): boolean {
      const ws = active;
      if (!ws || ws.readyState !== ws.OPEN) return false;
      ws.send(JSON.stringify(VpsToBridge.parse(msg)));
      return true;
    },

    request(req: BridgeRequest): Promise<BridgeResult> {
      const ws = active;
      if (!ws || ws.readyState !== ws.OPEN) return Promise.reject(new BridgeOfflineError());
      const requestId = randomUUID();
      // M6: check against the bridge's own schema first; the bridge drops invalid frames silently,
      // which used to leave the caller waiting for the full timeout.
      const frame = VpsToBridge.safeParse({ ...req, requestId });
      if (!frame.success) return Promise.resolve({ ok: false, error: `invalid bridge request: ${frame.error.issues[0]?.message ?? "bad shape"}` });
      return new Promise<BridgeResult>((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(requestId);
          reject(new BridgeOfflineError("PC bridge did not answer in time"));
        }, opts.requestTimeoutMs ?? 60_000);
        pending.set(requestId, { resolve, reject, timer });
        ws.send(JSON.stringify(frame.data));
      });
    },

    async close() {
      clearInterval(heartbeat);
      failPending();
      for (const c of wss.clients) c.terminate();
      await new Promise<void>((r) => wss.close(() => r()));
    },
  };
}
