import { describe, expect, it } from "vitest";
import { z } from "zod";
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
