import WebSocket from "ws";
import { VpsToBridge, type BridgeToVps } from "@nexi/shared";

/** Reconnect delay: 1s, 2s, 4s … capped at 60s. */
export function backoffDelay(attempt: number): number {
  return Math.min(60_000, 1000 * 2 ** attempt);
}

export type Link = ReturnType<typeof createLink>;

/** Outbound connection from the PC to the VPS. Reconnects forever with backoff. */
export function createLink(opts: {
  url: string;
  token: string;
  onMessage: (msg: VpsToBridge, send: (m: BridgeToVps) => void) => Promise<void>;
  onStatus?: (online: boolean) => void;
  delay?: (attempt: number) => number;
}) {
  const delay = opts.delay ?? backoffDelay;
  let ws: WebSocket | null = null;
  let attempt = 0;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  const send = (m: BridgeToVps) => {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
  };

  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(connect, delay(attempt));
    attempt++;
  };

  function connect() {
    if (stopped) return;
    ws = new WebSocket(opts.url);
    ws.on("open", () => {
      attempt = 0;
      send({ type: "hello", token: opts.token });
      opts.onStatus?.(true);
    });
    ws.on("message", async (raw) => {
      const parsed = VpsToBridge.safeParse(JSON.parse(String(raw)));
      if (!parsed.success) return;
      await opts.onMessage(parsed.data, send).catch((e) => console.error("bridge handler failed", e));
    });
    ws.on("close", () => {
      opts.onStatus?.(false);
      schedule();
    });
    ws.on("error", () => {
      // "close" follows and schedules the reconnect.
    });
  }

  return {
    start: connect,
    send,
    isOpen: () => ws?.readyState === WebSocket.OPEN,
    stop() {
      stopped = true;
      clearTimeout(timer);
      ws?.terminate();
    },
  };
}
