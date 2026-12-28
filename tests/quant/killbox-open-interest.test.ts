// Master list X15: the Killbox counts open interest alone, as every other tab does. It used to switch by itself to
// volume, or to open interest plus a quarter of the volume, so its levels moved when no position had changed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { demoChain } from "../../server/demoMarket";
import { addDays, etDate, etWallToEpochMs } from "../../server/exchangeCalendar";
import { killboxRead, KILLBOX_NO_OI } from "../../server/killboxRead";
import { killboxVolumeLine } from "../../shared/killboxWords";

const T = etWallToEpochMs("2026-12-23", 15 * 60 + 40);
const chain = (symbol: string, edit?: (c: any) => void): any => {
  const day = etDate(T), ch: any = { ...demoChain({ symbol, contractType: "ALL", strikeCount: 160, fromDate: day, toDate: addDays(day, 30) }, T), receivedAtMs: T, asOfMs: T };
  if (!edit) return ch;
  // The sample keeps its chain between calls: edit a copy.
  ch.callExpDateMap = structuredClone(ch.callExpDateMap); ch.putExpDateMap = structuredClone(ch.putExpDateMap);
  for (const m of [ch.callExpDateMap, ch.putExpDateMap]) for (const e of Object.values(m)) for (const a of Object.values(e as any)) (a as any[]).forEach(edit);
  return ch;
};
const three = (r: { levels: any }) => [r.levels.callWall, r.levels.putWall, r.levels.gammaFlip == null ? null : +r.levels.gammaFlip.toFixed(2)];

test("heavy volume does not move a Killbox level, in the index, its fund or a stock", () => {
  // The old rule changed weight at five times open interest: on this sample the index's two strikes went
  // 7,550 / 7,300 -> 7,465 / 7,455 with the same open interest.
  const want: Record<string, unknown[]> = { $SPX: [7550, 7300, 7462.82], SPY: [760, 730, 743.68], NVDA: [250, 225, 227.76] };
  for (const s of Object.keys(want)) {
    const calm = killboxRead(chain(s), s, T), hot = killboxRead(chain(s, (c) => { c.totalVolume *= 200; }), s, T);
    assert.ok(hot.totalVolume > hot.totalOI * 5, `${s}: past the old switch`);
    assert.deepEqual(three(calm), want[s], s);
    assert.deepEqual([hot.levels, hot.profiles, hot.stability, hot.regime], [calm.levels, calm.profiles, calm.stability, calm.regime], s);
    assert.equal(hot.weighting.label, "weight: open interest");
    // The other reading is there under its own name, and it is the one that moved.
    assert.notDeepEqual([hot.withVolume!.callWall, hot.withVolume!.putWall, hot.withVolume!.gammaFlip], [calm.levels.callWall, calm.levels.putWall, calm.levels.gammaFlip], s);
  }
});

test("no open interest: no level, and the reason; volume never stands in", () => {
  for (const none of [0, -999, undefined]) {
    const r = killboxRead(chain("$SPX", (c) => { c.openInterest = none; }), "$SPX", T);
    assert.deepEqual([r.dataState, r.reason, r.levels.callWall, r.levels.putWall, r.levels.gammaFlip, r.regime], ["no_oi", KILLBOX_NO_OI, null, null, null, "indeterminate"]);
    assert.deepEqual(r.profiles.gex, []);
    // Volume is on the chain, and still no level comes from it: not in the reply, not in Details or Copy for AI.
    assert.ok(r.totalVolume > 0);
    assert.equal(r.withVolume, null);
    assert.equal(killboxVolumeLine(r.levels, r.withVolume, r.totalOI), "Open interest not read: there are no levels, with volume or without.");
    // An older reply that still carries such levels is not printed either.
    assert.doesNotMatch(killboxVolumeLine(r.levels, { callWall: 7465, putWall: 7455, gammaFlip: 7459.7 }, 0), /\d/);
  }
});

test("open interest that cannot be priced says so, and is not called a missing count", () => {
  const r = killboxRead(chain("$SPX", (c) => { c.volatility = -999; c.gamma = -999; c.bid = 0; c.ask = 0; }), "$SPX", T);
  assert.equal(r.dataState, "no_iv");
  assert.equal(r.contracts.priced, 0);
  assert.ok(r.contracts.unpriced > 100);
});

test("the card gives the line the open interest it rests on", () => {
  assert.match(readFileSync(new URL("../../client/src/components/Killbox.tsx", import.meta.url), "utf8"), /killboxVolumeLine\(data\.levels, data\.withVolume \?\? null, data\.totalOI\)/);
});

test("the with-volume line in all three states", () => {
  const a = { callWall: 7550, putWall: 7300, gammaFlip: 7462.82 };
  assert.match(killboxVolumeLine(a, null, 9), /no trading volume right now/);
  assert.match(killboxVolumeLine(a, { ...a, gammaFlip: 7463.1 }, 9), /does not move them/);
  assert.match(killboxVolumeLine(a, { callWall: 7465, putWall: null, gammaFlip: 7459.94 }, 9), /With 25% of the day's volume added: calming above 7,465, swing below none, turning point 7,459\.9\. Volume is not position/);
});
