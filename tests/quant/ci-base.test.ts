import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const SCRIPT = path.resolve(".github/ci/base-sha.sh");

// A branch is measured against the main it holds. Measured against main's tip, a change merged to main after the branch
// was cut showed up as the branch's own ("customize models: default differs", Dec 28, 2026).
test("the base is the newest main the branch contains, not main's tip", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "ci-base-"));
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  const commit = (f: string) => { writeFileSync(path.join(dir, f), f); git("add", f); git("commit", "-qm", f); return git("rev-parse", "HEAD"); };
  const base = () => execFileSync("bash", [SCRIPT, "main"], { cwd: dir, encoding: "utf8" }).trim();
  try {
    git("init", "-q", "-b", "main");
    const first = commit("first");
    git("checkout", "-qb", "feat/x");
    commit("mine");
    git("checkout", "-q", "main");
    const tip = commit("merged-later");
    git("checkout", "-q", "feat/x");
    assert.equal(base(), first, "main moved on: the branch does not hold that commit, so it is not compared with it");
    git("merge", "-q", "--no-edit", "main");
    assert.equal(base(), tip, "once the branch takes main in, main's tip is its base");
    git("checkout", "-q", "main");
    assert.equal(base(), tip, "on main: the pushed commit");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the workflow builds that base once, and every job compares with the same one", () => {
  const wf = readFileSync(".github/workflows/quant-fixes.yml", "utf8");
  assert.match(wf, /BASE="\$\(bash \.github\/ci\/base-sha\.sh origin\/main\)"/);
  assert.doesNotMatch(wf, /git worktree add \.\.\/base origin\/main/);
  assert.match(wf, /base_sha: \$\{\{ steps\.basesha\.outputs\.sha \}\}/);
});
