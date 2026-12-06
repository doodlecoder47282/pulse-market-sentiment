import { test } from "node:test";
import assert from "node:assert/strict";
import { profileReadout, profileRow, tapeUsable, PROFILE_FIELDS } from "../../shared/cryptoProfile";
import type { ReplayRow } from "../../shared/cryptoReplay";

const row = (k: number, outcome: string, f: Record<string, unknown>, mcap = 40_000): ReplayRow => ({
  id: `r${k}`, detectedAt: 1_800_000_000_000 + k * 60_000, verdict: "WATCH", coinKey: `c${k}`, outcome,
  mcapAtSignal: mcap, liquidityAtSignal: 15_000, peakMcap: 41_000, features: f,
} as unknown as ReplayRow);

test("a number is listed only on a 2-standard-error gap that holds in the older and the newer coins", () => {
  const rows: ReplayRow[] = [];
  let k = 0;
  const tapeOk = (v: number) => ({ candles: { state: "ok", volumeTrend: v, minutesAfterSignal: 6, readAt: 1 } });
  // Interleaved in time so both periods carry the same pattern: above the middle 50% win, at or below it 10%.
  for (let j = 0; j < 120; j++) { const hi = j % 2 === 0, win = hi ? j % 4 === 0 : j % 20 === 1; rows.push(row(k++, win ? "DOUBLED" : "RUGGED", tapeOk(hi ? 2 + j / 1000 : 0.5))); }
  rows.push(row(k++, "NO_DATA", tapeOk(9)));                                             // no outcome: left out
  rows.push(row(k++, "DOUBLED", { candles: { state: "insufficient", volumeTrend: 9 } })); // unreadable tape
  rows.push(row(k++, "DOUBLED", { candles: { state: "ok", volumeTrend: 9, minutesAfterSignal: 40, readAt: 1 } })); // read too late
  const r = profileReadout(rows);
  assert.equal(r.priced, 122);
  const vt = r.separating.find((x) => x.key === "tape.volumeTrend")!;
  assert.deepEqual([vt.n, vt.high.n, vt.high.wins, vt.low.n, vt.low.wins, vt.separates, vt.steady], [120, 60, 30, 60, 6, "higher", true]);
  assert.ok((vt.gapSe as number) >= 2);
  assert.match(vt.line, /^recent volume against the stretch before \(1 = flat\): the higher half did better, in the older and the newer coins alike \(recorded on 120 of 122 coins with a known outcome\)\. Touched 2x or the target: higher half 30 of 60 \(50%\), lower half 6 of 60 \(10%\), a gap of 40 points \(\d+(\.\d)? standard errors\)\./);
  // The two numbers that hold the outcome are not compared at all.
  assert.equal(PROFILE_FIELDS.some((x) => x.key === "tape.minutesAfterSignal" || x.key === "bundle.stillHeldPct"), false);
  assert.equal(r.rest.find((x) => x.key === "bundle.windowPct")!.line, "supply bought in the launch window (%): not recorded on any coin with a known outcome.");
  assert.equal(r.caveats.length, 5);
});

test("a tape read after the coin's peak is not counted; a gap that flips between periods is not listed", () => {
  const base = { id: "a", detectedAt: 1, verdict: "WATCH", coinKey: "a", outcome: "DOUBLED", mcapAtSignal: 1, liquidityAtSignal: 1 };
  assert.equal(tapeUsable({ ...base, peakAt: 500, features: { candles: { state: "ok", minutesAfterSignal: 5, readAt: 400 } } } as unknown as ReplayRow), true);
  assert.equal(tapeUsable({ ...base, peakAt: 500, features: { candles: { state: "ok", minutesAfterSignal: 5, readAt: 600 } } } as unknown as ReplayRow), false);
  assert.equal(tapeUsable({ ...base, peakAt: 500, features: { candles: { state: "ok", minutesAfterSignal: 30, readAt: 400 } } } as unknown as ReplayRow), false);
  // Older coins: the high half wins. Newer coins: the low half wins by more. A gap in the whole, opposite ways by period.
  const rows: ReplayRow[] = [];
  let k = 0;
  for (let j = 0; j < 100; j++) { const hi = j % 2 === 0; rows.push(row(k++, (hi ? j % 6 === 0 : false) ? "DOUBLED" : "RUGGED", { score: hi ? 80 : 40 })); }
  for (let j = 0; j < 100; j++) { const hi = j % 2 === 0; rows.push(row(k++, (hi ? false : j % 2 === 1 && j % 4 !== 3 ? true : j % 4 === 3) ? "DOUBLED" : "RUGGED", { score: hi ? 80 : 40 })); }
  const sc = profileRow(PROFILE_FIELDS.find((x) => x.key === "score")!, rows);
  assert.equal(sc.steady, false);
  assert.equal(sc.separates, "not steady");
  assert.match(sc.line, /points the other way in one half of it, so it is not listed/);
});

test("an even split says no clear difference and gives both counts", () => {
  const rows: ReplayRow[] = [];
  for (let j = 0; j < 120; j++) rows.push(row(j, j % 4 === 0 ? "DOUBLED" : "RUGGED", { score: 40 + (j % 60) }));
  const sc = profileRow(PROFILE_FIELDS.find((x) => x.key === "score")!, rows);
  assert.equal(sc.separates, "no");
  assert.match(sc.line, /^the desk's score: no clear difference \(recorded on 120 of 120 coins with a known outcome\)\. Touched 2x or the target: higher half \d+ of \d+ \(\d+(\.\d)?%\), lower half \d+ of \d+ \(\d+(\.\d)?%\)\./);
});
