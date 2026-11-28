import { scrubSecrets, type BridgeToVps, type CodeRun, type VpsToBridge } from "@nexi/shared";

type RunFn = (run: CodeRun, signal: AbortSignal) => Promise<void>;

/**
 * Runs coding tasks next to WhatsApp, one at a time. code.run starts a task in the background (the link
 * keeps handling WhatsApp meanwhile); a second code.run is answered "busy"; code.cancel aborts the task.
 */
export function createCodingHost(opts: { report: (m: BridgeToVps) => void; run: RunFn }) {
  let current: { taskId: number; abort: AbortController } | null = null;

  return {
    busy: () => current !== null,

    /** True when the message was a coding message (handled here). */
    handle(msg: VpsToBridge): boolean {
      if (msg.type === "code.cancel") {
        if (current?.taskId === msg.taskId) current.abort.abort();
        return true;
      }
      if (msg.type !== "code.run") return false;
      if (current) {
        opts.report({ type: "code.result", taskId: msg.taskId, status: "busy", summary: "Another coding task is running", attempts: 0 });
        return true;
      }
      const abort = new AbortController();
      current = { taskId: msg.taskId, abort };
      void opts
        .run(msg, abort.signal)
        .catch((err) => {
          const text = scrubSecrets(err instanceof Error ? err.message : String(err), [msg.credentials.github?.token, msg.credentials.deploy?.token]);
          opts.report({ type: "code.result", taskId: msg.taskId, status: "failed", summary: `The task stopped: ${text}`, attempts: 0, error: text });
        })
        .finally(() => {
          current = null;
        });
      return true;
    },
  };
}

/**
 * Coding messages to the VPS. While the VPS is unreachable, progress lines are dropped but a task's
 * final result is kept and sent on reconnect, so a finished task is never lost.
 */
export function createOutbox(link: { isOpen: () => boolean; send: (m: BridgeToVps) => void }) {
  const waiting: BridgeToVps[] = [];
  return {
    report(m: BridgeToVps) {
      if (link.isOpen()) link.send(m);
      else if (m.type === "code.result") waiting.push(m);
    },
    flush() {
      while (waiting.length && link.isOpen()) link.send(waiting.shift()!);
    },
  };
}
