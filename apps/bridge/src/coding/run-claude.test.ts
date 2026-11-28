import { describe, expect, it } from "vitest";
import { z } from "zod";
import { CodingLimitError, codingEnv, runClaude, toolGuard, type QueryFn } from "./run-claude";

function fakeQuery(messages: unknown[], seen: { options?: Record<string, unknown>; prompt?: string } = {}): QueryFn {
  return ((p: { prompt: string; options: Record<string, unknown> }) => {
    seen.options = p.options;
    seen.prompt = p.prompt;
    return (async function* () {
      for (const m of messages) yield m;
    })();
  }) as unknown as QueryFn;
}

const ok = (result: string, structured_output?: unknown) => ({ type: "result", subtype: "success", is_error: false, result, structured_output });
const base = { cwd: "C:\\work\\juc", prompt: "do it", onStep: () => {}, signal: new AbortController().signal };

describe("toolGuard", () => {
  const guard = toolGuard("C:\\work\\juc");
  it("denies a blocked delete command and says why", async () => {
    const r = await guard("Bash", { command: "rm -rf src" });
    expect(r.behavior).toBe("deny");
    expect((r as { message: string }).message).toMatch(/NEEDS_OK/);
  });
  it("denies writing or editing outside the task folder", async () => {
    expect((await guard("Write", { file_path: "C:\\Windows\\x.txt", content: "x" })).behavior).toBe("deny");
    expect((await guard("Edit", { file_path: "C:\\work\\juc\\..\\other\\a.ts" })).behavior).toBe("deny");
  });
  it("allows normal work inside the folder", async () => {
    expect((await guard("Edit", { file_path: "C:\\work\\juc\\src\\a.ts" })).behavior).toBe("allow");
    expect((await guard("Write", { file_path: "src/new.ts" })).behavior).toBe("allow");
    expect((await guard("Bash", { command: "pnpm test" })).behavior).toBe("allow");
    expect((await guard("Read", { file_path: "C:\\anything.txt" })).behavior).toBe("allow");
  });
});

describe("runClaude", () => {
  it("an API-key login stops before any tool runs", async () => {
    let reached = false;
    const q = (() =>
      (async function* () {
        yield { type: "system", subtype: "init", apiKeySource: "ANTHROPIC_API_KEY" };
        reached = true;
        yield ok("x");
      })()) as unknown as QueryFn;
    await expect(runClaude({ ...base, role: "alice" }, q)).rejects.toThrow(/subscription/);
    expect(reached).toBe(false);
  });

  it("uses the PC's own login (no CLAUDE_CONFIG_DIR), passes no token, works in the task folder", async () => {
    process.env.GITHUB_TOKEN = "ghp_should_not_pass";
    const seen: { options?: Record<string, unknown> } = {};
    await runClaude({ ...base, role: "alice" }, fakeQuery([{ type: "system", subtype: "init", apiKeySource: "none" }, ok("done")], seen));
    const env = seen.options!.env as Record<string, string>;
    expect(env.CLAUDE_CONFIG_DIR).toBeUndefined();
    expect(env.GITHUB_TOKEN).toBeUndefined();
    expect(seen.options!.cwd).toBe("C:\\work\\juc");
    expect(typeof seen.options!.canUseTool).toBe("function");
    expect(codingEnv().GITHUB_TOKEN).toBeUndefined();
    // Final review C2: the agent's own git cannot use the PC's saved GitHub login, so it cannot push.
    expect(env).toMatchObject({ GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "credential.helper", GIT_CONFIG_VALUE_0: "" });
    delete process.env.GITHUB_TOKEN;
  });

  it("returns plain text and parsed structured output, and reports steps", async () => {
    const steps: string[] = [];
    const Schema = z.object({ pass: z.boolean() });
    const r = await runClaude(
      { ...base, role: "iqra", schema: Schema, onStep: (s) => steps.push(s) },
      fakeQuery([
        { type: "assistant", message: { content: [{ type: "text", text: "**Running** tests" }, { type: "tool_use", name: "Bash", input: { command: "pnpm test" } }] } },
        ok("All **good**", { pass: true }),
      ]),
    );
    expect(r.text).toBe("All good");
    expect(r.data).toEqual({ pass: true });
    expect(steps).toEqual(["Running tests", "Running: pnpm test"]);
  });

  it("a usage limit becomes CodingLimitError with the reset time", async () => {
    const err = await runClaude(
      { ...base, role: "alice" },
      fakeQuery([{ type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: 1_800_000_000 } }, { type: "result", subtype: "error_during_execution", is_error: true }]),
    ).catch((e) => e);
    expect(err).toBeInstanceOf(CodingLimitError);
    expect((err as CodingLimitError).resetAt).toEqual(new Date(1_800_000_000 * 1000));
  });
});
