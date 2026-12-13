// The chart header says when its price is from, once the last bar is no longer current.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chartPriceNote } from "../../shared/chartPriceNote";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";

const at = (day: string, minutes: number) => etWallToEpochMs(day, minutes);

test("in session a current bar carries no note", () => {
  const bar = at("2026-12-01", 10 * 60) / 1000; // the 10:00 AM five-minute bar
  assert.equal(chartPriceNote(bar, "5m", at("2026-12-01", 10 * 60 + 3)), null);
  assert.equal(chartPriceNote(bar, "5m", at("2026-12-01", 10 * 60 + 25)), null, "its own length plus the margin");
  assert.equal(chartPriceNote(at("2026-12-01", 10 * 60) / 1000, "60m", at("2026-12-01", 11 * 60 + 15)), null);
});

test("before the open the note names the last session's bar", () => {
  const bar = at("2026-11-30", 15 * 60 + 55) / 1000;
  assert.equal(chartPriceNote(bar, "5m", at("2026-12-01", 6 * 60 + 51)), "last chart bar: Nov 30, 3:55 PM ET");
});

test("a stalled intraday chart is noted in session too", () => {
  const bar = at("2026-12-01", 10 * 60) / 1000;
  assert.equal(chartPriceNote(bar, "5m", at("2026-12-01", 10 * 60 + 26)), "last chart bar: Dec 1, 10:00 AM ET");
});

test("daily bars: today's bar has no note, an earlier day's is named by date only", () => {
  const today = at("2026-12-01", 60) / 1000; // stamped 1:00 AM ET (midnight Central)
  assert.equal(chartPriceNote(today, "1d", at("2026-12-01", 11 * 60)), null);
  assert.equal(chartPriceNote(at("2026-11-30", 60) / 1000, "1d", at("2026-12-01", 7 * 60)), "last chart bar: Nov 30");
  assert.equal(chartPriceNote(Date.UTC(2026, 10, 30) / 1000, "1d", at("2026-12-01", 7 * 60)), "last chart bar: Nov 30", "a midnight-UTC stamp stays on its day");
  // A weekly bar's stamp is the week's start, not the day its close is from: no note, never a wrong date.
  assert.equal(chartPriceNote(at("2026-11-30", 60) / 1000, "1wk", at("2026-12-03", 11 * 60)), null);
  assert.equal(chartPriceNote(at("2026-12-01", 60) / 1000, "1mo", at("2026-12-15", 11 * 60)), null);
});

test("no bar, no note", () => {
  assert.equal(chartPriceNote(null, "5m", Date.now()), null);
  assert.equal(chartPriceNote(NaN, "5m", Date.now()), null);
  assert.equal(chartPriceNote(0, "1d", Date.now()), null);
});

test("the chart header renders the note beside the price", () => {
  const d = readFileSync(new URL("../../client/src/components/chart/chartData.tsx", import.meta.url), "utf8");
  const c = readFileSync(new URL("../../client/src/components/chart/ChartPriceCard.tsx", import.meta.url), "utf8");
  assert.match(d, /note: chartPriceNote\(lastBar, ohlc\.interval, Date\.now\(\)\)/);
  assert.match(c, /data-testid="text-chart-price-note"/);
});
