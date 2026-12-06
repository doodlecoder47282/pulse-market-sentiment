import { test } from "node:test";
import assert from "node:assert/strict";
import { profileReadout, profileRow, PROFILE_FIELDS } from "../../shared/cryptoProfile";
import type { ReplayRow } from "../../shared/cryptoReplay";

const row = (k: number, outcome: string, f: Record<string, unknown>, mcap = 40_000): ReplayRow => ({
  id: `r${k}`, detectedAt: 1_800_000_000_000 + k * 60_000, verdict: "WATCH", coinKey: `c${k}`, outcome,
  mcapAtSignal: mcap, liquidityAtSignal: 15_000, peakMcap: 41_000, features: f,
} as unknown as ReplayRow);

test("a number separates only when both halves are big enough and their win shares differ by the screen", () => {
  const rows: ReplayRow[] = [];
  let k = 0;
  // Volume trend: 60 coins above the middle with 30 winners, 60 at or below with 6.
  for (let j = 0; j < 60; j++) rows.push(row(k++, j < 30 ? "DOUBLED" : "RUGGED", { candles: { state: "ok", volumeTrend: 2 + j / 100, minutesAfterSignal: 6 } }));
  for (let j = 0; j < 60; j++) rows.push(row(k++, j < 6 ? "HIT_5M" : "DEAD", { candles: { state: "ok", volumeTrend: 0.5, minutesAfterSignal: 6 } }));
  rows.push(row(k++, "NO_DATA", { candles: { state: "ok", volumeTrend: 9 } })); // no outcome: left out
  rows.push(row(k++, "DOUBLED", { candles: { state: "insufficient", volumeTrend: 9 } })); // unreadable tape: not counted for the tape
  const r = profileReadout(rows);
  assert.equal(r.priced, 121);
  const vt = r.separating.find((x) => x.key === "tape.volumeTrend")!;
  assert.deepEqual([vt.n, vt.high.n, vt.high.wins, vt.high.share, vt.low.n, vt.low.wins, vt.low.share, vt.separates], [120, 60, 30, 50, 60, 6, 10, "higher"]);
  assert.match(vt.line, /^recent volume against the stretch before \(1 = flat\): the higher half did better\. Touched 2x or the target: higher half 30 of 60 \(50%\), lower half 6 of 60 \(10%\)\./);
  // Every coin had the same minutes-after-signal: all tie at the median, the higher half is empty, nothing is claimed.
  const late = r.rest.find((x) => x.key === "tape.minutesAfterSignal")!;
  assert.equal(late.separates, "too few");
  assert.equal(late.high.n, 0);
  // Not recorded anywhere: said, not zero.
  assert.equal(r.rest.find((x) => x.key === "bundle.windowPct")!.line, "supply bought in the launch window (%): not recorded on any coin with a known outcome.");
  assert.equal(r.caveats.length, 4);
});

test("an even split says no clear difference and gives both counts", () => {
  const rows: ReplayRow[] = [];
  for (let j = 0; j < 120; j++) rows.push(row(j, j % 4 === 0 ? "DOUBLED" : "RUGGED", { score: 40 + (j % 60) }));
  const sc = profileRow(PROFILE_FIELDS.find((x) => x.key === "score")!, rows);
  assert.equal(sc.separates, "no");
  assert.match(sc.line, /^the desk's score: no clear difference\. Touched 2x or the target: higher half \d+ of \d+ \(\d+(\.\d)?%\), lower half \d+ of \d+ \(\d+(\.\d)?%\)\./);
});
