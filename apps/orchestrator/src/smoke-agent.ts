/**
 * Manual smoke test on a machine where `claude` is logged in:
 *   pnpm --filter @nexi/orchestrator smoke:agent guide "say hi"
 * Uses the account folder from NEXI_CLAUDE_DIR (default /data/claude) unless NEXI_SMOKE_DEFAULT_LOGIN=1,
 * which uses this machine's normal Claude login.
 */
import { createTestDb } from "@nexi/db/testing";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { runAgent, type QueryFn } from "./agents/run-agent";
import type { AgentName } from "./agents/roles";

const [agent = "guide", input = "say hi"] = process.argv.slice(2);
const useDefaultLogin = process.env.NEXI_SMOKE_DEFAULT_LOGIN === "1";

const q: QueryFn = useDefaultLogin
  ? (((p: Parameters<QueryFn>[0]) => {
      const env = { ...(p.options?.env ?? {}) };
      delete env.CLAUDE_CONFIG_DIR;
      return query({ ...p, options: { ...p.options, env } });
    }) as QueryFn)
  : query;

const db = await createTestDb();
const res = await runAgent({ agent: agent as AgentName, account: "general", input }, { db, query: q });
console.log(res.text);
