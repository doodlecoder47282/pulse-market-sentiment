// Master list X15, step 1: the option map can be built on open interest alone, and the route serves that
// beside the levels it serves today, so the change can be measured on live data before it is made.
import test from "node:test";
import assert from "node:assert/strict";
import { LOOK_EARLIER_COUNT, LOOK_RECORD } from "../../shared/worthALook";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("open interest alone is the served weighting; the blend is a named comparison and a labelled fallback", () => {
  const f = read("server/odteForward.ts");
  assert.match(f, /const contractWeight = \(oi: number, vol: number\) => \(weightMode === "oi" \? oi : oi \+ vol \* HYBRID_VOLUME_WEIGHT\);/);
  assert.match(f, /const weight = contractWeight\(oi, vol\);/);
  assert.equal((f.match(/vol \* HYBRID_VOLUME_WEIGHT|totalVolume\) \|\| 0\) \* HYBRID_VOLUME_WEIGHT/g) ?? []).length, 1, "no second place blends volume in");
  // No mode given: open interest first, the blend only when open interest cannot sign the map, and it says so.
  assert.match(f, /const oi = await buildOdteForwardWith\(symbolIn, nowMs, depsIn, pick, "oi"\);/);
  assert.match(f, /if \(oi\.status !== 200 \|\| \(oi\.body as any\)\?\.gexValid !== false\) return oi;/);
  assert.match(f, /weightFallback: "open_interest_not_posted"/);
});

test("both views carry the with-volume levels and both cards name the two readings", () => {
  const r = read("server/routes.ts");
  assert.match(r, /withVolume: await oiOnlyLevels\("week", b\)/);
  assert.match(r, /withVolume: await oiOnlyLevels\("nearest", fwd\.body\)/);
  assert.match(r, /buildOdteForward\(symbol, Date\.now\(\), undefined, pick, "hybrid"\)/);
  assert.match(r, /if \(hit && hit\.fp === fp\) return hit\.levels;/);
  const c = read("client/src/components/OiOnlyCompare.tsx");
  assert.match(c, /The levels above count open interest alone: positions as of the last close\./);
  assert.match(c, /Trading is not position/);
  assert.match(read("client/src/components/TodayCard.tsx"), /<WithVolumeCompare served=/);
  assert.match(read("client/src/components/TodayWeek.tsx"), /testId="today-week-with-volume"/);
});

test("the inputs behind the levels are on the card: read time, contracts priced, open interest, volume", () => {
  const r = read("server/routes.ts");
  assert.match(r, /dataFacts: dataFacts\(fwd\.body, nearHeld\.heldSinceMs \?\? null\)/);
  assert.match(r, /dataFacts: dataFacts\(b, wkHeld\.heldSinceMs \?\? null\)/);
  const c = read("client/src/components/OiOnlyCompare.tsx");
  assert.match(c, /were last worked out at/);
  assert.match(c, /facts\.intraday \? "today's volume" : "the last session's volume"/);
  assert.match(read("client/src/components/TodayCard.tsx"), /<OptionDataFacts facts=\{\(m as any\)\.dataFacts\} testId="today-data-facts"/);
});

// Behaviour: the served map is the open-interest one, and a map open interest cannot sign falls back with a label.
import { buildOdteForward } from "../../server/odteForward";
import { demoChain, demoPriceHistory } from "../../server/demoMarket";
import { etDate, addDays, etWallToEpochMs } from "../../server/exchangeCalendar";

const NOON = etWallToEpochMs("2026-10-12", 12 * 60);
const depsWith = (mutate?: (c: any) => void) => ({
  getOptionChain: async (symbol: string, dte: number) => {
    const from = etDate(NOON);
    const chain: any = { ...(demoChain({ symbol, contractType: "ALL", strikeCount: 120, includeUnderlyingQuote: "true", fromDate: from, toDate: addDays(from, Math.max(dte, 3)) }, NOON) as any), source: "demo", asOfMs: NOON };
    if (mutate) for (const side of ["callExpDateMap", "putExpDateMap"]) for (const exp of Object.values(chain[side] ?? {})) for (const arr of Object.values(exp as any)) for (const c of arr as any[]) mutate(c);
    return chain;
  },
  getPriceHistory: async (symbol: string, periodType: string, period: number, frequencyType: string, frequency: number) =>
    demoPriceHistory({ symbol, periodType, period, frequencyType, frequency, endDate: NOON }, NOON),
});

test("with no mode asked for, the map served is the open-interest one", async () => {
  const served = (await buildOdteForward("$SPX", NOON, depsWith() as any)).body as any;
  const oi = (await buildOdteForward("$SPX", NOON, depsWith() as any, "nearest", "oi")).body as any;
  assert.deepEqual(served.levels, oi.levels);
  assert.equal(served.netGex, oi.netGex);
  assert.equal(served.weighting?.kind, "oi");
  assert.equal(served.weightFallback, undefined);
});

test("open interest not posted: the blend is served and labelled, not an empty map", async () => {
  const served = (await buildOdteForward("$SPX", NOON, depsWith((c) => { c.openInterest = 0; }) as any)).body as any;
  assert.equal(served.weightFallback, "open_interest_not_posted");
  assert.equal(served.gexValid, true);
  assert.equal(served.weighting?.kind, "oi_plus_quarter_volume");
});

test("two definitions of the levels are never added into one tally, and a held map never carries the other reading's note", () => {
  const l = read("server/odteMapLedger.ts");
  assert.match(l, /const onOpenInterest = \(r: MapDayRow\) => \(r\.first as any\)\?\.weighting\?\.kind === "oi";/);
  assert.match(l, /earlierMeasure: earlierRows\.length/);
  assert.match(read("client/src/components/OdteMapCard.tsx"), /data-testid="odte-map-ledger-earlier"/);
  assert.match(read("server/odteMapHold.ts"), /Math\.round\(oi\), \(f as any\)\.weighting\?\.kind \?\? ""\]/);
  // After the close Schwab's volume reads zero: the card does not claim that adding it "does not move" the levels.
  assert.match(read("client/src/components/OiOnlyCompare.tsx"), /not available after the close, so there is no with-trading reading to compare/);
});

test("the card separates when the index last traded from when the option quotes were fetched", () => {
  // Seen live 2026-11-29: "read Nov 27, 1:38 PM ET" beside a volume that had changed minutes before.
  assert.match(read("server/odteForward.ts"), /chainReceivedAtMs: Number\.isFinite\(Number\(\(chain as any\)\.receivedAtMs\)\)/);
  assert.match(read("server/routes.ts"), /fetchedAtMs: b\?\.chainReceivedAtMs \?\? null,/);
  const c = read("client/src/components/OiOnlyCompare.tsx");
  assert.match(c, /facts\.indexQuoteTime\) parts\.push\(`index last priced \$\{etDayTimeLabel\(facts\.readAtMs\)\}/);
  assert.match(c, /option quotes fetched \$\{etDayTimeLabel\(facts\.fetchedAtMs\)\}/);
  assert.doesNotMatch(read("shared/todayPlan.ts"), /from option data read/);
});

test("a list without a record is not put in front of the reader as a signal", () => {
  const w = read("client/src/components/WhaleFlowPanel.tsx");
  // Master list S6 (one "worth a look" list): it opens saying it is not a signal, and its record is in the same card.
  assert.match(w, /data-testid="look-note">\{LOOK_NOTE\}</);
  // S7: folded behind the line that gives its record; the one hand count, of another list, is in Details with its date.
  assert.match(w, /const \[open, setOpen\] = useState\(false\);\n  const \[all, setAll\] = useState\(false\);/, "closed by default");
  assert.ok(w.indexOf('data-testid="look-record">{LOOK_RECORD}<') > 0 && w.indexOf('data-testid="look-record"') < w.indexOf('{open && <div id="look-body"') && w.indexOf('{open && <div id="look-body"') < w.indexOf('data-testid="look-list"'));
  assert.ok(w.indexOf("{notes.map(") < w.indexOf('{open && <div id="look-body"'), "a scan that was not read is said outside the fold");
  assert.match(w, /lines=\{\[LOOK_EARLIER_COUNT, REPEAT_LIMIT,/);
  assert.ok(w.indexOf("<PerformanceCard />") < w.indexOf("<WorthALook rows={lookRows}"), "the record of past alerts comes first");
  assert.match(read("shared/worthALook.ts"), /Not a signal\./);
  assert.equal(LOOK_RECORD, "No record of its own yet. Its large contracts, counted Nov 24, 2026: 1 of 5 ahead after costs.");
  // No count, and never a 0, until all three lists have answered.
  assert.match(w, /reading=\{previewQuery\.isLoading \|\| uoaQuery\.isLoading \|\| activeQuery\.isLoading\}/);
  assert.match(w, /counted = !reading && \(rows\.length > 0 \|\| !unavailable\)/);
  assert.match(w, /\{counted \? rows\.length : reading \? "reading" : "not read"\}/);
  assert.match(LOOK_EARLIER_COUNT, /Nov 24, 2026, was of the day's largest contracts alone.*\(n=5\) and 1 finished ahead after costs/);
  const n = read("client/src/components/NewsPanel.tsx");
  assert.match(n, /const \[showOther, setShowOther\] = useState\(false\);/);
  assert.match(n, /data-testid="news-toggle-other"/);
});
