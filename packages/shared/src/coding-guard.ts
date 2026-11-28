/**
 * Phase 2 guards for the coding agents on the PC. Standing rule: any delete needs the owner's approval,
 * so agents may not delete files, branches or history. Cleaning build output is allowed.
 */

const DELETE_COMMANDS = new Set(["rm", "del", "erase", "rd", "rmdir", "remove-item", "ri", "unlink", "rimraf"]);
const BUILD_OUTPUT = new Set([".next", "dist", "build", "out", "node_modules", ".turbo", ".cache", "coverage", ".vercel", ".netlify"]);
const SHELL_WRAPPERS = new Set(["powershell", "powershell.exe", "pwsh", "pwsh.exe", "cmd", "cmd.exe", "sh", "bash", "-c", "/c", "-command", "-noprofile", "npx", "sudo"]);

/** Words of one simple command, quotes removed. */
function words(part: string): string[] {
  return part
    .replace(/["'`]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function isBuildOutput(arg: string): boolean {
  const name = arg.replace(/[\/]+$/, "").split(/[\/]/).pop() ?? "";
  return BUILD_OUTPUT.has(name.toLowerCase());
}

function checkDelete(args: string[]): string | null {
  const paths = args.filter((a) => !a.startsWith("-") && !/^\/[a-z]$/i.test(a));
  if (paths.length > 0 && paths.every(isBuildOutput)) return null;
  return "delete";
}

function checkGit(args: string[]): string | null {
  const [sub, ...rest] = args.map((a) => a.toLowerCase());
  switch (sub) {
    case "clean":
      return "git clean";
    case "branch":
      return rest.some((a) => a === "-d" || a === "-D".toLowerCase() || a === "--delete") ? "branch delete" : null;
    case "push":
      if (rest.some((a) => a === "-f" || a === "--force" || a.startsWith("--force-with-lease") || a === "--delete" || a === "-d" || a === "--mirror"))
        return "force push or remote delete";
      if (rest.some((a) => a.startsWith(":") || a.startsWith("+"))) return "force push or remote delete";
      return null;
    case "reset":
      return rest.includes("--hard") ? "git reset --hard" : null;
    case "checkout":
      return rest.includes("--") || rest.includes(".") ? "discard changes" : null;
    case "restore":
      return "discard changes";
    case "filter-branch":
    case "filter-repo":
    case "rebase":
      return "history rewrite";
    default:
      return null;
  }
}

function checkPart(part: string): string | null {
  let w = words(part);
  // Look through wrappers such as `powershell -c "ri foo"` or `cmd /c del x`.
  while (w.length && SHELL_WRAPPERS.has(w[0]!.toLowerCase())) w = w.slice(1);
  if (w.length === 0) return null;
  const cmd = w[0]!.toLowerCase().replace(/\.exe$/, "");
  const args = w.slice(1);
  if (DELETE_COMMANDS.has(cmd)) return checkDelete(args);
  if (cmd === "git") return checkGit(args);
  if (cmd === "gh" && args[0]?.toLowerCase() === "repo" && args[1]?.toLowerCase() === "delete") return "repo delete";
  return null;
}

/** The rule a shell command breaks, or null when it is allowed. */
export function blockedCommand(cmd: string): string | null {
  for (const part of cmd.split(/&&|\|\||[;|\n\r]/)) {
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
