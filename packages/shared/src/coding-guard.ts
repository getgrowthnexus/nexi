/**
 * Phase 2 guards for the coding agents on the PC. Standing rule: any delete needs the owner's approval,
 * so agents may not delete files, branches or history, and may not push (the bridge pushes after Iqra).
 * Cleaning build output inside the task folder is allowed.
 */

const DELETE_COMMANDS = new Set(["rm", "del", "erase", "rd", "rmdir", "remove-item", "ri", "unlink", "rimraf", "shred", "clear-content"]);
const BUILD_OUTPUT = new Set([".next", "dist", "build", "out", "node_modules", ".turbo", ".cache", "coverage", ".vercel", ".netlify"]);
/** Deletes done from inside a script (node -e, python -c, PowerShell .NET calls). */
const SCRIPT_DELETE = /\b(rmSync|rmdirSync|unlinkSync|fs\.rm|fs\.unlink|fs\.rmdir|promises\.rm|shutil\.rmtree|os\.remove|os\.unlink|os\.rmdir|Path\.unlink|\[System\.IO\.(File|Directory)\]::Delete|rimraf)\b/i;
/** git options that come before the subcommand and take a value. */
const GIT_VALUE_OPTS = new Set(["-c", "-C", "--git-dir", "--work-tree", "--namespace", "--exec-path", "--config-env"]);

function words(part: string): string[] {
  return part
    .replace(/["'`]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** A build-output folder inside the task folder: relative, no "..", no home or drive. */
function isBuildOutput(arg: string): boolean {
  if (/^([a-z]:|[\\/~]|\$)/i.test(arg) || arg.split(/[\\/]/).includes("..")) return false;
  const name = arg.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
  return BUILD_OUTPUT.has(name.toLowerCase());
}

function checkDelete(args: string[]): string | null {
  const paths = args.filter((a) => !a.startsWith("-") && !/^\/[a-z]$/i.test(a));
  if (paths.length > 0 && paths.every(isBuildOutput)) return null;
  return "delete";
}

function gitSubcommand(args: string[]): { sub: string; rest: string[] } {
  let i = 0;
  while (i < args.length && args[i]!.startsWith("-")) {
    const a = args[i]!;
    i += GIT_VALUE_OPTS.has(a) ? 2 : 1;
  }
  return { sub: (args[i] ?? "").toLowerCase(), rest: args.slice(i + 1).map((a) => a.toLowerCase()) };
}

function checkGit(args: string[]): string | null {
  const { sub, rest } = gitSubcommand(args);
  const has = (...flags: string[]) => rest.some((a) => flags.includes(a));
  switch (sub) {
    case "push":
      return "push (the bridge pushes after Iqra checks)";
    case "rm":
    case "clean":
      return `git ${sub}`;
    case "branch":
      return has("-d", "--delete", "-m", "-M".toLowerCase(), "--move", "-f", "--force") ? "branch delete or force" : null;
    case "tag":
      return has("-d", "--delete", "-f", "--force") ? "tag delete" : null;
    case "stash":
      return has("drop", "clear") ? "stash delete" : null;
    case "worktree":
      return has("remove", "prune") ? "worktree delete" : null;
    case "update-ref":
      return has("-d", "--stdin") ? "ref delete" : null;
    case "reflog":
      return has("delete", "expire") ? "history delete" : null;
    case "reset":
      return has("--hard", "--merge", "--keep") ? "git reset --hard" : null;
    case "checkout":
      return has("--", ".", "-f", "--force") ? "discard changes" : null;
    case "switch":
      return has("--discard-changes", "-f", "--force") ? "discard changes" : null;
    case "restore":
      return "discard changes";
    case "filter-branch":
    case "filter-repo":
    case "rebase":
    case "gc":
    case "prune":
      return "history rewrite";
    default:
      return null;
  }
}

function checkGh(args: string[]): string | null {
  const a = args.map((x) => x.toLowerCase());
  if (a.includes("delete") || a.includes("merge") || a.includes("close")) return "GitHub change";
  if (a[0] === "api") {
    const i = a.findIndex((x) => x === "-x" || x === "--method");
    const method = i >= 0 ? a[i + 1] : a.some((x) => x === "-f" || x === "-F" || x === "--field" || x === "--raw-field" || x === "--input") ? "post" : "get";
    if (method && method !== "get") return "GitHub change";
  }
  return null;
}

/** Checks one simple command, looking through wrappers (xargs rm, env rm, sudo rm, powershell -c ...). */
function checkPart(part: string): string | null {
  const w = words(part);
  const i = firstCommandIndex(w);
  if (i >= w.length) return null;
  const cmd = w[i]!.toLowerCase().replace(/\.exe$/, "");
  const args = w.slice(i + 1);
  if (DELETE_COMMANDS.has(cmd)) return checkDelete(args);
  if (cmd === "git") return checkGit(args);
  if (cmd === "gh") return checkGh(args);
  if (cmd === "find" && args.some((a) => a === "-delete" || a === "-exec" || a === "-execdir" || a === "-ok")) return "find delete";
  return null;
}

/** Index of the real command after wrappers and VAR=value prefixes. */
function firstCommandIndex(w: string[]): number {
  const WRAPPERS = new Set(["powershell", "powershell.exe", "pwsh", "pwsh.exe", "cmd", "cmd.exe", "sh", "bash", "-c", "/c", "-command", "-noprofile", "npx", "sudo", "env", "xargs", "call", "&", "nohup", "time", "start", "exec", "command"]);
  let i = 0;
  while (i < w.length && (WRAPPERS.has(w[i]!.toLowerCase()) || /^[A-Z_]+=/.test(w[i]!))) i++;
  return i;
}

/** The rule a shell command breaks, or null when it is allowed. */
export function blockedCommand(cmd: string): string | null {
  if (SCRIPT_DELETE.test(cmd)) return "delete from a script";
  // Subshells and grouping are split too, so (rm x), $(rm x) and `rm x` are each checked.
  for (const part of cmd.split(/&&|\|\||[;|\n\r()`{}]|\$\(/)) {
    const hit = checkPart(part);
    if (hit) return hit;
  }
  return null;
}

/**
 * Owner rule: agents run on the Claude subscription login only. The CLI's init message names the
 * credential source before any request is made; anything but "none" means an API key would be billed.
 */
export function assertSubscription(msg: unknown, who: string): void {
  const m = msg as { type?: unknown; subtype?: unknown; apiKeySource?: unknown } | null;
  if (!m || m.type !== "system" || m.subtype !== "init") return;
  const source = String(m.apiKeySource ?? "none");
  if (source !== "none") {
    throw new Error(
      `Claude for "${who}" would use an API key (${source}), not the subscription login. Nexi runs on the subscription only: remove the key and sign in with claude /login.`,
    );
  }
}

/** Replaces every secret in text with ***, so tokens never reach logs, the VPS or the owner. */
export function scrubSecrets(text: string, secrets: (string | undefined)[]): string {
  let out = text;
  for (const s of secrets) if (s) out = out.split(s).join("***");
  return out;
}
