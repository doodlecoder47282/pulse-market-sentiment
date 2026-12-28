// Net premium over longer time frames (owner review, Dec 20, 2026, R-C16): the kept session rows, the gap rule and its
// record with n, and an independent recount of the net premium sums from raw rows.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { premiumRollup, type PremiumRow } from "../../shared/netPremium";
import { nextTradingDay, sessionCloseMs, sessionOpenMs } from "../../shared/exchangeCalendar";
import { createPremiumReader, type SqlDb } from "../../server/premiumRecord";
import { sampleRows } from "../../server/netPremiumSample";
import { wordCount } from "../../shared/aiContext";
import { hasBannedWord } from "../../shared/activeFlow";
import {
  gapFaceLine, gapRecord, historyChip, historyDetailLines, historyView, sessionCoveredPct, tallyLine, GAP_MIN_PRIOR, HISTORY_SESSIONS, type PremiumDay,
} from "../../shared/premiumHistory";
import { initPremiumDaily, keepFinishedDays, readPremiumDays, savePremiumDays, setCloses, type HistoryDb } from "../../server/premiumHistory";

// Consecutive trading days from Oct 5, 2026.
const DAYS: string[] = ["2026-10-05"];
while (DAYS.length < 45) DAYS.push(nextTradingDay(DAYS[DAYS.length - 1]));
const day = (i: number) => DAYS[i];
const d = (i: number, netCall: number, netPut: number, close: number | null): PremiumDay => ({ day: day(i), netCall, netPut, total: Math.abs(netCall) + Math.abs(netPut), classifiedPct: 80, steps: 100, close, firstMs: 1, lastMs: 2, coveredPct: 100 });

test("calculation check: net premium recounted from raw rows, a second way, equals the roll-up (calls and puts apart)", () => {
  const now = Date.parse("2026-12-11T20:30:00Z");
  for (const sym of ["SPY", "NVDA", "$SPX"]) {
    const rows: PremiumRow[] = sampleRows(sym, now, 5);
    const t = premiumRollup(rows, "5D");
    // The rule written out again here, not imported: a step's premium goes to the ask when its last trade is at or near
    // the ask (on the ask's side of the middle) or above the middle, to the bid when at or near the bid (on its side) or below
    // the middle; at the middle exactly it goes to neither (calculation check F1, Dec 27, 2026).
    let nc = 0, np = 0, total = 0, between = 0;
    for (const r of rows) {
      if (!(r.vol > 0)) continue;
      total += r.prem;
      const ok = r.bid != null && r.ask != null && r.last != null && r.ask > 0 && r.ask >= r.bid && r.last > 0;
      if (!ok) { between += r.prem; continue; }
      const eps = Math.max(0.01, 0.02 * (r.ask! - r.bid!)), mid = (r.ask! + r.bid!) / 2;
      const sign = r.last! >= r.ask! - eps - 1e-9 && r.last! > mid + 1e-9 ? 1 : r.last! <= r.bid! + eps + 1e-9 && r.last! < mid - 1e-9 ? -1 : r.last! > mid + eps ? 1 : r.last! < mid - eps ? -1 : 0;
      if (sign === 0) between += r.prem;
      else if (r.side === "C") nc += sign * r.prem; else np += sign * r.prem;
    }
    assert.ok(Math.abs(t.netCall - nc) < 1e-6 * Math.max(1, Math.abs(nc)), `${sym} net call`);
    assert.ok(Math.abs(t.netPut - np) < 1e-6 * Math.max(1, Math.abs(np)), `${sym} net put`);
    assert.ok(Math.abs(t.total - total) < 1e-6 * Math.max(1, total), `${sym} total`);
    assert.ok(Math.abs(t.unclassified - between) < 1e-6 * Math.max(1, between), `${sym} unclassified`);
    // The five sessions add up to the range.
    assert.ok(Math.abs(t.sessions.reduce((a, s) => a + s.netCall, 0) - t.netCall) < 1e-6 * Math.max(1, Math.abs(nc)));
  }
});

test("the gap rule: widened above the average of the sessions before it, narrowed below, graded on the next close", () => {
  const days = [d(0, 10, 0, 100), d(1, 10, 0, 101), d(2, 10, 0, 102), d(3, 30, 0, 100), d(4, 2, 0, 103), d(5, 12, 4, null)];
  const r = gapRecord(days);
  assert.equal(r.rows.length, 3, `no label before ${GAP_MIN_PRIOR} earlier sessions`);
  assert.deepEqual(r.rows.map((x) => [x.day, x.label]), [[day(3), "widened"], [day(4), "narrowed"], [day(5), "narrowed"]]);
  assert.ok(Math.abs(r.rows[0].nextPct! - 3) < 1e-9, "close 100, next session 103");
  assert.equal(r.rows[1].nextPct, null, "the next close is not read");
  assert.deepEqual([r.widened.n, r.widened.up, r.narrowed.n, r.pending], [1, 1, 0, 2]);
  assert.equal(tallyLine("widened", r.widened), "Widened: the next session closed higher 1 time, lower 0 (n=1), average +3.00%.");
  assert.equal(tallyLine("narrowed", r.narrowed), "Narrowed: not read (no graded session yet, n=0).");
});

test("the longer views say how many sessions are kept; not read with no row; faces stay short and clean in every state", () => {
  const none = historyView("NVDA", "1M", []);
  assert.equal(none.state, "not_read");
  assert.equal(historyChip(none), "not read");
  const thin = historyView("NVDA", "1Y", [d(0, 5, 1, 100), d(1, 6, 2, 101)]);
  assert.equal(thin.state, "thin");
  assert.equal(historyChip(thin), `2 of ${HISTORY_SESSIONS["1Y"]} sessions`);
  assert.match(thin.reason!, /began on Oct 5, 2026 and has no backfill/);
  const many = Array.from({ length: 40 }, (_, i) => d(i, 10 + (i % 7) * 3, (i % 5) * 2, 100 + (i % 9)));
  const full = historyView("NVDA", "1M", many);
  assert.equal(full.state, "ok");
  assert.equal(full.days.length, 21);
  assert.equal(full.days[20].day, day(39), "the newest sessions");
  for (const v of [none, thin, full, historyView("NVDA", "3M", many)]) {
    const face = gapFaceLine(v);
    assert.ok(wordCount(face) <= 20, `${wordCount(face)} words: ${face}`);
    for (const l of [face, ...historyDetailLines(v)]) assert.ok(!hasBannedWord(l), l);
    assert.ok(historyDetailLines(v).some((l) => /n=/.test(l)) || v.state === "not_read");
  }
  assert.match(gapFaceLine(full), /\(n=\d+\)/, "every count carries its n");
});

test("the kept rows: saved once a session, a later save keeps the close, closes are filled where missing", () => {
  const db = new DatabaseSync(":memory:") as unknown as HistoryDb;
  assert.ok(initPremiumDaily(db));
  savePremiumDays(db, "NVDA", [d(0, 5, 1, null), d(1, 6, 2, 101)], 1);
  setCloses(db, "NVDA", new Map([[day(0), 99.5], [day(1), 555]]));
  savePremiumDays(db, "NVDA", [d(1, 7, 2, null)], 2);
  const rows = readPremiumDays(db, "NVDA");
  assert.deepEqual(rows.map((r) => [r.day, r.netCall, r.close]), [[day(0), 5, 99.5], [day(1), 7, 101]]);
  assert.deepEqual(readPremiumDays(db, "SPY"), []);
});

test("only the next trading day grades a session: a later kept row is not the next session (review of PR #389)", () => {
  const days = [d(0, 10, 0, 100), d(1, 10, 0, 100), d(2, 10, 0, 100), d(3, 30, 0, 100), { ...d(30, 2, 0, 140) }];
  const r = gapRecord(days);
  assert.deepEqual(r.rows.map((x) => [x.day, x.nextPct, x.next]), [[day(3), null, "not_kept"]], "and the far row has no recent sessions to compare with");
  assert.deepEqual([r.widened.n, r.notKept, r.pending], [0, 1, 0]);
  assert.ok(historyDetailLines(historyView("NVDA", "1Y", days)).some((l) => /next session not kept/.test(l)));
  // Friday to Monday is the next trading day.
  const wk = [5, 6, 7, 8, 9, 10].map((i) => d(i, i === 9 ? 30 : 10, 0, 100 + i));
  assert.equal(new Date(`${day(9)}T12:00:00Z`).getUTCDay(), 5);
  assert.equal(gapRecord(wk).rows[0].next, "graded");
});

test("part-recorded sessions are in no average and get no label, and the card says how many", () => {
  const open = sessionOpenMs("2026-12-11")!, close = sessionCloseMs("2026-12-11")!;
  const every = (min: number, from = open, to = close) => { const a: number[] = []; for (let t = from; t < to; t += min * 60_000) a.push(t); return a; };
  assert.equal(sessionCoveredPct(every(5), open, close), 100);
  assert.equal(sessionCoveredPct(every(10), open, close), 100, "the ten-minute recorder covers the session");
  const hour = sessionCoveredPct(every(5, close - 3_600_000), open, close);
  assert.ok(hour > 14 && hour < 17, `one hour of six and a half: ${hour}`);
  assert.ok(sessionCoveredPct([open, open + 5 * 60_000, close - 5 * 60_000], open, close) < 5, "two ends and a hole between is not a full session");
  assert.equal(sessionCoveredPct([], open, close), 0);
  const days = [d(0, 10, 0, 100), d(1, 10, 0, 100), { ...d(2, 1, 0, 100), coveredPct: 15 }, d(3, 10, 0, 100), { ...d(4, 0.5, 0, 100), coveredPct: 20 }, d(5, 11, 0, 100), d(6, 9, 0, 101)];
  const r = gapRecord(days);
  assert.equal(r.partial, 2);
  assert.deepEqual(r.rows.map((x) => [x.day, x.label, x.usual]), [[day(5), "widened", 10], [day(6), "narrowed", 10.25]], "the thin sessions moved no average");
  assert.match(gapFaceLine(historyView("NVDA", "1M", days)), /2 partial days left out\.$/);
});

test("finished sessions are saved one at a time with the server free between them, and never read twice", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE contract_vol_5m(day TEXT,occ TEXT,step INTEGER,symbol TEXT,expiry TEXT,strike REAL,side TEXT,vol INTEGER,cum INTEGER,baseline INTEGER,oi INTEGER,last REAL,prem REAL,bid REAL,ask REAL,PRIMARY KEY(day,occ,step))");
  const now = Date.parse("2026-12-11T23:30:00Z");
  const ins = db.prepare("INSERT INTO contract_vol_5m (day,occ,step,symbol,expiry,strike,side,vol,cum,baseline,oi,last,prem,bid,ask) VALUES (?,?,?,?,?,?,?,?,0,?,?,?,?,?,?)");
  const src = sampleRows("NVDA", now, 5);
  for (const r of src) ins.run(r.day, r.occ, r.step, r.symbol, r.expiry, r.strike, r.side, r.vol, r.baseline, r.oi ?? null, r.last, r.prem, r.bid, r.ask);
  const real = createPremiumReader(db as unknown as SqlDb);
  let turn = 0, stop = false;
  const tick = () => { turn++; if (!stop) setImmediate(tick); };
  const reads: number[] = [];
  const reader = { heldDays: real.heldDays, dayPart: (...a: Parameters<typeof real.dayPart>) => { reads.push(turn); return real.dayPart(...a); } };
  assert.ok(initPremiumDaily(db as unknown as HistoryDb));
  setImmediate(tick);
  assert.equal(await keepFinishedDays(db as unknown as HistoryDb, reader, "NVDA", now, 2), 5);
  assert.equal(new Set(reads).size, 5, "every session read in a turn of its own");
  assert.equal(await keepFinishedDays(db as unknown as HistoryDb, reader, "NVDA", now, 2), 0);
  stop = true;
  assert.equal(reads.length, 5, "a saved session is not read again");
  const kept = readPremiumDays(db as unknown as HistoryDb, "NVDA");
  const t = premiumRollup(src, "5D");
  assert.ok(Math.abs(kept.reduce((a, x) => a + x.netCall, 0) - t.netCall) < 1e-3 && kept.every((x) => x.coveredPct > 85 && x.firstMs! < x.lastMs!));
});
