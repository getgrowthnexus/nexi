import { readFileSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { assertSubscription, blockedCommand, toPlainText } from "@nexi/shared";
import { z, type ZodType } from "zod";

export type QueryFn = typeof query;
export type Role = "alice" | "iqra";

/** Claude usage limit on the PC's login; the VPS pauses the general account until resetAt. */
export class CodingLimitError extends Error {
  constructor(readonly resetAt: Date) {
    super(`Claude usage limit reached, resets at ${resetAt.toISOString()}`);
    this.name = "CodingLimitError";
  }
}

const PLAIN_TEXT_RULE =
  "Formatting: write plain text only. Never use markdown: no asterisks (*), no bold or italics, no # headings, no backticks. For a list, start lines with a dash and a space.";

const prompts = new Map<Role, string>();
export function rolePrompt(role: Role): string {
  let p = prompts.get(role);
  if (!p) {
    p = `${readFileSync(new URL(`./roles/${role}.md`, import.meta.url), "utf8").trim()}\n\n${PLAIN_TEXT_RULE}`;
    prompts.set(role, p);
  }
  return p;
}

/** What the agents may see from the bridge's environment: no tokens, no Claude config dir (the PC's own login). */
const ENV_KEYS = [
  "PATH", "Path", "PATHEXT", "SystemRoot", "SYSTEMROOT", "ComSpec", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "ProgramFiles",
  "ProgramFiles(x86)", "ProgramData", "HOMEDRIVE", "HOMEPATH", "HOME", "USERNAME", "USER", "TEMP", "TMP", "LANG", "TZ",
  "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE", "OS", "windir", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS",
];
export function codingEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const k of ENV_KEYS) if (process.env[k] !== undefined) env[k] = process.env[k]!;
  return {
    ...env,
    CLAUDE_AGENT_SDK_CLIENT_APP: "nexi-bridge/0.1.0",
    // The agents' git gets no credentials (empty credential.helper, no prompts): it cannot push or use
    // the PC's saved GitHub login. The bridge pushes with its own per-task token after Iqra passes.
    GIT_TERMINAL_PROMPT: "0",
    GCM_INTERACTIVE: "never",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "credential.helper",
    GIT_CONFIG_VALUE_0: "",
  };
}

const inside = (root: string, p: string) => {
  const full = isAbsolute(p) ? resolve(p) : resolve(root, p);
  const rel = relative(resolve(root), full);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

const DELETE_MSG =
  "Blocked: Nexi agents never delete files, branches or history (the owner must approve any delete). If the task truly needs this, stop and start your final answer with NEEDS_OK: and say what must be deleted and why.";

/**
 * Permission check for every tool call: no delete commands, and no writing outside the task folder.
 * Reading anywhere is allowed (the owner gave Alice the whole PC to look at).
 */
export function toolGuard(cwd: string) {
  return async (toolName: string, input: Record<string, unknown>) => {
    if (toolName === "Bash" || toolName === "PowerShell") {
      const rule = blockedCommand(String(input.command ?? ""));
      if (rule) return { behavior: "deny" as const, message: `${DELETE_MSG} (rule: ${rule})` };
    }
    if (["Write", "Edit", "MultiEdit", "NotebookEdit"].includes(toolName)) {
      const p = String(input.file_path ?? input.notebook_path ?? "");
      if (!p || !inside(cwd, p)) return { behavior: "deny" as const, message: `Blocked: only files inside ${cwd} may be changed for this task.` };
    }
    return { behavior: "allow" as const, updatedInput: input };
  };
}

const toDate = (ts: number) => new Date(ts < 1e12 ? ts * 1000 : ts);

/** One short line per thing the agent says or does, for the live Code page. */
function stepsOf(msg: Record<string, unknown>): string[] {
  const content = (msg.message as { content?: unknown[] } | undefined)?.content ?? [];
  const out: string[] = [];
  for (const c of content as { type: string; text?: string; name?: string; input?: Record<string, unknown> }[]) {
    if (c.type === "text" && c.text?.trim()) out.push(toPlainText(c.text).split("\n")[0]!.slice(0, 300));
    if (c.type === "tool_use") {
      const i = c.input ?? {};
      if (c.name === "Bash" || c.name === "PowerShell") out.push(`Running: ${String(i.command ?? "").slice(0, 200)}`);
      else if (c.name === "Edit" || c.name === "Write") out.push(`${c.name === "Edit" ? "Editing" : "Writing"} ${String(i.file_path ?? "")}`);
      else if (c.name === "Read") out.push(`Reading ${String(i.file_path ?? "")}`);
    }
  }
  return out;
}

/** Runs Alice or Iqra once in the task folder on the PC's subscription login. */
export async function runClaude<T = unknown>(
  o: { role: Role; cwd: string; prompt: string; schema?: ZodType<T>; onStep: (text: string) => void; signal: AbortSignal },
  run: QueryFn = query,
): Promise<{ text: string; data?: T }> {
  const abortController = new AbortController();
  const onAbort = () => abortController.abort();
  o.signal.addEventListener("abort", onAbort);
  let limitAt: Date | undefined;
  let limited = false;
  try {
    const stream = run({
      prompt: o.prompt,
      options: {
        systemPrompt: rolePrompt(o.role),
        cwd: o.cwd,
        tools: ["Read", "Edit", "Write", "Glob", "Grep", "Bash"],
        settingSources: [],
        permissionMode: "default",
        canUseTool: toolGuard(o.cwd),
        maxTurns: o.role === "alice" ? 80 : 40,
        env: codingEnv(),
        abortController,
        ...(o.schema ? { outputFormat: { type: "json_schema" as const, schema: cliSchema(o.schema) } } : {}),
      },
    });
    for await (const msg of stream as AsyncIterable<Record<string, unknown>>) {
      if (msg.type === "system" && msg.subtype === "init") assertSubscription(msg, o.role);
      else if (msg.type === "rate_limit_event") {
        const info = msg.rate_limit_info as { status?: string; resetsAt?: number } | undefined;
        if (info?.status === "rejected") {
          limited = true;
          if (info.resetsAt) limitAt = toDate(info.resetsAt);
        }
      } else if (msg.type === "assistant") {
        if (msg.error === "rate_limit") limited = true;
        else if (msg.error) throw new Error(`Claude error: ${String(msg.error)}`);
        for (const s of stepsOf(msg)) o.onStep(s);
      } else if (msg.type === "result") {
        if (limited) break;
        if (msg.subtype !== "success" || msg.is_error === true) throw new Error(`${o.role} did not finish (${String(msg.subtype)})`);
        const text = toPlainText(String(msg.result ?? ""));
        if (!o.schema) return { text };
        const parsed = o.schema.safeParse(msg.structured_output);
        if (!parsed.success) throw new Error(`${o.role} returned an invalid report`);
        return { text, data: parsed.data };
      }
    }
    if (limited) throw new CodingLimitError(limitAt ?? new Date(Date.now() + 60 * 60 * 1000));
    throw new Error(`${o.role} ended without a result`);
  } finally {
    o.signal.removeEventListener("abort", onAbort);
  }
}

/** Draft-07 JSON Schema without "$schema", as the Claude CLI's Ajv expects (same rule as the orchestrator). */
function cliSchema(schema: ZodType<unknown>): Record<string, unknown> {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { target: "draft-7" }) as Record<string, unknown>;
  return rest;
}
