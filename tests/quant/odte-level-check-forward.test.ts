// The second calculation run against the real forward and map on the demo chain: the two must agree, at
// several times of day, and a corrupted exposure must be caught.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildOdteForward } from "../../server/odteForward";
import { demoChain, demoPriceHistory } from "../../server/demoMarket";
import { etDate, addDays, etWallToEpochMs } from "../../server/exchangeCalendar";
import { composeOdteMap } from "../../shared/odteMap";
import { compareLevels } from "../../shared/odteLevelCheck";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const depsAt = (ms: number, mutate?: (c: any) => void) => ({
  getOptionChain: async (symbol: string, dte: number) => {
    const from = etDate(ms);
    const chain: any = { ...(demoChain({ symbol, contractType: "ALL", strikeCount: 120, includeUnderlyingQuote: "true", fromDate: from, toDate: addDays(from, Math.max(dte, 3)) }, ms) as any), source: "demo", asOfMs: ms };
    if (mutate) for (const side of ["callExpDateMap", "putExpDateMap"]) for (const exp of Object.values(chain[side] ?? {})) for (const arr of Object.values(exp as any)) for (const c of arr as any[]) mutate(c);
    return chain;
  },
  getPriceHistory: async (symbol: string, periodType: string, period: number, frequencyType: string, frequency: number) =>
    demoPriceHistory({ symbol, periodType, period, frequencyType, frequency, endDate: ms }, ms),
});

for (const [label, minutes] of [["9:45 AM", 9 * 60 + 45], ["noon", 12 * 60], ["3:30 PM", 15 * 60 + 30]] as const) {
  test(`at ${label} the two calculations agree on every level and every strike`, async () => {
    const ms = etWallToEpochMs("2026-10-12", minutes);
    const f = (await buildOdteForward("$SPX", ms, depsAt(ms) as any)).body as any;
    assert.equal(f.gexValid, true);
    assert.ok(f.levelRecheck, "the second calculation ran");
    assert.ok(f.levelRecheck.priced >= 10);
    assert.ok(f.levelRecheck.worstStrike.sharePct < 0.01, `worst strike differs by ${f.levelRecheck.worstStrike.sharePct}% of the peak`);
    const m = composeOdteMap(f, { edition: "personal" });
    assert.ok(m.levelCheck);
    assert.equal(m.levelCheck!.state, "match", m.levelCheck!.sentence);
    for (const r of m.levelCheck!.rows) assert.equal(r.match, true, `${r.name}: served ${r.served}, checked ${r.checked}`);
    // The turning point agrees to well inside a point before rounding.
    if (f.levels.gammaFlip != null) assert.ok(Math.abs(f.levelRecheck.turningPoint - f.levels.gammaFlip) <= 0.51, `${f.levelRecheck.turningPoint} vs ${f.levels.gammaFlip}`);
  });
}

test("contracts with no quote, a one-sided quote or no open interest are handled the same way by both", async () => {
  const ms = etWallToEpochMs("2026-10-12", 11 * 60);
  let i = 0;
  const f = (await buildOdteForward("$SPX", ms, depsAt(ms, (c) => { i++; if (i % 7 === 0) c.bid = 0; if (i % 11 === 0) c.openInterest = 0; if (i % 13 === 0) { c.bid = -999; c.ask = -999; } }) as any)).body as any;
  assert.equal(f.gexValid, true);
  const m = composeOdteMap(f, { edition: "personal" });
  assert.equal(m.levelCheck!.state, "match", m.levelCheck!.sentence);
});

test("a wrong exposure or a moved level in the served map is caught", async () => {
  const ms = etWallToEpochMs("2026-10-12", 12 * 60);
  const f = (await buildOdteForward("$SPX", ms, depsAt(ms) as any)).body as any;
  const m = composeOdteMap(f, { edition: "personal" });
  const served = { pin: m.landmarks.pin, ceiling: m.landmarks.wallAbove, floor: m.landmarks.magnetBelow, turningPoint: m.landmarks.flip };
  assert.equal(compareLevels({ ...served, ceiling: (served.ceiling ?? f.spot) + 5 }, f.levelRecheck).state, "differs");
  assert.equal(compareLevels({ ...served, turningPoint: (served.turningPoint ?? f.spot) + 4 }, f.levelRecheck).state, "differs");
  assert.equal(compareLevels(served, { ...f.levelRecheck, worstStrike: { strike: 1, servedGex: 2, checkedGex: 1, sharePct: 0.6 } }).state, "differs");
});

test("an unpriced map and a map composed with other bands carry no check, never a 'match'", async () => {
  const ms = etWallToEpochMs("2026-10-12", 12 * 60);
  const f = (await buildOdteForward("$SPX", ms, depsAt(ms) as any)).body as any;
  assert.equal(composeOdteMap({ ...f, gexValid: false }, { edition: "personal" }).levelCheck, null);
  assert.equal(composeOdteMap({ ...f, levelRecheck: null }, { edition: "personal" }).levelCheck, null);
  assert.equal(composeOdteMap(f, { edition: "personal", bandPct: 0.05 }).levelCheck, null);
});

test("the second calculation imports none of the first one's code, and is held together with the levels", () => {
  const c = read("shared/odteLevelCheck.ts");
  assert.equal((c.match(/^import /gm) ?? []).length, 0, "no imports at all");
  assert.match(read("server/odteMapHold.ts"), /HELD_FIELDS = \["landmarks", "band", "strikes", "zones", "zonesNote", "levelCheck"\]/);
  const f = read("server/odteForward.ts");
  assert.match(f, /checkContracts\.push\(\{ strike, side, weight, bid: Number\(c\.bid\), ask: Number\(c\.ask\), vendorIv: rawIV > 0 && rawIV < 500 \? rawIV \/ 100 : 0, T \}\);/, "raw inputs only");
  assert.match(f, /\} catch \{ levelRecheck = null; \}/, "a failed check is 'did not run', never 'match'");
});

test("the turning point counts the same contracts as the exposures when Schwab sends its -999 'no value'", () => {
  const f = read("server/odteForward.ts");
  assert.match(f, /weight: \(c: any\) => contractWeight\(Math\.max\(0, schwabNum\(c\?\.openInterest\) \?\? 0\), Math\.max\(0, schwabNum\(c\?\.totalVolume\) \?\? 0\)\),/);
  assert.match(read("shared/odteMap.ts"), /try \{ return compareLevels\(served, re, levelCalcWord\("pin-near-price"\)\); \} catch \{ return null; \}/);
});

