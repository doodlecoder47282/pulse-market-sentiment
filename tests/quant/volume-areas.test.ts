import { test } from "node:test";
import assert from "node:assert/strict";
import { areasLine, barSlot, unusualBars, volumeAreas, MIN_OTHER_SESSIONS, UNUSUAL_MULTIPLE, MAX_AREA_PCT, type VolBar } from "../../shared/volumeAreas";

// Eight sessions, six slots each, 1,000 shares a bar at 100.00-100.10, except where a test says otherwise.
function tape(edit: (b: VolBar, d: number, s: number) => void = () => {}, days = 8): VolBar[] {
  const out: VolBar[] = [];
  for (let d = 0; d < days; d++) for (let s = 0; s < 6; s++) {
    const b: VolBar = { t: d * 86_400_000 + s * 300_000, high: 100.1, low: 100, close: 100.05, volume: s === 0 ? 5000 : 1000, day: `2026-12-${String(d + 1).padStart(2, "0")}`, slot: s };
    edit(b, d, s); out.push(b);
  }
  return out;
}

test("a bar is unusual against its own five minutes on the other sessions, so a busy open is not", () => {
  // Slot 0 trades 5,000 every day: five times the other slots, and not unusual.
  assert.deepEqual(unusualBars(tape()), []);
  const hot = unusualBars(tape((b, d, s) => { if (d === 3 && s === 2) b.volume = 4000; }));
  assert.equal(hot.length, 1);
  assert.deepEqual([hot[0].day, hot[0].slot, hot[0].usual, hot[0].multiple], ["2026-12-04", 2, 1000, 4]);
  // Just under the multiple: not unusual.
  assert.deepEqual(unusualBars(tape((b, d, s) => { if (d === 3 && s === 2) b.volume = 1000 * UNUSUAL_MULTIPLE - 1; })), []);
});

test("too few sessions is said, not guessed", () => {
  const v = volumeAreas(tape(() => {}, MIN_OTHER_SESSIONS), 100);
  assert.equal(v.state, "thin");
  assert.match(v.reason!, /only 5 sessions/);
  assert.deepEqual(v.areas, []);
  assert.equal(volumeAreas(tape(), null).state, "thin");
  assert.match(areasLine(v, "NVDA"), /^Not enough history/);
});

test("unusual dollars pile up where they traded: areas by price, with the days and bars behind them", () => {
  const bars = tape((b, d, s) => {
    // Two different days trade heavily around 104; one day around 97.
    if ((d === 2 || d === 5) && s === 3) { b.volume = 20_000; b.low = 104; b.high = 104.2; b.close = 104.1; }
    if (d === 6 && s === 4) { b.volume = 8_000; b.low = 97; b.high = 97.1; b.close = 97.05; }
  });
  const v = volumeAreas(bars, 100.05);
  assert.equal(v.state, "ok");
  assert.equal(v.unusualBars, 3);
  assert.equal(v.areas.length, 2);
  const [top, bottom] = v.areas;                       // highest price first
  // Edges sit on the 0.15% price steps, pulled in to traded prices: within one step of the bar's own range.
  assert.ok(top.low >= 104 && top.low < 104.16 && top.high === 104.2, `${top.low}-${top.high}`);
  assert.deepEqual([top.where, top.days, top.bars], ["above", 2, 2]);
  assert.deepEqual([bottom.where, bottom.days, bottom.bars], ["below", 1, 1]);
  assert.ok(top.dollars > bottom.dollars);
  assert.ok(v.shownShare > 0.97 && v.shownShare <= 1 + 1e-9, "the two areas hold nearly all the unusual dollars; a grazed step is left out");
  assert.ok(Math.abs(top.share + bottom.share - v.shownShare) < 1e-9);
  assert.ok(Math.abs(top.awayPct - (top.low / 100.05 - 1) * 100) < 1e-9);
  const line = areasLine(v, "NVDA");
  assert.match(line, /nearest area above NVDA is 104\.00 to 104\.20 \(\$4M on 2 days: Dec 3, Dec 6, 2026\), [34]\.\d% away/);
  assert.deepEqual(top.dayList, ["2026-12-03", "2026-12-06"]);
  assert.match(line, /nearest one below is 9[67]\.\d\d to 97\.10 \(\$\d+K on 1 day: Dec 7, 2026\), [23]\.\d% away/);
  assert.equal(/will|should|expect|support|resistance|buy|sell/i.test(line), false, "the sentence describes; it does not predict or advise");
});

test("a wide unusual bar does not become one giant area, and the price inside an area is said", () => {
  const v = volumeAreas(tape((b, d, s) => { if (d === 4 && s === 1) { b.volume = 30_000; b.low = 95; b.high = 105; b.close = 100; } }), 100);
  assert.ok(v.areas.length >= 1);
  for (const a of v.areas) assert.ok((a.high - a.low) / 100 <= MAX_AREA_PCT + 0.002, `area ${a.low}-${a.high} is capped`);
  assert.ok(v.areas.some((a) => a.where === "at") || v.areas.every((a) => a.where !== "at"));
  const inside = volumeAreas(tape((b, d, s) => { if (d === 4 && s === 1) b.volume = 9_000; }), 100.05);
  assert.equal(inside.areas[0].where, "at");
  assert.equal(inside.areas[0].awayPct, 0);
  assert.match(areasLine(inside, "SPY"), /^SPY is trading inside an unusual-volume area/);
});

test("nothing unusual gives no areas and says so; bad bars are dropped, never counted", () => {
  const v = volumeAreas(tape(), 100);
  assert.deepEqual([v.state, v.areas.length, v.unusualBars], ["ok", 0, 0]);
  assert.match(areasLine(v, "SPY"), /^No five-minute bar in SPY's last 8 sessions traded 3 times its usual volume/);
  const bad = volumeAreas(tape((b, d, s) => { if (d === 1 && s === 1) { b.volume = NaN; } if (d === 2 && s === 2) { b.low = 0; } }), 100);
  assert.equal(bad.barsRead, 46);
});

test("the last half hour is compared with other closes, so an early close does not make an area of itself", () => {
  const open = 0, m = 60_000, full = 390 * m, half = 210 * m;
  // Mid-session: minutes since the open, the same slot on both kinds of day.
  assert.equal(barSlot(open + 60 * m, open, full), barSlot(open + 60 * m, open, half));
  // The final bar of each day shares a slot; so does the bar 25 minutes before the close.
  assert.equal(barSlot(full - 5 * m, open, full), barSlot(half - 5 * m, open, half));
  assert.equal(barSlot(full - 30 * m, open, full), barSlot(half - 30 * m, open, half));
  // 12:55 PM on a full day is an ordinary slot, not the half day's close.
  assert.notEqual(barSlot(open + 205 * m, open, full), barSlot(open + 205 * m, open, half));
  assert.notEqual(barSlot(full - 35 * m, open, full), barSlot(full - 30 * m, open, full));
});

test("a heavy step kept out by the width cap seeds its own area, and the share shown is stated", () => {
  const v = volumeAreas(tape((b, d, s) => { if (d === 4 && s === 1) { b.volume = 30_000; b.low = 95; b.high = 105; b.close = 100; } }), 100);
  assert.ok(v.areas.length >= 2, "an even ten-point bar is several capped areas, not one with the rest dropped");
  const sum = v.areas.reduce((x, a) => x + a.dollars, 0);
  assert.ok(Math.abs(v.shownShare - sum / v.unusualDollars) < 1e-9);
  assert.ok(v.shownShare > 0.5 && v.shownShare <= 1 + 1e-9);
});

test("the sums hold on a random tape: nothing counted twice, nothing invented", () => {
  let seed = 42; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const bars: VolBar[] = []; let p = 250;
  for (let d = 0; d < 10; d++) for (let s = 0; s < 78; s++) {
    p += (rnd() - 0.5) * 0.8;
    const spread = 0.1 + rnd() * 0.6, vol = Math.round((s < 2 || s > 75 ? 400_000 : 90_000) * (0.5 + rnd()) * (rnd() < 0.03 ? 3 + rnd() * 6 : 1));
    bars.push({ t: d * 86_400_000 + s * 300_000, high: p + spread, low: p - spread, close: p, volume: vol, day: `2026-11-${String(10 + d)}`, slot: s });
  }
  const hot = unusualBars(bars);
  // Checked the long way: each unusual bar really is 3x the median of its slot on the other nine sessions.
  for (const h of hot) {
    const others = bars.filter((b) => b.slot === h.slot && b.day !== h.day).map((b) => b.volume).sort((a, b) => a - b);
    assert.equal(others.length, 9);
    const median9 = others[4];
    assert.equal(h.usual, median9);
    assert.ok(h.volume >= 3 * median9);
  }
  assert.ok(hot.length > 5, "the tape has unusual bars to test with");
  const v = volumeAreas(bars, p);
  const dollarsLongWay = hot.reduce((s, b) => s + b.volume * (b.high + b.low + b.close) / 3, 0);
  assert.ok(Math.abs(v.unusualDollars - dollarsLongWay) < 1e-6 * dollarsLongWay);
  const sorted = v.areas.slice().sort((a, b) => a.low - b.low);
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    assert.ok(a.low <= a.high && a.dollars > 0 && a.days >= 1 && a.days === a.dayList.length && a.bars >= a.days);
    if (i > 0) assert.ok(sorted[i - 1].high <= a.low + 1e-9, "areas do not overlap");
    assert.ok(a.where === "at" ? a.low <= p && p <= a.high : a.where === "above" ? a.low > p : a.high < p);
    assert.ok(a.awayPct >= 0);
  }
  const listed = v.areas.reduce((s, a) => s + a.dollars, 0);
  assert.ok(listed <= v.unusualDollars * (1 + 1e-9), "the areas never hold more than the unusual bars traded");
  assert.ok(Math.abs(v.areas.reduce((s, a) => s + a.share, 0) - v.shownShare) < 1e-9);
  assert.ok(v.unusualDollars < v.allDollars);
});

test("a bar's dollars go to each price step in proportion to the part of its range inside the step", () => {
  // One unusual bar from 100.00 to 100.40 at a last price of 100: steps are 0.15 wide, so it covers
  // 100.00-100.05 (1/8 of the range), 100.05-100.20 (3/8), 100.20-100.35 (3/8) and 100.35-100.40 (1/8).
  const v = volumeAreas(tape((b, d, s) => { if (d === 4 && s === 2) { b.volume = 10_000; b.low = 100; b.high = 100.4; b.close = 100.2; } else { b.low = 90; b.high = 90.05; b.close = 90; } }), 100);
  assert.equal(v.unusualBars, 1);
  const a = v.areas[0];
  // The two full steps join (equal weight); each grazed end holds a third of a full step, which clears the
  // quarter rule, so the whole bar is one area and every dollar is in it.
  assert.ok(Math.abs(a.low - 100) < 1e-9 && Math.abs(a.high - 100.4) < 1e-9, `${a.low}-${a.high}`);
  assert.ok(Math.abs(a.dollars - v.unusualDollars) < 1e-6 * v.unusualDollars);
  assert.ok(Math.abs(v.shownShare - 1) < 1e-9);
});
