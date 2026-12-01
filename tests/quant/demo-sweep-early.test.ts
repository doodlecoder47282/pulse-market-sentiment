// Sample data: every major has an unusual-volume contract from 15 minutes into the session, every day.
import test from "node:test";
import assert from "node:assert/strict";
import { demoChain } from "../../server/demoMarket";
import { etDate, addDays, etWallToEpochMs, isTradingDay } from "../../server/exchangeCalendar";

const unusual = (sym: string, day: string, minutes: number) => {
  const ms = etWallToEpochMs(day, minutes);
  const from = etDate(ms);
  const ch: any = demoChain({ symbol: sym, contractType: "ALL", strikeCount: 60, includeUnderlyingQuote: "true", fromDate: from, toDate: addDays(from, 7) }, ms);
  let hits = 0;
  for (const side of ["callExpDateMap", "putExpDateMap"]) for (const exp of Object.values(ch[side] ?? {})) for (const arr of Object.values(exp as any)) for (const c of arr as any[]) if (c.openInterest > 0 && c.totalVolume / c.openInterest >= 2 && c.totalVolume >= 100) hits++;
  return hits;
};

test("SPY has a sample sweep by 9:46 AM on every trading day of a month, 2026-12-01 included (the day the smoke test failed)", () => {
  let days = 0;
  for (let d = "2026-11-23"; d <= "2026-12-23"; d = addDays(d, 1)) {
    if (!isTradingDay(d)) continue;
    days++;
    assert.ok(unusual("SPY", d, 9 * 60 + 46) >= 1, `${d}: no unusual-volume contract at 9:46 AM`);
  }
  assert.ok(days >= 20);
  assert.ok(unusual("SPY", "2026-12-01", 10 * 60 + 11) >= 1);
});

test("before the sweep minute there is none: the block arrives 15 minutes in, not at the open", () => {
  assert.equal(unusual("SPY", "2026-12-01", 9 * 60 + 40), 0);
});
