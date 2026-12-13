// How the Workspace client keeps its boards in step with the server (shared/workspaceSync.ts): which failed saves
// retry, which are final, which adopt the server's copy, and how a fresh read merges with the boards on screen.
// Review of #368: a stale save overwrote another device's board silently, and refusals were retried forever.
import { test } from "node:test";
import assert from "node:assert/strict";
import { canCreateBoard, conflictNotice, errorBody, errorStatus, errorWords, mergeRead, saveOutcome } from "../../shared/workspaceSync";
import { MAX_BOARDS, presetBoard, type Board } from "../../shared/workspacePanels";

const b = (id: string, v = 1, ticker = "SPY"): Board => ({ id, name: id, preset: null, ticker, panels: [], version: v, updatedAt: 0 });

test("a 409 adopts the server's copy; network, 408, 429 and 5xx retry; every other 4xx is final", () => {
  assert.equal(saveOutcome(409), "conflict");
  for (const s of [null, 408, 429, 500, 502, 503]) assert.equal(saveOutcome(s), "retry", String(s));
  for (const s of [400, 401, 403, 404, 413, 422]) assert.equal(saveOutcome(s), "final", String(s));
});

test("the status and the server's body are read out of an apiRequest error", () => {
  const e = new Error('409: {"error":"version_conflict","message":"This board was changed on another device.","board":{"id":"x"}}');
  assert.equal(errorStatus(e), 409);
  assert.deepEqual((errorBody(e) as any).board, { id: "x" });
  assert.equal(errorWords(e), "This board was changed on another device.");
  assert.equal(errorStatus(new TypeError("Failed to fetch")), null);
  assert.equal(errorWords(new Error("500: Internal Server Error")), "Internal Server Error");
});

test("a read takes the server's copy of every board without a change waiting, and keeps the local copy of those with one", () => {
  const local = [b("a", 1, "QQQ"), b("b", 1, "IWM"), b("new", 0)];
  const server = [b("a", 2, "NVDA"), b("b", 3, "TSLA"), b("c", 1)];
  const out = mergeRead(local, server, new Set(["b", "new"]), new Set());
  assert.deepEqual(out.map((x) => [x.id, x.version, x.ticker]), [["a", 2, "NVDA"], ["b", 1, "IWM"], ["c", 1, "SPY"], ["new", 0, "SPY"]]);
});

test("a board deleted here stays deleted; one deleted on another device goes unless a change here is waiting", () => {
  const local = [b("a"), b("gone"), b("mine")];
  const server = [b("a"), b("x")];
  assert.deepEqual(mergeRead(local, [...server, b("mine")], new Set(), new Set(["mine"])).map((x) => x.id), ["a", "x"]);
  assert.deepEqual(mergeRead(local, server, new Set(), new Set()).map((x) => x.id), ["a", "x"], "deleted elsewhere: gone");
  assert.deepEqual(mergeRead(null, server, new Set(), new Set()).map((x) => x.id), ["a", "x"]);
});

test("first view on a server another device already seeded: the presets read from the server replace the local seed", () => {
  const seed = [presetBoard("gex-sniper")!, presetBoard("flow")!];
  const server = [{ ...presetBoard("gex-sniper")!, version: 1, ticker: "QQQ" }];
  // The local seed is waiting to be saved as creates; once the 409 comes back the id is no longer waiting.
  const out = mergeRead(seed, server, new Set(), new Set());
  assert.deepEqual(out.map((x) => [x.id, x.ticker, x.version]), [["preset-gex-sniper", "QQQ", 1]]);
});

test("the 30-board limit is counted on the larger of the screen's list and the server's", () => {
  assert.equal(canCreateBoard(3, null), true);
  assert.equal(canCreateBoard(3, MAX_BOARDS), false);
  assert.equal(canCreateBoard(MAX_BOARDS, 4), false);
  assert.equal(canCreateBoard(MAX_BOARDS - 1, MAX_BOARDS - 1), true);
});

test("the notices name the board and say the change was not saved, with no word the house rule keeps out", () => {
  const a = conflictNotice("GEX Sniper", false), d = conflictNotice("Flow", true);
  assert.equal(a, "Updated on another device; your last change to GEX Sniper was not saved.");
  assert.match(d, /Flow was deleted on another device; your last change to it was not saved\./);
  for (const t of [a, d]) assert.doesNotMatch(t, /\b(buy|sell|take|will|target|bias)\b/i);
});

test("the client wires the rules: a conflict is not retried, a final refusal stays on screen, reads merge per board", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../../client/src/workspace/useBoards.ts", import.meta.url), "utf8");
  assert.match(src, /outcome === "conflict"\) \{[\s\S]{0,200}dirty\.current\.delete\(id\);/);
  assert.match(src, /setNotice\(conflictNotice\(b\.name, !stored\)\);/);
  assert.match(src, /setRefused\(\(cur\) => \(\{ \.\.\.cur, \[id\]: errorWords\(e\) \}\)\);/);
  assert.match(src, /mergeRead\(boardsRef\.current, server, waiting\(\), deleted\.current\)/);
  assert.match(src, /if \(!demo && retryable\(\)\) \{ e\.preventDefault\(\);/);
  assert.match(src, /retry: 6,\s*retryDelay: \(n\) => Math\.min\(15_000, 1_000 \* 2 \*\* n\)/);
});
