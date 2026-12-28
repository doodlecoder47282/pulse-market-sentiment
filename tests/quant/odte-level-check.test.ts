// The second, separate calculation of the SPX 0DTE levels: its own math against known values, and against
// the first calculation's own functions on a made-up chain.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkErf, checkNormCdf, checkPrice, checkSolveSigma, checkSigma, checkGamma, recomputeLevels, summarizeRecheck, compareLevels, levelCheckLine,
  type CheckContract,
} from "../../shared/odteLevelCheck";
import { gamma as firstGamma, bsPrice as firstPrice, impliedVol as firstSolve } from "../../server/greeks";

const near = (a: number, b: number, tol: number, msg?: string) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} ${a} vs ${b}`);

test("the normal distribution matches published values", () => {
  near(checkErf(0.5), 0.5204998778130465, 1e-13);
  near(checkErf(1), 0.8427007929497149, 1e-13);
  near(checkErf(2.5), 0.9995930479825550, 1e-13);
  near(checkErf(3.5), 0.9999992569016276, 1e-13);
  near(checkErf(-1), -0.8427007929497149, 1e-13);
  near(checkNormCdf(0), 0.5, 1e-15);
  near(checkNormCdf(1.959963984540054), 0.975, 1e-12);
  near(checkNormCdf(-3), 0.0013498980316301, 1e-13);
  near(checkNormCdf(-6), 9.865876450377e-10, 1e-18);
});

test("the option price matches a textbook case and put-call parity", () => {
  // Hull: S 42, K 40, r 10%, sigma 20%, T 0.5 -> call 4.76, put 0.81.
  near(checkPrice(42, 40, 0.2, 0.5, 0.1, 0, "C"), 4.7594, 5e-4);
  near(checkPrice(42, 40, 0.2, 0.5, 0.1, 0, "P"), 0.8086, 5e-4);
  const S = 7345, K = 7360, T = 0.3 / 365, r = 0.05, q = 0.013, s = 0.14;
  const c = checkPrice(S, K, s, T, r, q, "C"), p = checkPrice(S, K, s, T, r, q, "P");
  near(c - p, S * Math.exp(-q * T) - K * Math.exp(-r * T), 1e-9, "parity");
});

test("the two calculations' formulas agree with each other on same-day SPX contracts", () => {
  const S = 7345, T = 6 / 24 / 365;
  for (const K of [7250, 7300, 7340, 7345, 7350, 7400, 7450]) {
    for (const s of [0.08, 0.15, 0.4]) {
      near(checkGamma(S, K, s, T, 0.05, 0.013), firstGamma(S, K, s, T, 0.05, 0.013), 1e-12, `gamma ${K} ${s}`);
      // Prices agree to a tenth of a cent on a 7,345 index: the first calculation's normal distribution is an
      // approximation good to about seven decimal places, this one's to thirteen.
      for (const side of ["C", "P"] as const) near(checkPrice(S, K, s, T, 0, 0, side), firstPrice(S, K, s, T, 0, 0, side), 1e-3, `price ${K} ${s} ${side}`);
    }
  }
});

test("the volatility solver recovers the volatility it was priced with, and agrees with the first solver", () => {
  const S = 7345, T = 5 / 24 / 365;
  for (const [K, side] of [[7345, "C"], [7360, "C"], [7330, "P"], [7300, "P"]] as const) {
    const px = checkPrice(S, K, 0.16, T, 0, 0, side);
    const mine = checkSolveSigma(px, S, K, T, 0, 0, side)!;
    near(mine, 0.16, 1e-9, `${K}`);
    near(mine, firstSolve(px, S, K, T, 0, 0, side)!, 2e-4, `first solver ${K}`);
  }
  assert.equal(checkSolveSigma(0, S, 7345, T, 0, 0, "C"), null);
  assert.equal(checkSolveSigma(400, S, 7345, T, 0, 0, "C"), null, "a price no volatility in range can give");
  assert.equal(checkSolveSigma(1, S, 7300, T, 0, 0, "C"), null, "under what the option is worth if exercised now");
});

test("a contract's volatility: solved from a two-sided quote inside three days, Schwab's figure otherwise", () => {
  const S = 7345, T = 5 / 24 / 365;
  const px = checkPrice(S, 7360, 0.16, T, 0, 0, "C");
  const base: CheckContract = { strike: 7360, side: "C", weight: 100, bid: px - 0.05, ask: px + 0.05, vendorIv: 0.3, T };
  near(checkSigma(base, S, 0, 0), 0.16, 1e-6);
  assert.equal(checkSigma({ ...base, bid: 0 }, S, 0, 0), 0.3, "no bid: not a quote");
  assert.equal(checkSigma({ ...base, bid: null }, S, 0, 0), 0.3);
  assert.equal(checkSigma({ ...base, T: 10 / 365 }, S, 0, 0), 0.3, "past three days");
  assert.equal(checkSigma({ ...base, bid: 399, ask: 401 }, S, 0, 0), 0.3, "an unsolvable quote falls back");
});

// A made-up same-day chain around 7,345: calls heavy at 7,400, puts heavy at 7,300, with quotes priced at 15%.
function chain(spot = 7345): CheckContract[] {
  const T = 6 / 24 / 365;
  const out: CheckContract[] = [];
  for (let K = 7200; K <= 7500; K += 5) {
    const callOi = K === 7400 ? 60000 : K === 7350 ? 2500 : K > spot ? 600 : 150;
    const putOi = K === 7300 ? 8000 : K === 7340 ? 3000 : K < spot ? 700 : 100;
    for (const [side, oi] of [["C", callOi], ["P", putOi]] as const) {
      const px = checkPrice(spot, K, 0.15, T, 0, 0, side);
      const quoted = px > 0.1;
      out.push({ strike: K, side, weight: oi, bid: quoted ? px * 0.98 : 0, ask: quoted ? px * 1.02 : 0.05, vendorIv: 0.15, T });
    }
  }
  return out;
}

test("on a made-up chain the check finds the ceiling at the call-heavy strike and a turning point between the two sides", () => {
  const re = recomputeLevels({ spot: 7345, contracts: chain(), r: 0.05, q: 0.013 });
  assert.equal(re.ceiling, 7400);
  assert.ok(re.pin != null && Math.abs(re.pin - 7345) / 7345 <= 0.015);
  assert.ok(re.turningPoint != null && re.turningPoint > 7300 && re.turningPoint < 7400, String(re.turningPoint));
  assert.ok(re.priced >= 10);
  // The carry in the volatility solve moves the turning point by well under a point on a same-day chain.
  assert.ok(Math.abs(re.turningPoint! - re.turningPointSameVol!) < 1, `${re.turningPoint} ${re.turningPointSameVol}`);
});

test("fewer than ten priced contracts: no levels are named", () => {
  const re = recomputeLevels({ spot: 7345, contracts: chain().slice(0, 6), r: 0.05, q: 0.013 });
  assert.deepEqual([re.pin, re.ceiling, re.floor, re.turningPoint], [null, null, null, null]);
});

test("the comparison: the same answers match; a moved level or a changed exposure is named", () => {
  const re = recomputeLevels({ spot: 7345, contracts: chain(), r: 0.05, q: 0.013 });
  const sum = summarizeRecheck(re.strikes, re);
  const served = { pin: re.pin, ceiling: re.ceiling, floor: re.floor, turningPoint: Math.round(re.turningPoint!) };
  const ok = compareLevels(served, sum, "close magnet");
  assert.equal(ok.state, "match");
  assert.match(ok.sentence, /^Checked: a second, separate calculation from the same [\d,]+ priced contracts gives the same ceiling, floor, close magnet and turning point\.$/);
  assert.equal(sum.worstStrike?.sharePct, 0);

  const moved = compareLevels({ ...served, ceiling: 7405 }, sum);
  assert.equal(moved.state, "differs");
  assert.match(moved.sentence, /^Check failed: .*ceiling: shown 7,405, the check gives 7,400/);

  assert.equal(compareLevels({ ...served, turningPoint: served.turningPoint + 3 }, sum).state, "differs");

  // A whole-dollar rounding of each exposure (how the forward serves them) is far inside the tolerance.
  const rounded = summarizeRecheck(re.strikes.map((s) => ({ strike: s.strike, gex: Math.round(s.gex) })), re);
  assert.equal(compareLevels(served, rounded).state, "match");

  const bent = summarizeRecheck(re.strikes.map((s) => (s.strike === 7400 ? { ...s, gex: s.gex * 1.05 } : s)), re);
  const bentCheck = compareLevels(served, bent);
  assert.equal(bentCheck.state, "differs");
  assert.equal(bent.worstStrike?.strike, 7400);
  assert.match(bentCheck.sentence, /the exposure at 7,400 differs by/);

  // A strike one calculation has and the other lacks counts as a difference of its whole exposure.
  const missing = summarizeRecheck(re.strikes.filter((s) => s.strike !== 7400), re);
  assert.equal(missing.worstStrike?.strike, 7400);
  assert.equal(compareLevels(served, missing).state, "differs");

  assert.equal(compareLevels({ ...served, floor: null }, { ...sum, floor: null }).rows[1].match, true, "no floor on both sides is agreement");
});

test("no check is said as no check, never as a match", () => {
  assert.match(levelCheckLine(null), /^Not checked: /);
  assert.match(levelCheckLine(undefined), /have not been compared/);
});

test("a near tie between two qualifying strikes is said as a near tie; anything else still fails", () => {
  // 7,405 given the same calls as 7,400 would carry less (it is further away), so give it a little more
  // until the check's own exposures put the two within a tenth of a percent.
  const base = chain();
  const at = (K: number, list: CheckContract[]) => recomputeLevels({ spot: 7345, contracts: list, r: 0.05, q: 0.013 }).strikes.find((s) => s.strike === K)!.gex;
  const perContract = (at(7405, base.map((c) => (c.strike === 7405 && c.side === "C" ? { ...c, weight: c.weight + 1000 } : c))) - at(7405, base)) / 1000;
  const need = (at(7400, base) * 0.9995 - at(7405, base)) / perContract;
  const tiedChain = base.map((c) => (c.strike === 7405 && c.side === "C" ? { ...c, weight: c.weight + need } : c));
  const re = recomputeLevels({ spot: 7345, contracts: tiedChain, r: 0.05, q: 0.013 });
  assert.equal(re.ceiling, 7400);
  assert.deepEqual([...re.ties.ceiling].sort(), [7400, 7405]);
  const sum = summarizeRecheck(re.strikes, re);
  const served = { pin: re.pin, floor: re.floor, turningPoint: re.turningPoint == null ? null : Math.round(re.turningPoint), spot: 7345 };
  const t = compareLevels({ ...served, ceiling: 7405 }, sum);
  assert.equal(t.rows[0].nearTie, true);
  assert.equal(t.rows[0].match, true);
  assert.match(t.sentence, /with a near tie on the ceiling \(7,405 shown; 7,400 is as large to within a tenth of a percent\)/);
  // A strike that is not a tie by the check's own numbers fails, however it is dressed.
  for (const wrong of [7410, 7300, 7345, 7500]) {
    const w = compareLevels({ ...served, ceiling: wrong }, sum);
    assert.equal(w.rows[0].match, false, String(wrong));
    assert.match(w.sentence, /^Check failed: .*The levels shown may be wrong\.$/);
    assert.doesNotMatch(w.sentence, /care|resolved/);
  }
  // On the plain chain nothing ties with 7,400.
  assert.deepEqual(recomputeLevels({ spot: 7345, contracts: base, r: 0.05, q: 0.013 }).ties.ceiling, [7400]);
});

test("two sign changes about equally far from the price: either is accepted as the turning point, with a note", () => {
  const sum = { priced: 50, pin: null, ceiling: null, floor: null, turningPoint: 7335.2, turningPointSameVol: 7335.2, crossings: [7335.2, 7355.1], ties: { ceiling: [], floor: [], pin: [] }, worstStrike: null };
  const a = compareLevels({ pin: null, ceiling: null, floor: null, turningPoint: 7355, spot: 7345 }, sum);
  assert.equal(a.rows[3].nearTie, true);
  assert.equal(a.state, "match");
  const b = compareLevels({ pin: null, ceiling: null, floor: null, turningPoint: 7375, spot: 7345 }, { ...sum, crossings: [7335.2, 7375.1] });
  assert.equal(b.state, "differs", "a sign change 20 points further out is not a tie");
});

test("the basis names what the two calculations share and what is not checked, and claims no proof", async () => {
  const LEVEL_CHECK_BASIS = (await import("../../shared/odteLevelCheck")).levelCheckBasis("close magnet");
  for (const w of ["open interest", "volume", "volatility", "index price", "which expiry", "time left to settlement", "how many contracts each one counts for", "same in both by design", "pockets", "with-volume levels"]) assert.ok(LEVEL_CHECK_BASIS.includes(w), w);
  assert.doesNotMatch(LEVEL_CHECK_BASIS, /proves|Every level|verified|correct/i);
});

