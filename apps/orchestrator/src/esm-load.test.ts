import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Vitest smooths over CommonJS/ESM differences that plain Node does not (a default import from an
 * ESM-only package crashed the orchestrator on the VPS while every unit test passed). This loads
 * every orchestrator module in a real Node + tsx process, the same way `pnpm start` does.
 */
const src = dirname(fileURLToPath(import.meta.url));
const appDir = dirname(src);
const ENTRY_POINTS = new Set(["index.ts", "smoke-agent.ts"]); // these start work when imported

function modules(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return modules(p);
    if (!e.name.endsWith(".ts") || e.name.endsWith(".test.ts") || e.name.endsWith(".d.ts")) return [];
    return dir === src && ENTRY_POINTS.has(e.name) ? [] : [p];
  });
}

describe("orchestrator modules load in plain Node", () => {
  it("imports every module without an ESM error", () => {
    const files = modules(src);
    expect(files.length).toBeGreaterThan(5);
    const script = `for (const f of ${JSON.stringify(files.map((f) => pathToFileURL(f).href))}) await import(f);`;
    try {
      execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "--eval", script], {
        cwd: appDir,
        stdio: "pipe",
        env: { ...process.env, DATABASE_URL: "postgres://unused@127.0.0.1:1/unused" },
      });
    } catch (e) {
      const err = e as { stderr?: Buffer };
      throw new Error(`a module failed to load:\n${err.stderr?.toString() ?? String(e)}`);
    }
    expect(files.map((f) => relative(src, f))).toContain("notify.ts");
  }, 60_000);
});
