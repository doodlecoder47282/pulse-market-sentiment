// GeckoTerminal's keyless page: about 5 calls a minute, back off on 429, not for scheduled polling. One allowance for
// every call the server makes; candles only for an opened coin or a signal row that is owed its tape.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { GeckoBudget, recordTapeDue, GECKO_PER_MINUTE, type GeckoUse } from "../../shared/geckoBudget";

const S = 1_000, M = 60_000;

test("never more than 5 calls in any rolling minute, whoever asks and however often", () => {
  const b = new GeckoBudget(), at: Array<{ t: number; use: GeckoUse }> = [];
  const uses: GeckoUse[] = ["record", "history", "open", "open", "scan", "scan", "record"];
  for (let t = 0; t < 30 * M; t += 700) for (const use of uses) if (b.ask(use, t).ok) at.push({ t, use });
  for (const x of at) {
    const w = at.filter((y) => y.t >= x.t && y.t < x.t + M);
    assert.ok(w.length <= GECKO_PER_MINUTE, `${w.length} calls in the minute from ${x.t}`);
    assert.ok(w.filter((y) => y.use === "record" || y.use === "history").length <= 2);
  }
  assert.ok(at.filter((x) => x.use === "scan").length >= 58, "the pool search keeps its 2 a minute under full demand");
  assert.ok(at.filter((x) => x.use === "open").length >= 28, "an opened coin keeps at least one a minute");
});

test("a used-up allowance says so with the wait; a 429 pauses everyone, doubling, until an answer comes", () => {
  const b = new GeckoBudget();
  for (let i = 0; i < 3; i++) assert.equal(b.ask("open", i * S).ok, true);
  assert.deepEqual(b.ask("open", 10 * S), { ok: false, reason: "the free allowance of 5 reads a minute is used up", retryAfterMs: 50 * S });
  assert.equal(b.ask("scan", 10 * S).ok, true);
  assert.equal(b.ask("open", 60 * S).ok, true, "free again a minute after the first one");
  b.tooMany(100 * S); b.tooMany(101 * S);
  const p = b.ask("scan", 102 * S);
  assert.ok(!p.ok && p.retryAfterMs === 58 * S && /slow down/.test(p.reason), "two late answers to one burst are one refusal");
  b.tooMany(200 * S);
  const q = b.ask("scan", 201 * S); assert.ok(!q.ok && q.retryAfterMs === 119 * S);
  b.answered(400 * S); b.tooMany(500 * S);
  const r = b.ask("scan", 501 * S); assert.ok(!r.ok && r.retryAfterMs === 59 * S);
});

test("a signal row is owed one tape, only while it could be used", () => {
  const lim = { minCandles: 10, maxAfterSignalMin: 15, retryMs: 5 * M };
  const x = { createdAt: 0, firstSignalAt: 3 * M, hasTape: false, lastTryAt: null };
  assert.equal(recordTapeDue(x, 10 * M, lim), false, "too young to hold a tape");
  assert.equal(recordTapeDue(x, 11 * M, lim), true);
  assert.equal(recordTapeDue({ ...x, lastTryAt: 11 * M }, 13 * M, lim), false);
  assert.equal(recordTapeDue({ ...x, lastTryAt: 11 * M }, 16 * M, lim), true, "one more try inside the limit");
  assert.equal(recordTapeDue(x, 18 * M + 1, lim), false, "later than the record counts");
  assert.equal(recordTapeDue({ ...x, hasTape: true }, 12 * M, lim), false);
  assert.equal(recordTapeDue({ ...x, createdAt: null }, 12 * M, lim), false);
  assert.equal(recordTapeDue({ ...x, firstSignalAt: null }, 12 * M, lim), false);
});

test("every running call goes through the one door", () => {
  const dir = new URL("../../server/", import.meta.url), src = (f: string) => readFileSync(new URL(f, dir), "utf8");
  const files = (readdirSync(dir, { recursive: true }) as string[]).map(String).filter((f) => f.endsWith(".ts"));
  // cryptoCollectors.ts holds an older grade reader that nothing in the server imports; if something does, it needs the door too.
  const direct = files.filter((f) => /https:\/\/api\.geckoterminal\.com/.test(src(f)));
  assert.deepEqual(direct.sort(), ["cryptoCollectors.ts", "geckoTerminal.ts"]);
  for (const f of files) assert.doesNotMatch(src(f), /import (?!type)[^;]*from "\.\.?\/cryptoCollectors"/, `${f} runs the older reader outside the allowance`);
  const c = src("cryptoCommunity.ts");
  assert.match(c, /if \(now - lastViewedAt > VIEWED_MS\) return;/, "daily closes only while the card is open");
  assert.match(src("cryptoEngine.ts"), /async function graderTick/);
  const g = src("cryptoEngine.ts"), grade = g.slice(g.indexOf("async function graderTick"), g.indexOf("export function currentDeskRisk"));
  assert.doesNotMatch(grade, /geckoJson|readCandles/, "outcomes are graded without GeckoTerminal");
});
