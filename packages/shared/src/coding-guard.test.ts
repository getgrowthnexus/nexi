import { describe, expect, it } from "vitest";
import { assertSubscription, blockedCommand, scrubSecrets } from "./coding-guard";

describe("blockedCommand (agents never delete)", () => {
  it("blocks deletes, history rewrites and force pushes", () => {
    for (const cmd of [
      "rm -rf src",
      "rm a.txt",
      "del /q a.txt",
      "erase old.txt",
      "Remove-Item -Recurse x",
      'powershell -c "ri foo"',
      "git clean -fdx",
      "git branch -D old",
      "git push --force origin x",
      "git push -f origin x",
      "git push origin :old",
      "git push origin --delete old",
      "git reset --hard HEAD~1",
      "git checkout -- .",
      "git restore src/a.ts",
      "rmdir build2",
      "rd /s /q stuff",
      "gh repo delete me/x",
      "npm run a && rm b",
      "cd src; rm x.ts",
    ]) expect(blockedCommand(cmd), cmd).not.toBeNull();
  });

  it("final review C1/C2: no way around the guard with git options, subshells, other tools or pushes", () => {
    for (const cmd of [
      "git rm -r src",
      "git -C . clean -fdx",
      "git -c core.x=y reset --hard",
      "git --git-dir=.git branch -D x",
      "git stash drop",
      "git stash clear",
      "git tag -d v1",
      "git worktree remove ../w",
      "git update-ref -d refs/heads/x",
      "git checkout -f main",
      "git switch --discard-changes main",
      "git push origin HEAD:main",
      "git push",
      "xargs rm -rf",
      "(rm -rf src)",
      "echo $(rm -rf src)",
      "env rm -rf src",
      "find . -name '*.ts' -delete",
      "find . -exec rm {} +",
      `node -e "require('fs').rmSync('src', {recursive:true})"`,
      `python -c "import shutil; shutil.rmtree('src')"`,
      "gh api -X DELETE repos/o/r",
      "gh api --method PUT repos/o/r/pulls/1/merge",
      "gh pr merge 3",
      "rm -rf C:/any/dist",
      "rm -rf ~/.cache",
      "rm -rf ../other/dist",
    ]) expect(blockedCommand(cmd), cmd).not.toBeNull();
  });

  it("allows builds, normal git and cleaning build output", () => {
    for (const cmd of [
      "rm -rf .next",
      "rm -rf node_modules dist",
      "Remove-Item -Recurse -Force .next",
      "pnpm build",
      "gh pr view 3",
      "git log --oneline -5",
      "git diff main",
      'git commit -m "remove old button"',
      "grep -r rmdir .",
      "npm test",
      "git status",
    ]) expect(blockedCommand(cmd), cmd).toBeNull();
  });
});

describe("assertSubscription", () => {
  it("stops a run that would use an API key", () => {
    for (const source of ["ANTHROPIC_API_KEY", "apiKeyHelper", "/login managed key"]) {
      expect(() => assertSubscription({ type: "system", subtype: "init", apiKeySource: source }, "alice")).toThrow(/subscription/);
    }
  });

  it("lets the subscription login and other messages through", () => {
    expect(() => assertSubscription({ type: "system", subtype: "init", apiKeySource: "none" }, "alice")).not.toThrow();
    expect(() => assertSubscription({ type: "assistant" }, "alice")).not.toThrow();
    expect(() => assertSubscription(null, "alice")).not.toThrow();
  });
});

describe("scrubSecrets", () => {
  it("removes every token from text", () => {
    const out = scrubSecrets("fatal: https://x-access-token:ghp_1@github.com and again ghp_1", ["ghp_1", ""]);
    expect(out).not.toContain("ghp_1");
    expect(out).toContain("***");
  });
});
