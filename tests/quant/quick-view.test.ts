// Quick view: every tab answers first; supporting panels sit behind one tap on
// phones; the CI audit times the answer. Source guards (the quant suite does not
// render React); the rendered behaviour is checked by tests/ux/ux-audit.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("QuickDetails starts closed under 1024 px, remembers the reader's choice, and does not mount closed content", () => {
  const q = src("client/src/components/QuickDetails.tsx");
  assert.match(q, /window\.innerWidth >= 1024/);
  assert.match(q, /\{open && children\}/, "closed sections do not mount, so their requests do not run");
  assert.match(q, /try \{ window\.localStorage\.setItem/);
  assert.match(q, /min-h-\[44px\]/, "the toggle is a full tap target");
});

test("the answer stays outside the collapsed detail on Signals, Models and Crypto", () => {
  const d = src("client/src/pages/dashboard.tsx");
  const sig = d.slice(d.indexOf('<TabsContent value="signals"'), d.indexOf("</TabsContent>", d.indexOf('<TabsContent value="signals"')));
  const cut = sig.indexOf('<QuickDetails id="signals-detail"');
  assert.ok(cut > 0);
  // V6: the flow widgets and the detail both start closed at every width; the Today card is the main view.
  assert.match(sig, /<QuickDetails id="signals-flow" startClosed label="option flow: /);
  assert.match(sig, /<QuickDetails id="signals-detail" startClosed /);
  assert.ok(sig.indexOf('<QuickDetails id="signals-flow"') < sig.indexOf('<WidgetStack tab="signals"') && sig.indexOf('<WidgetStack tab="signals"') < cut);
  for (const keep of ['<TabHeadline tab="signals"', "<TickerScanCard", "<WidgetStack tab=\"signals\""]) {
    const at = sig.indexOf(keep);
    assert.ok(at > 0 && at < cut, `${keep} stays above the fold`);
  }
  // The Today card is the first thing on the opening tab: above the stock search and everything in the tab body.
  const today = d.indexOf("<TodayCard");
  assert.ok(today > 0 && today < d.indexOf('data-testid="stock-research-workspace"') && today < d.indexOf('<TabsContent value="signals"'), "Today comes first");
  assert.match(d, /<div hidden=\{activeTab !== "signals"\} className="mb-4" data-testid="today-block">/);
  const models = d.slice(d.indexOf('<TabsContent value="models"'), d.indexOf("</TabsContent>", d.indexOf('<TabsContent value="models"')));
  assert.ok(models.indexOf("<ModelsPanel") < models.indexOf('<QuickDetails id="models-detail"'));
  // V7: the model view is the main view; its record and longer-range tools start closed, as does the ML lab.
  assert.match(models, /<QuickDetails id="models-detail" startClosed /);
  const mp = src("client/src/components/ModelsPanel.tsx");
  assert.deepEqual([...mp.matchAll(/<QuickDetails id="(models-[a-z]+)" startClosed /g)].map((m) => m[1]), ["models-record", "models-longer"]);
  assert.ok(mp.indexOf('<ErrorBoundary label="BATCAVE Model View">') < mp.indexOf('<QuickDetails id="models-record"'), "the model view stays outside and above");
  for (const panel of ["<BacktestPanel ", "<MLAccuracyCard ", "<MultiDayCone ", "<PivotProjection ", "<ChainAudit />"]) assert.ok(mp.includes(panel), `${panel} is still rendered`);
  const c = src("client/src/components/CryptoPanel.tsx");
  assert.ok(c.indexOf("<DeskBrief") < c.indexOf('<QuickDetails id="crypto-context"'));
  assert.ok(c.indexOf("<AutopsyCard") < c.indexOf('<QuickDetails id="crypto-context"'));
});

test("answer lines carry the marker the audit times", () => {
  assert.match(src("client/src/components/TabHeadline.tsx"), /data-answer-tab=\{tab\} data-ready="1"/);
  assert.match(src("client/src/components/CryptoPanel.tsx"), /data-answer-tab="crypto" data-ready=\{feed \|\| feedError \? "1" : "0"\}/);
  const audit = src("tests/ux/ux-audit.mjs");
  assert.match(audit, /entry\.answerMs = /);
  const budget = JSON.parse(src("tests/ux/budget.json"));
  assert.equal(typeof budget.perTab.answerMs, "number");
  assert.deepEqual(budget.answerExempt, ["edgelab"], "exemptions are named, so a second missing answer cannot hide behind a count");
  assert.match(audit, /entry\.switchMs = Date\.now\(\) - c0;\n    entry\.answerMs = await answerP;/, "switchMs is taken from the network settling, not after the answer wait");
  assert.match(audit, /quick-details-toggle-/, "collapsed sections are opened and measured too");
});

test("headline answer lines: dealer levels from what was read; missing inputs are named", async () => {
  const { levelsLine } = await import("../../shared/headlineLines");
  const m = { spot: 6834.4, dataState: "ok", chainStale: false, band: { atSpot: "long" }, landmarks: { wallAbove: 6850, magnetBelow: 6810, flip: 6800 } };
  assert.equal(levelsLine(m), "SPX 6,834 · ceiling 6,850 · turning point 6,800 · floor 6,810 · calmer side (smaller swings in the model)");
  assert.equal(levelsLine({ ...m, band: { atSpot: "indeterminate" }, landmarks: { wallAbove: null, magnetBelow: null, flip: null } }), "SPX 6,834 · no ceiling within 2% · no turning point in range · no floor within 2% · side not read");
  assert.equal(levelsLine({ ...m, landmarks: { wallAbove: null, magnetBelow: 6810, flip: 6800, pin: 6850 } }), "SPX 6,834 · ceiling 6,850 · turning point 6,800 · floor 6,810 · calmer side (smaller swings in the model)", "the pin fills a missing level, named as on the Today card");
  assert.equal(levelsLine({ ...m, landmarks: { wallAbove: 6850, magnetBelow: null, flip: null, pin: 6820 } }), "SPX 6,834 · ceiling 6,850 · no turning point in range · floor 6,820 · calmer side (smaller swings in the model)");
  assert.equal(levelsLine({ ...m, dataState: "no_gex", reason: "not priced (closed market or no implied vols)" }), "SPX 6,834 · dealer levels not formed (not priced (closed market or no implied vols))");
  assert.match(String(levelsLine({ ...m, chainStale: true })), /chain stale$/);
  assert.match(String(levelsLine({ ...m, dataState: "stale_session" })), /session closed, last map of the day$/, "a closed session is not a stale chain");
  for (const bad of [null, undefined, { ...m, spot: 0 }, { ...m, spot: NaN }]) assert.equal(levelsLine(bad as any), null);
  // The market tabs lead with the answer, not a description of the tab.
  const h = src("server/headline.ts");
  assert.doesNotMatch(h, /topLine: "0DTE SPX live Greek scanner/);
  assert.doesNotMatch(h, /topLine: "Whale flow —/);
  assert.match(h, /topLine: levels \?\? levelsMissing/);
  assert.match(h, /mapWhy/, "the missing-levels line carries the map's own reason");
  assert.doesNotMatch(h, /topLine: headlineRegime \|\| \(known \? `\$\{cap\(regimeWord\(currentRegime\)\)\} regime; the 20-minute/, "Trade Desk does not lead with forecast wording");
  assert.match(h, /the predictor did not answer/);
});

test("tracked signals expire and are re-marked by the server, not by an open panel", async () => {
  const t = await import("../../server/signalTracker.ts");
  t._clearAll();
  const past = t.track({ source: "manual", symbol: "SPY", type: "CALL", strike: 700, expiration: "2026-11-27", entry: { mark: 1 } } as any);
  const future = t.track({ source: "manual", symbol: "SPY", type: "CALL", strike: 700, expiration: "2099-01-15", entry: { mark: 1 } } as any);
  const noDate = t.track({ source: "manual", symbol: "QQQ" } as any);
  const now = Date.parse("2026-11-30T20:00:00Z");
  assert.equal(t.expirePast(now), 1);
  assert.equal(t.getById(past.id)?.status, "EXPIRED");
  assert.equal(t.getById(past.id)?.statusAt, now);
  assert.equal(t.getById(future.id)?.status, "OPEN");
  assert.equal(t.getById(noDate.id)?.status, "OPEN");
  assert.equal(t.expirePast(now), 0, "already expired signals are not touched again");
  t._clearAll();
  const s = readFileSync(new URL("../../server/signalTracker.ts", import.meta.url), "utf8");
  assert.match(s, /expirePast\(\); \} catch/);
  assert.match(s, /if \(!isSessionOpen\(\) \|\| marking \|\| now - lastMarkMs < TRACKED_MARK_EVERY_MS\) return;/, "marks: in session only, every five minutes, never two runs at once");
  assert.equal(t.TRACKED_MARK_EVERY_MS, 300_000);
  const r = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(r, /if \(typeof s\.live\?\.pctChange !== "number" \|\| !Number\.isFinite\(s\.live\.pctChange\)\) \{ noMark\+\+; continue; \}/, "a signal with no mark is not a loss");
  assert.match(r, /excludedNoQuote: noMark,/);
  assert.match(readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8"), /startTrackedSignalRefresh\(isRegularSessionOpen\)/);
});

test("small controls are at least 24 px on wide touch screens (the UX budget counts anything smaller)", () => {
  const r = (f: string) => readFileSync(new URL(`../../client/src/components/${f}`, import.meta.url), "utf8");
  assert.match(r("PlainRead.tsx"), /min-h-\[44px\] w-full items-center justify-between gap-3 text-left lg:min-h-\[28px\]/);
  assert.match(r("FlowAlertsPanel.tsx"), /min-h-\[24px\] min-w-\[24px\][^"]*"\s*aria-label="Dismiss alert"/);
  assert.match(r("signals/TrackButton.tsx"), /className=\{`min-h-\[24px\] rounded border/);
});

test("Today card: what to watch comes right after the levels; counting and timing notes are one tap away; a fallback stays in view", () => {
  const tc = readFileSync(new URL("../../client/src/components/TodayCard.tsx", import.meta.url), "utf8");
  const i = (x: string) => tc.indexOf(x);
  assert.ok(i('data-testid="today-flip"') < i('data-testid="today-path-steps"') && i('data-testid="today-path-steps"') < i("<OptionLevelRecordLine />") && i("<OptionLevelRecordLine />") < i('data-testid="today-about"'));
  assert.match(tc, /\{showCompare && \(\s*<WithVolumeCompare /, "the fallback, or a comparison that moves a level, is shown without a tap");
  assert.match(tc, /const showCompare = !!\(m as any\)\.weightFallback \|\| withVolumeGapMatters\(/);
  const about = tc.slice(i('data-testid="today-about"'), i("{priced && symbol"));
  for (const kept of ["<WithVolumeCompare ", 'testId="today-data-facts"', '<LevelScopeNote panel="today" />']) assert.ok(about.includes(kept), `${kept} is inside the details`);
  const tw = readFileSync(new URL("../../client/src/components/TodayWeek.tsx", import.meta.url), "utf8");
  assert.match(tw, /data-testid="today-week-about"/);
  assert.ok(tw.indexOf('testId="today-week-data-facts"') > tw.indexOf('data-testid="today-week-about"'));
});

test("the with-volume comparison is on the card when it moves a level 10 points or more; unpriced contracts when a fifth or more", async () => {
  const { withVolumeGapMatters, unpricedNote } = await import("../../shared/levelNotes.ts");
  const served = { ceiling: 7400, floor: 7320, turningPoint: 7287 };
  assert.equal(withVolumeGapMatters(served, { ceiling: 7400, floor: 7320, turningPoint: 7337 }, true), true, "the 2026-11-30 case: 50 points on the turning point");
  assert.equal(withVolumeGapMatters(served, { ceiling: 7400, floor: 7320, turningPoint: 7296 }, true), false, "9 points stays behind the tap");
  assert.equal(withVolumeGapMatters(served, { ceiling: 7410, floor: 7320, turningPoint: 7287 }, true), true, "exactly 10 shows");
  assert.equal(withVolumeGapMatters(served, { ceiling: 7400, floor: null, turningPoint: 7287 }, true), true, "a level one reading names and the other does not");
  assert.equal(withVolumeGapMatters({ ceiling: null, floor: null, turningPoint: null }, { ceiling: null, floor: null, turningPoint: null }, true), false);
  assert.equal(withVolumeGapMatters(served, { ceiling: 7500, floor: 7200, turningPoint: 7100 }, false), false, "nothing to compare with after the close: the card prints no comparison, so nothing is surfaced");
  assert.equal(withVolumeGapMatters(served, null, true), false);
  assert.equal(unpricedNote(470, 0), null);
  assert.equal(unpricedNote(400, 99), null, "under a fifth");
  assert.equal(unpricedNote(400, 100), "100 of 500 contracts in this expiry had no usable gamma (no implied volatility, or too far from the price to count this close to expiry).");
  assert.equal(unpricedNote(null, null), null);
});
