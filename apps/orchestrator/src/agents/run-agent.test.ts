import Ajv from "ajv";
import { describe, expect, it } from "vitest";
import { z, type ZodType } from "zod";
import { MeetingScript } from "../pipelines/meeting";
import { ClientAnalysis } from "../pipelines/whatsapp";
import { ManagerTurn } from "../pipelines/coding-intake";
import { CommentReplies, IdeaList, VideoScript } from "../pipelines/youtube";
import { agentRuns, auditLog } from "@nexi/db";
import { createTestDb } from "@nexi/db/testing";
import { UsageLimitError } from "../usage-gate";
import { runAgent, type QueryFn } from "./run-agent";

type Captured = { prompt: string; options: Record<string, unknown> };

function fakeQuery(messages: unknown[], captured: Captured[] = []): QueryFn {
  return ((params: { prompt: string; options: Record<string, unknown> }) => {
    captured.push({ prompt: params.prompt, options: params.options });
    return (async function* () {
      for (const m of messages) yield m;
    })();
  }) as unknown as QueryFn;
}

const success = (result: string, structured_output?: unknown) => ({
  type: "result",
  subtype: "success",
  is_error: false,
  result,
  structured_output,
});

describe("runAgent", () => {
  it("passes CLAUDE_CONFIG_DIR for the account and disables built-in tools", async () => {
    const captured: Captured[] = [];
    const db = await createTestDb();
    await runAgent({ agent: "guide", account: "coding", input: "hi" }, { db, query: fakeQuery([success("ok")], captured) });
    const env = captured[0]!.options.env as Record<string, string>;
    expect(env.CLAUDE_CONFIG_DIR).toBe("/data/claude/coding");
    expect(captured[0]!.options.tools).toEqual([]);
    expect(captured[0]!.prompt).toBe("hi");
  });

  it("M8: the agent process gets no server secrets, only what the CLI needs", async () => {
    const captured: Captured[] = [];
    const saved = { ...process.env };
    Object.assign(process.env, {
      DATABASE_URL: "postgres://secret",
      NEXI_BRIDGE_TOKEN: "bridge-secret",
      VAPID_PRIVATE_KEY: "vapid-secret",
      ANTHROPIC_API_KEY: "would-bill-the-api",
      PATH: "/usr/bin",
      HOME: "/home/nexi",
    });
    try {
      await runAgent({ agent: "guide", account: "general", input: "hi" }, { db: await createTestDb(), query: fakeQuery([success("ok")], captured) });
    } finally {
      for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
      Object.assign(process.env, saved);
    }
    const env = captured[0]!.options.env as Record<string, string>;
    expect(env.PATH).toBe("/usr/bin");
    expect(env.HOME).toBe("/home/nexi");
    expect(env.CLAUDE_CONFIG_DIR).toBe("/data/claude/general");
    for (const k of ["DATABASE_URL", "NEXI_BRIDGE_TOKEN", "VAPID_PRIVATE_KEY", "ANTHROPIC_API_KEY"]) expect(env[k], k).toBeUndefined();
  });

  it("subscription only: a run that would use an API key stops before it starts", async () => {
    for (const source of ["ANTHROPIC_API_KEY", "apiKeyHelper", "/login managed key"]) {
      const db = await createTestDb();
      let reachedResult = false;
      const query = (() =>
        (async function* () {
          yield { type: "system", subtype: "init", apiKeySource: source };
          reachedResult = true;
          yield success("billed to the API");
        })()) as unknown as QueryFn;
      await expect(runAgent({ agent: "guide", account: "general", input: "hi" }, { db, query }), source).rejects.toThrow(/subscription/);
      expect(reachedResult, source).toBe(false);
      const [run] = await db.select().from(agentRuns);
      expect(run!.status).toBe("error");
    }
  });

  it("subscription only: the normal claude.ai login (apiKeySource none) runs", async () => {
    const db = await createTestDb();
    const res = await runAgent(
      { agent: "guide", account: "general", input: "hi" },
      { db, query: fakeQuery([{ type: "system", subtype: "init", apiKeySource: "none" }, success("ok")]) },
    );
    expect(res.text).toBe("ok");
  });

  it("uses NEXI_CLAUDE_DIR as the base folder when set", async () => {
    const captured: Captured[] = [];
    process.env.NEXI_CLAUDE_DIR = "C:/nexi-claude";
    try {
      await runAgent(
        { agent: "guide", account: "general", input: "hi" },
        { db: await createTestDb(), query: fakeQuery([success("ok")], captured) },
      );
    } finally {
      delete process.env.NEXI_CLAUDE_DIR;
    }
    expect((captured[0]!.options.env as Record<string, string>).CLAUDE_CONFIG_DIR).toBe("C:/nexi-claude/general");
  });

  it("maps a rejected usage limit to UsageLimitError with resetAt", async () => {
    const resetsAt = Math.floor(new Date("2026-11-27T15:00:00Z").getTime() / 1000);
    const msgs = [
      { type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt, rateLimitType: "five_hour" } },
      { type: "result", subtype: "error_during_execution", is_error: true },
    ];
    const err = await runAgent(
      { agent: "guide", account: "general", input: "hi" },
      { db: await createTestDb(), query: fakeQuery(msgs) },
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UsageLimitError);
    expect((err as UsageLimitError).resetAt.toISOString()).toBe("2026-11-27T15:00:00.000Z");
  });

  it("an assistant rate_limit error without reset time pauses for one hour", async () => {
    const now = new Date("2026-11-27T10:00:00Z");
    const msgs = [
      { type: "assistant", error: "rate_limit", message: { content: [] } },
      { type: "result", subtype: "error_during_execution", is_error: true },
    ];
    const err = await runAgent(
      { agent: "guide", account: "general", input: "hi" },
      { db: await createTestDb(), query: fakeQuery(msgs), now: () => now },
    ).catch((e: unknown) => e);
    expect((err as UsageLimitError).resetAt.toISOString()).toBe("2026-11-27T11:00:00.000Z");
  });

  it("a not-logged-in account throws instead of returning the login message as a reply", async () => {
    const msgs = [
      { type: "assistant", error: "authentication_failed", message: { content: [{ type: "text", text: "Not logged in" }] } },
      success("Not logged in · Please run /login"),
    ];
    const db = await createTestDb();
    await expect(
      runAgent({ agent: "guide", account: "general", input: "hi" }, { db, query: fakeQuery(msgs) }),
    ).rejects.toThrow(/not logged in.*general/i);
    expect((await db.select().from(agentRuns))[0]!.status).toBe("error");
  });

  it("an API error dressed as a success result throws instead of becoming a reply", async () => {
    const msgs = [{ type: "result", subtype: "success", is_error: true, result: "API Error: 529 overloaded_error" }];
    const db = await createTestDb();
    await expect(
      runAgent({ agent: "reply-writer", account: "general", input: "x" }, { db, query: fakeQuery(msgs) }),
    ).rejects.toThrow(/529|failed/i);
    expect((await db.select().from(agentRuns))[0]!.status).toBe("error");
  });

  it.each(["overloaded", "server_error", "billing_error", "unknown", "max_output_tokens", "invalid_request"])(
    "an assistant %s error throws even if a success result follows",
    async (error) => {
      const msgs = [
        { type: "assistant", error, message: { content: [{ type: "text", text: "API Error" }] } },
        success("API Error: something went wrong"),
      ];
      await expect(
        runAgent({ agent: "reply-writer", account: "general", input: "x" }, { db: await createTestDb(), query: fakeQuery(msgs) }),
      ).rejects.toThrow();
    },
  );

  it("an empty text reply throws", async () => {
    await expect(
      runAgent({ agent: "reply-writer", account: "general", input: "x" }, { db: await createTestDb(), query: fakeQuery([success("   ")]) }),
    ).rejects.toThrow(/empty/i);
  });

  it("writes an agentRuns row with start and end, and one auditLog row", async () => {
    const db = await createTestDb();
    await runAgent({ agent: "manager", account: "general", input: "brief" }, { db, query: fakeQuery([success("done")]) });
    const runs = await db.select().from(agentRuns);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.status).toBe("ok");
    expect(runs[0]!.endedAt).not.toBeNull();
    const logs = await db.select().from(auditLog);
    expect(logs).toHaveLength(1);
    expect(logs[0]!.actor).toBe("manager");
  });

  it("returns parsed structured output", async () => {
    const schema = z.object({ category: z.enum(["simple", "important"]) });
    const res = await runAgent(
      { agent: "whatsapp-client", account: "general", input: "x", outputSchema: schema },
      { db: await createTestDb(), query: fakeQuery([success("", { category: "simple" })]) },
    );
    expect(res.data).toEqual({ category: "simple" });
  });

  it.each([
    ["ClientAnalysis", ClientAnalysis],
    ["MeetingScript", MeetingScript],
    ["ManagerTurn", ManagerTurn],
    ["IdeaList", IdeaList],
    ["VideoScript", VideoScript],
    ["CommentReplies", CommentReplies],
  ] as const)("sends the %s schema in a form the Claude CLI accepts", async (_name, schema) => {
    // The CLI checks --json-schema with Ajv (draft-07) before it calls the API. zod's default output
    // names the 2020-12 meta-schema, which that Ajv rejects ("no schema with key or ref ..."):
    // every structured agent call failed on the VPS while the mocked tests passed.
    const captured: Captured[] = [];
    await runAgent(
      { agent: "whatsapp-client", account: "general", input: "x", outputSchema: schema as ZodType<unknown> },
      { db: await createTestDb(), query: fakeQuery([success("", {})], captured) },
    ).catch(() => undefined); // only the schema sent to the CLI matters here
    const sent = (captured[0]!.options.outputFormat as { schema: Record<string, unknown> }).schema;
    expect(() => new Ajv().compile(sent)).not.toThrow();
  });

  it("agent text never carries markdown marks (owner rule: no *)", async () => {
    const db = await createTestDb();
    const res = await runAgent(
      { agent: "manager", account: "general", input: "x" },
      { db, query: fakeQuery([success("Boss,\n\n**Aap ka decision:** kuch nahi\n* `abc` item")]) },
    );
    expect(res.text).toBe("Boss,\n\nAap ka decision: kuch nahi\n- abc item");
    expect((await db.select().from(agentRuns))[0]!.summary).not.toMatch(/[*`]/);
  });

  it("strings inside structured output are plain text too", async () => {
    const schema = z.object({ lines: z.array(z.object({ text: z.string() })), category: z.string() });
    const res = await runAgent(
      { agent: "manager", account: "general", input: "x", outputSchema: schema },
      { db: await createTestDb(), query: fakeQuery([success("", { lines: [{ text: "**Zen** ne *kaha*" }], category: "simple" })]) },
    );
    expect(res.data).toEqual({ lines: [{ text: "Zen ne kaha" }], category: "simple" });
  });

  it("every role prompt tells the agent to write plain text", async () => {
    const captured: Captured[] = [];
    await runAgent({ agent: "reply-writer", account: "general", input: "x" }, { db: await createTestDb(), query: fakeQuery([success("ok")], captured) });
    expect(String(captured[0]!.options.systemPrompt)).toMatch(/plain text/i);
  });

  it("invalid structured output throws and does not return partial data", async () => {
    const schema = z.object({ category: z.enum(["simple", "important"]) });
    const db = await createTestDb();
    await expect(
      runAgent(
        { agent: "whatsapp-client", account: "general", input: "x", outputSchema: schema },
        { db, query: fakeQuery([success("", { category: "urgent" })]) },
      ),
    ).rejects.toThrow(/structured output/i);
    const runs = await db.select().from(agentRuns);
    expect(runs[0]!.status).toBe("error");
  });
});
