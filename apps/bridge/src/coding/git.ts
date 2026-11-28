import { execFile } from "node:child_process";
import { scrubSecrets } from "@nexi/shared";

export type GitRunner = (args: string[], env: Record<string, string>, cwd: string) => Promise<string>;

const realRunner: GitRunner = (args, env, cwd) =>
  new Promise((resolve, reject) => {
    execFile("git", args, { cwd, env: { ...process.env, ...env, GIT_TERMINAL_PROMPT: "0" }, maxBuffer: 20 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(new Error(`git ${args[0]} failed: ${String(stderr || err.message).trim()}`));
      else resolve(String(stdout).trim());
    });
  });

/**
 * Runs git. A token goes in as an HTTP Authorization header through git's own env config
 * (GIT_CONFIG_COUNT/KEY/VALUE), so it is never on the command line, in a remote URL or in .git/config.
 * Errors are scrubbed of the token before anyone sees them.
 */
export async function git(args: string[], opts: { cwd: string; token?: string }, runner: GitRunner = realRunner): Promise<string> {
  const env: Record<string, string> = {};
  let b64: string | undefined;
  if (opts.token) {
    b64 = Buffer.from(`x-access-token:${opts.token}`).toString("base64");
    env.GIT_CONFIG_COUNT = "1";
    env.GIT_CONFIG_KEY_0 = "http.extraheader";
    env.GIT_CONFIG_VALUE_0 = `AUTHORIZATION: basic ${b64}`;
  }
  try {
    return await runner(args, env, opts.cwd);
  } catch (err) {
    throw new Error(scrubSecrets(err instanceof Error ? err.message : String(err), [opts.token, b64]));
  }
}
