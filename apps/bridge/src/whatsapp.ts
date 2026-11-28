import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { WaMessage } from "@nexi/shared";

type UnreadGroup = {
  chat_id: string;
  name: string;
  messages: { id: string; time: string; from: string; text: string; transcript?: string }[];
};

/** get_unread returns JSON groups, or a plain sentence when there is nothing unread. */
export function parseUnread(text: string): WaMessage[] {
  let groups: UnreadGroup[];
  try {
    groups = JSON.parse(text) as UnreadGroup[];
  } catch {
    return [];
  }
  if (!Array.isArray(groups)) return [];
  return groups.flatMap((g) =>
    g.messages.map((m) => ({ id: m.id, chatId: g.chat_id, from: m.from, text: m.text || m.transcript || "", at: m.time })),
  );
}

/** draft_reply returns the draft as JSON (with id) and a note "Saved as draft #N". */
export function parseDraftId(text: string): number {
  try {
    const j = JSON.parse(text) as { id?: unknown };
    if (typeof j.id === "number") return j.id;
  } catch {
    // fall through to the note
  }
  const m = /draft #(\d+)/i.exec(text);
  if (m) return Number(m[1]);
  throw new Error(`No draft id in draft_reply output: ${text.slice(0, 200)}`);
}

type ToolCall = (name: string, args: Record<string, unknown>) => Promise<string>;

/**
 * Sends through the connector's draft flow. If approving fails (kill switch, allowlist,
 * approve-from-Claude off), the draft is discarded so no stale draft waits in the connector.
 */
export async function sendViaDraft(call: ToolCall, chatId: string, text: string): Promise<{ draftId: number; result: string }> {
  const draftId = parseDraftId(await call("draft_reply", { chat: chatId, text }));
  try {
    const result = await call("approve_draft", { draft_id: draftId });
    return { draftId, result };
  } catch (err) {
    await call("discard_draft", { draft_id: draftId }).catch(() => {});
    throw err;
  }
}

function textOf(result: unknown): { text: string; isError: boolean } {
  const r = result as { content?: { type: string; text?: string }[]; isError?: boolean };
  const text = (r.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n");
  return { text, isError: Boolean(r.isError) };
}

/**
 * Talks to the owner's existing local WhatsApp MCP server over stdio.
 * Sending goes through draft_reply + approve_draft, so the server's own allowlist,
 * kill switch and "approve from Claude" setting still apply.
 */
export async function connectWhatsApp(command: string, args: string[]) {
  const client = new Client({ name: "nexi-bridge", version: "0.1.0" });
  await client.connect(new StdioClientTransport({ command, args }));

  const call = async (name: string, args: Record<string, unknown>) => {
    const { text, isError } = textOf(await client.callTool({ name, arguments: args }));
    if (isError) throw new Error(`${name}: ${text}`);
    return text;
  };

  return {
    async getUnread(): Promise<WaMessage[]> {
      return parseUnread(await call("get_unread", { limit_per_chat: 20 }));
    },
    send: (chatId: string, text: string) => sendViaDraft(call, chatId, text),
    close: () => client.close(),
  };
}
