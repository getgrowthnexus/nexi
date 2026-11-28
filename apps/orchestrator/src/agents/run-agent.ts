import { query } from "@anthropic-ai/claude-agent-sdk";
import { agentRuns, auditLog, type Db } from "@nexi/db";
import { eq } from "drizzle-orm";
import { toPlainText } from "@nexi/shared";
import { z, type ZodType } from "zod";
import { UsageLimitError, type Account } from "../usage-gate";
import { rolePrompt, type AgentName } from "./roles";

export type QueryFn = typeof query;

export type RunAgentOptions<T> = {
  agent: AgentName;
  account: Account;
  input: string;
  outputSchema?: ZodType<T>;
  jobId?: string;
};

export type RunAgentDeps = { db: Db; query?: QueryFn; now?: () => Date };

const ONE_HOUR = 60 * 60 * 1000;
const AUTH_ERRORS = new Set(["authentication_failed", "oauth_org_not_allowed", "account_on_hold", "verification_required"]);

/** Claude login folder for an account. Only the path is set; Nexi never reads what is inside. */
export function claudeConfigDir(account: Account): string {
  const base = process.env.NEXI_CLAUDE_DIR ?? "/data/claude";
  return `${base}/${account}`;
}

/**
 * JSON Schema for the CLI's --json-schema. The CLI validates it with Ajv (draft-07), which rejects
 * zod's default 2020-12 "$schema" line, so ask zod for draft-07 and drop the "$schema" key.
 */
export function cliJsonSchema(schema: ZodType<unknown>): Record<string, unknown> {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { target: "draft-7" }) as Record<string, unknown>;
  return rest;
}

/** Every string an agent returns, at any depth, without markdown marks. */
function plainDeep(v: unknown): unknown {
  if (typeof v === "string") return toPlainText(v);
  if (Array.isArray(v)) return v.map(plainDeep);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plainDeep(x)]));
  return v;
}

/**
 * M8: what the Claude CLI may see from our environment. Everything else (DATABASE_URL, bridge token,
 * VAPID keys, ANTHROPIC_API_KEY, which would switch billing to the API) stays out of the agent process.
 */
const AGENT_ENV_KEYS = [
  "PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "TZ", "TERM", "TMPDIR", "TEMP", "TMP",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS",
  // Windows (local dev and the PC)
  "SystemRoot", "SYSTEMROOT", "ComSpec", "PATHEXT", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "ProgramFiles", "HOMEDRIVE", "HOMEPATH",
];

export function agentEnv(account: Account): Record<string, string> {
  const env: Record<string, string> = {};
  for (const k of AGENT_ENV_KEYS) {
    const v = process.env[k];
    if (v !== undefined) env[k] = v;
  }
  return { ...env, CLAUDE_CONFIG_DIR: claudeConfigDir(account), CLAUDE_AGENT_SDK_CLIENT_APP: "nexi/0.1.0" };
}

/** resetsAt arrives as a Unix timestamp; accept seconds or milliseconds. */
function toDate(ts: number): Date {
  return new Date(ts < 1e12 ? ts * 1000 : ts);
}

/**
 * Runs one Phase 1 agent role through the Claude Agent SDK (the unmodified Claude Code binary,
 * logged in with the account's own `claude` login). These roles get no built-in tools.
 */
export async function runAgent<T = undefined>(
  opts: RunAgentOptions<T>,
  deps: RunAgentDeps,
): Promise<{ text: string; data?: T }> {
  const { db } = deps;
  const run = deps.query ?? query;
  const now = deps.now ?? (() => new Date());

  const [row] = await db
    .insert(agentRuns)
    .values({ agent: opts.agent, account: opts.account, jobId: opts.jobId, status: "running" })
    .returning({ id: agentRuns.id });
  const runId = row!.id;

  const finish = async (status: "ok" | "error" | "paused", summary: string) => {
    await db.update(agentRuns).set({ status, summary: summary.slice(0, 500), endedAt: now() }).where(eq(agentRuns.id, runId));
    await db.insert(auditLog).values({
      actor: opts.agent,
      action: `agent.${status}`,
      target: opts.jobId ?? null,
      details: { account: opts.account, runId, summary: summary.slice(0, 200) },
    });
  };

  let limitHit = false;
  let resetAt: Date | undefined;
  let assistantError: string | undefined;
  try {
    const stream = run({
      prompt: opts.input,
      options: {
        systemPrompt: rolePrompt(opts.agent),
        tools: [],
        settingSources: [],
        maxTurns: 3,
        env: agentEnv(opts.account),
        ...(opts.outputSchema
          ? { outputFormat: { type: "json_schema" as const, schema: cliJsonSchema(opts.outputSchema) } }
          : {}),
      },
    });

    for await (const msg of stream as AsyncIterable<Record<string, unknown>>) {
      if (msg.type === "system" && msg.subtype === "init") {
        // Owner rule: agents run on the Claude subscription login only, never on a paid API key.
        // The init message arrives before the first request, so leaving here means nothing is billed.
        const source = String(msg.apiKeySource ?? "none");
        if (source !== "none") {
          throw new Error(
            `Claude account "${opts.account}" would use an API key (${source}), not the subscription login. Nexi runs on the subscription only: remove the key and sign in with claude /login.`,
          );
        }
      } else if (msg.type === "rate_limit_event") {
        const info = msg.rate_limit_info as { status?: string; resetsAt?: number } | undefined;
        if (info?.status === "rejected") {
          limitHit = true;
          if (info.resetsAt) resetAt = toDate(info.resetsAt);
        }
      } else if (msg.type === "assistant" && msg.error === "rate_limit") {
        limitHit = true;
      } else if (msg.type === "assistant" && AUTH_ERRORS.has(String(msg.error))) {
        throw new Error(
          `Claude account "${opts.account}" is not logged in (${String(msg.error)}). Run \`claude\` with CLAUDE_CONFIG_DIR=${claudeConfigDir(opts.account)} and sign in.`,
        );
      } else if (msg.type === "assistant" && msg.error) {
        // Any other API error (overloaded, server_error, billing…): its text must never become a reply.
        assistantError = String(msg.error);
      } else if (msg.type === "result") {
        if (limitHit) break;
        if (msg.subtype !== "success" || msg.is_error === true || assistantError) {
          throw new Error(`Agent ${opts.agent} failed: ${assistantError ?? String(msg.subtype)}${msg.is_error ? " (API error)" : ""}`);
        }
        const text = toPlainText(String(msg.result ?? ""));
        if (!opts.outputSchema && !text.trim()) throw new Error(`Agent ${opts.agent} returned an empty reply`);
        if (!opts.outputSchema) {
          await finish("ok", text);
          return { text };
        }
        const parsed = opts.outputSchema.safeParse(plainDeep(msg.structured_output));
        if (!parsed.success) throw new Error(`Agent ${opts.agent} returned invalid structured output: ${parsed.error.message}`);
        await finish("ok", text || JSON.stringify(parsed.data));
        return { text, data: parsed.data };
      }
    }

    if (limitHit) {
      const until = resetAt ?? new Date(now().getTime() + ONE_HOUR);
      await finish("paused", `usage limit, resets ${until.toISOString()}`);
      throw new UsageLimitError(until);
    }
    throw new Error(`Agent ${opts.agent} ended without a result`);
  } catch (err) {
    if (err instanceof UsageLimitError) throw err;
    await finish("error", err instanceof Error ? err.message : String(err));
    throw err;
  }
}
