// Signals under the straight-alpha rule (owner, 2026-12-08: "users want a clean effortless screen with straight
// alpha"). The compact forms the cards show (shared/signalsCompact.ts, shared/todayCalendar.ts chip), the honest
// states they keep apart, and the wiring: one Details per card, Copy for AI on the tab, one ticker box, the SPY
// turning-point alert on the Chart tab only, a plain rotation chip, and the shell strips reduced to their state.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import { intoClose } from "../../shared/intoClose";
import { snipr } from "../../shared/snipr";
import { vixLine } from "../../shared/vixLine";
import { morningSheet } from "../../shared/morningSheet";
import { todayCalendar, type CalendarWeek } from "../../shared/todayCalendar";
import { wordCount } from "../../shared/aiContext";
import {
  intoCloseLineChip, intoCloseStateChip, readAtChip, readAtText, levelCheckChip, morningHeadingChip, morningRowChip, pricedMoveChip, recordSummaryChip,
  signedPoints, sniprShortLine, vixShortLine,
} from "../../shared/signalsCompact";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const at = (d: string, m: number) => etWallToEpochMs(d, m);
const MON = "2026-12-07";

test("SNIPR's line, short: each state its own words, the priced move kept", () => {
  const lv = [{ kind: "ceiling" as const, price: 7350 }, { kind: "turning point" as const, price: 7334 }, { kind: "floor" as const, price: null }];
  assert.equal(sniprShortLine(snipr({ price: 7330, levels: lv, move: 28, current: true })), "2 levels inside the priced move (±28)");
  assert.equal(sniprShortLine(snipr({ price: 7330, levels: lv, move: 2, current: true })), "No level inside the priced move (±2)");
  assert.equal(sniprShortLine(snipr({ price: 7330, levels: lv, move: 28, current: false, staleKind: "last_session" })), "Not ranked: option data from the last session");
  assert.equal(sniprShortLine(snipr({ price: 7330, levels: lv, move: 28, current: false, staleKind: "held" })), "Not ranked: the last refresh failed");
  assert.equal(sniprShortLine(snipr({ price: 7330, levels: lv, move: null, current: true })), "Not ranked: priced move not read");
  assert.equal(sniprShortLine(snipr({ price: 7330, levels: [], move: 28, current: true })), "No level read");
  assert.equal(signedPoints(7350, 7330), "+20");
  assert.equal(signedPoints(7326, 7330), "−4");
  assert.equal(signedPoints(7330.2, 7330), "0");
  assert.equal(signedPoints(731.5, 729.4), "+2.1");
});

test("the level check: agreed, failed and not run are three chips, never one", () => {
  assert.equal(levelCheckChip(null).text, "not checked");
  const ok = { state: "match", contracts: 600, rows: [], worstStrike: null, turningPointVolChoicePts: null, sentence: "Checked: ...", basis: "" } as any;
  assert.deepEqual(levelCheckChip(ok), { text: "cross-checked · 600 contracts", tone: "quiet" });
  assert.deepEqual(levelCheckChip({ ...ok, state: "differs" }), { text: "levels check failed", tone: "warn" });
  assert.equal(pricedMoveChip(28.4, 7330), "±28 priced by the close");
  assert.equal(pricedMoveChip(null, 7330), null);
});

test("the record chip: today's measure with its n, never added to the other; reading, not read and none finished apart", () => {
  const cur = { measure: "open interest alone", record: { sessions: 2, total: { touches: 4, held: 1, broke: 1, neither: 1, ungraded: 1 } } };
  const old = { measure: "open interest plus a quarter of the day's volume", record: { sessions: 8, total: { touches: 29, held: 11, broke: 17, neither: 1, ungraded: 0 } } };
  assert.equal(recordSummaryChip(cur, old), "Record: 4 reached · 1 held · 1 broke · 1 neither · 1 not graded · 2 sessions (too few)");
  assert.doesNotMatch(recordSummaryChip(cur, old), /33|10 sessions/, "the two measures are never added");
  assert.equal(recordSummaryChip(null, null, true), "Record: reading");
  assert.equal(recordSummaryChip(null, null), "Record: not read");
  assert.equal(recordSummaryChip(cur, old, false, true), "Record: not read");
  assert.equal(recordSummaryChip({ measure: "x", record: { sessions: 0 } }, null), "Record: no finished session yet");
  assert.equal(recordSummaryChip(null, null, false, false, 20, "off in the demo edition: it keeps no map ledger"), "Record: off in the demo edition", "kept off is not 'not read'");
  assert.equal(recordSummaryChip(null, null, false, true, 20, "off in the demo edition: it keeps no map ledger"), "Record: not read");
  assert.equal(recordSummaryChip({ measure: "x", record: { sessions: 1, total: { touches: 0, held: 0, broke: 0, neither: 0 } } }, null), "Record: none reached · 1 session");
  const big = { measure: "open interest alone", record: { sessions: 30, total: { touches: 41, held: 15, broke: 20, neither: 6 } } };
  assert.doesNotMatch(recordSummaryChip(big, null), /too few/);
});

test("the morning sheet, short: demo, not read, no session, none kept and not taken yet are each said", () => {
  assert.equal(morningHeadingChip(morningSheet(null, null, null, { state: "demo" })), "Morning levels: not kept in the demo edition");
  assert.equal(morningHeadingChip(morningSheet(null, null, null, { state: "unavailable" })), "Morning levels: not read");
  assert.equal(morningHeadingChip(morningSheet(null, null, null, { noMap: "no_session" })), "Morning levels: no session today");
  assert.equal(morningHeadingChip(morningSheet(null, null, null, { noMap: "none_kept" })), "Morning levels: none kept today");
  assert.equal(morningHeadingChip(morningSheet(null, null, null, { noMap: "before_open" })), "Morning levels: taken after 9:30 AM");
  const M = { takenAtMs: at(MON, 9 * 60 + 31), chainAsOfMs: null, spot: 7330, weightingKind: "open_interest", ceiling: 7350, turningPoint: 7334, floor: 7305, beyondAbove: null, beyondBelow: null };
  const s = morningSheet(M, { spot: 7340, path: [{ min: 9 * 60 + 35, high: 7351, low: 7329, close: 7340 }] }, null);
  assert.equal(morningHeadingChip(s, "9:31 AM"), "Morning levels · taken 9:31 AM");
  assert.deepEqual(s.rows.map(morningRowChip), ["Ceiling 7,350 · reached 9:35 AM", "Turning point 7,334 · started near the price", "Floor 7,305 · not reached"]);
  assert.equal(morningRowChip(morningSheet(M, null, null).rows[0]), "Ceiling 7,350 · bars not read");
});

test("the VIX line, short; the Into-the-close line as a chip; the long sentences are unchanged for the Details", () => {
  const l = vixLine({ vix: 20.9, vvix: 101, sessionOpen: true });
  assert.equal(vixShortLine(l), `VIX 20.90 · 1-day band ${l.low!.toFixed(2)}–${l.high!.toFixed(2)}`);
  assert.match(l.sentence, /rough one-standard-deviation band/);
  assert.equal(vixShortLine(vixLine({ vix: 20.9, vvix: null })), "VIX 20.90 · no 1-day band");
  assert.equal(vixShortLine(vixLine({ vix: null, vvix: null })), "VIX: no reading just now.");
  const live = { nowMs: at(MON, 10 * 60), price: 7204, pin: 7200, move: 12, current: true };
  const b = intoClose(live);
  assert.equal(intoCloseLineChip(b), "Into-close read at 3:00 PM ET");
  assert.match(b.read, /^Into the close: the close magnet and the priced band appear at 3:00 PM Eastern/);
  assert.equal(intoCloseLineChip(intoClose({ ...live, nowMs: at("2026-11-27", 9 * 60 + 45) })), "Into-close read at 12:00 PM ET");
  assert.equal(intoCloseLineChip(intoClose({ ...live, nowMs: at("2026-12-25", 15 * 60 + 30) })), "Into-close: no session today");
});

test("today's calendar, short: count and first time, tracked earnings, a source not read; not read is never 'none'", () => {
  const DAY = "2026-12-01", NINE = at(DAY, 9 * 60);
  const ev = (title: string, hh: number, mm: number) => ({ kind: "ECON", title, importance: "HIGH", when: Math.floor(at(DAY, hh * 60 + mm) / 1000), timeLabel: `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, "0")}${hh >= 12 ? "pm" : "am"} et` });
  const week = { days: [{ iso: DAY, events: [ev("ISM Manufacturing PMI", 10, 0), ev("Core PCE Price Index", 8, 30), { kind: "EARN", title: "COST", ticker: "COST", note: "BMO", importance: "HIGH", when: 0, timeLabel: "" }] }], sources: [{ name: "Nasdaq earnings", state: "ok" }] } as unknown as CalendarWeek;
  assert.equal(todayCalendar(week, DAY, NINE).chip, "Today: 2 releases, first 8:30 AM · tracked earnings: COST");
  const none = { days: [{ iso: DAY, events: [] }], sources: [{ name: "Nasdaq earnings", state: "ok" }] } as unknown as CalendarWeek;
  assert.equal(todayCalendar(none, DAY, NINE).chip, "Today: no release scheduled · no tracked earnings");
  const part = { days: [{ iso: DAY, events: [ev("ISM Manufacturing PMI", 10, 0)] }], sources: [{ name: "Nasdaq calendar", state: "partial" }] } as unknown as CalendarWeek;
  assert.equal(todayCalendar(part, DAY, NINE).chip, "Today: 1 release, first 10:00 AM · tracked earnings not read · not read: Nasdaq calendar (in part)");
  assert.equal(todayCalendar(null, DAY, NINE, { failed: true }).chip, "Today's calendar: not read");
  assert.equal(todayCalendar({ days: [] } as unknown as CalendarWeek, DAY, NINE).chip, "No calendar for today");
});

test("the compact forms are short: each worst case is a handful of words", () => {
  for (const t of ["Not ranked: option data from the last session", "levels check failed", "Record: 4 reached · 1 held · 1 broke · 1 neither · 1 not graded · 2 sessions (too few)", "Turning point 7,334 · started near the price", "Today: 9 releases, first 8:30 AM · 3 tracked earnings · not read: Nasdaq calendar (in part)"]) {
    assert.ok(wordCount(t) <= 12, `${t}: ${wordCount(t)} words`);
  }
});

test("wiring: every Signals card is marked and has one Details; Copy for AI covers the tab; nothing in view says buy, sell, take or will", () => {
  const d = read("client/src/pages/dashboard.tsx");
  assert.match(d, /<AiContextProvider tab="Signals" expected=\{SIGNALS_AI_EXPECTED\}>/);
  assert.match(d, /<AiContextButton testId="ai-context-copy-signals" \/>/);
  assert.equal(d.split("<TickerScanCard").length - 1, 0, "the one ticker box is the Chart stack's registered card (R-S4), not mounted by the page");
  assert.doesNotMatch(d, /TickerLookup/, "the second ticker box is gone");
  assert.match(d, /data-card="today-vix"/);
  assert.match(d, /data-card="signals-rotation"/);
  for (const [f, id] of [["TodayCard", 'data-card="today-card"'], ["TodayCard", 'data-card="today-hero"'], ["TodayCard", 'data-card="today-levels"'], ["TodayCard", 'data-card="today-morning"'],
    ["TodayCalendarLines", 'data-card="today-calendar"'], ["ScoreboardCard", 'data-card="scoreboard"'], ["TickerScanCard", 'data-card="ticker-scan"'], ["GlobalEdgeBanner", "data-card={`edge-${a.id}`}"], ["IntoCloseCard", "data-card={`${testId}-card`}"], ["IntoCloseCard", "data-card={`${testId}-line`}"]]) {
    assert.ok(read(`client/src/components/${f}.tsx`).includes(id), `${f}: ${id}`);
  }
  // One Details per card, and never a QuickDetails id (several tests deep-equal those lists).
  const tc = read("client/src/components/TodayCard.tsx");
  assert.equal(tc.split('<CardDetails id="today-card" lines={detailLines}').length - 1, 1);
  assert.doesNotMatch(tc, /<QuickDetails /);
  for (const f of ["TodayCard", "TodayCalendarLines", "VixLineCard", "IntoCloseCard", "TickerScanCard", "GlobalEdgeBanner"]) assert.match(read(`client/src/components/${f}.tsx`), /<CardDetails id=/, f);
  // Visible words the cards add: no buy, sell, take or will.
  const compact = read("shared/signalsCompact.ts").split("\n").filter((l) => /return|`/.test(l) && !/^\s*\/\//.test(l)).join("\n");
  assert.doesNotMatch(compact, /\b(buy|sell|take|will)\b/i);
});

test("cross-tab: the SPY turning-point alert stays on Signals, Chart and Models, off the Trade Desk; a plain rotation chip; the into-close line a chip", () => {
  const d = read("client/src/pages/dashboard.tsx");
  const tab = (v: string) => d.slice(d.indexOf(`<TabsContent value="${v}"`), d.indexOf("</TabsContent>", d.indexOf(`<TabsContent value="${v}"`)));
  // Review of #351: Signals' own turning point is the SPX nearest expiry's; the SPY one (expiries to 45 days) is
  // shown nowhere else there, so the alert stays as a title chip with its Details. The Trade Desk's SPY gamma map
  // shows the same zero-gamma level, so it is left out there.
  for (const v of ["chart", "signals", "models"]) assert.doesNotMatch(tab(v), /omit=/, v);
  assert.match(tab("tradedesk"), /omit=\{\["gex-flip"\]\}/);
  const b = read("client/src/components/GlobalEdgeBanner.tsx");
  assert.match(b, /<CardDetails id=\{`edge-\$\{a\.id\}`\} className="mt-1 border-current\/20" lines=\{\[a\.body\]\}/, "the body, word for word, in the Details");
  const rc = read("client/src/components/RegimeChip.tsx");
  // The z-score stays in view (review of #351: the owner did not ask for it to go), in plain form: "−0.7σ".
  assert.match(rc, /const chipText = unavailable \? "Rotation: unavailable" : balanced \? "Rotation: balanced" : `Rotation: \$\{dirCopy\} \$\{top!\.compositeZ < 0 \? "−" : "\+"\}\$\{Math\.abs\(top!\.compositeZ\)\.toFixed\(1\)\}σ \(\$\{top!\.stage\}\$\{partial \? ", partial" : ""\}\)`;/);
  assert.match(rc, /read: chipText,/, "the AI text reads what the chip shows");
  assert.match(rc, /readAt: readAtText\(data\.capturedAt\),/);
  assert.match(rc, /σ is the axis's composite z-score against its own history/, "the title says what the sigma is");
  assert.match(rc, /title=\{`\$\{top!\.label\} \$\{dirCopy\} · z=/, "the z-score is in the title");
  const ic = read("client/src/components/IntoCloseCard.tsx");
  assert.match(ic, /\{intoCloseLineChip\(r\)\}<\/span>/);
  assert.match(ic, /lines=\{\[r\.read\]\}/);
});

test("the strip above the tabs: the state, the VIX and the read time; the hand-set index and its sentence behind the tap", () => {
  const env = read("client/src/components/TradeEnvironmentStrip.tsx");
  const head = env.slice(env.indexOf("<button"), env.indexOf("{open && ("));
  assert.doesNotMatch(head, /data\.score|data\.headline/, "no number and no sentence on the closed strip");
  assert.match(env.slice(env.indexOf("{open && (")), /\{data\.score\}\{data\.degraded \? "\+" : ""\} · \{data\.headline\}/);
  const rh = read("client/src/components/RegimeHeadline.tsx");
  assert.match(rh, /data-testid="regime-headline-vix">VIX \{data\.inputs\.vix\.toFixed\(1\)\}/);
  assert.match(rh, /\{open && <div id="regime-headline-more"/, "the sentence and the facts are not mounted while closed");
});

test("review of #351: read times in view, the record and into-close states said apart, a stale calendar source is not 'not read'", () => {
  const now = at(MON, 10 * 60);
  assert.equal(readAtChip(at(MON, 9 * 60 + 33), now), "read 9:33 AM ET");
  assert.equal(readAtChip(Math.floor(at(MON, 9 * 60 + 33) / 1000), now), "read 9:33 AM ET", "epoch seconds");
  assert.equal(readAtChip(at("2026-12-04", 16 * 60), now), "read 4:00 PM ET on Dec 4, 2026", "the date when not today");
  assert.equal(readAtChip(at(MON, 9 * 60), now, "fetched"), "fetched 9:00 AM ET");
  assert.equal(readAtChip(null, now), "");
  assert.equal(readAtText(at(MON, 9 * 60 + 33), now), "9:33 AM ET");
  // The record: the other measure's counts carry no "too few" (that is said of today's measure only).
  const old = { measure: "open interest plus a quarter of the day's volume", record: { sessions: 8, total: { touches: 3, held: 1, broke: 1, neither: 1 } } };
  assert.equal(recordSummaryChip({ measure: "open interest alone", record: { sessions: 0 } }, old), "Record: 3 reached · 1 held · 1 broke · 1 neither · 8 sessions (other measure)");
  // Into the close: a magnet with no priced move, and the closed states.
  const live = { nowMs: at(MON, 15 * 60 + 42), price: 7204, pin: 7200, move: null, current: true };
  assert.equal(intoCloseStateChip(intoClose(live)), "priced move not read");
  assert.equal(intoCloseStateChip(intoClose({ ...live, move: 12 })), null);
  const closedNoRow = intoClose({ ...live, move: 12, nowMs: at(MON, 16 * 60 + 30), today: null });
  assert.equal(intoCloseStateChip(closedNoRow), "not in the record");
  assert.equal(intoCloseStateChip(intoClose({ ...live, move: 12, nowMs: at(MON, 16 * 60 + 30), today: { day: MON, savedMs: at(MON, 15 * 60 + 30), price: 7204, pin: 7200, move: 14, close: null } as any })), "close not saved yet");
  assert.equal(intoCloseStateChip(closedNoRow, true), "saved row not read");
  // The calendar: a stale source is not current, a failed one not read.
  const DAY = "2026-12-01", NINE = at(DAY, 9 * 60);
  const wk = (sources: unknown) => ({ days: [{ iso: DAY, events: [] }], sources }) as unknown as CalendarWeek;
  assert.equal(todayCalendar(wk([{ name: "Nasdaq earnings", state: "stale" }]), DAY, NINE).chip, "Today: no release scheduled · tracked earnings not current");
  const earnWk = { days: [{ iso: DAY, events: [{ kind: "EARN", title: "COST", ticker: "COST", note: "BMO", importance: "HIGH", when: 0, timeLabel: "" }] }], sources: [{ name: "Nasdaq earnings", state: "stale" }] } as unknown as CalendarWeek;
  assert.equal(todayCalendar(earnWk, DAY, NINE).chip, "Today: no release scheduled · tracked earnings: COST · not current", "listed from a source that is not current");
  assert.equal(todayCalendar(wk([{ name: "Nasdaq earnings", state: "failed" }]), DAY, NINE).chip, "Today: no release scheduled · tracked earnings not read · not read: Nasdaq earnings");
  assert.equal(todayCalendar(wk([{ name: "Nasdaq earnings", state: "ok" }, { name: "Fed calendar", state: "stale" }]), DAY, NINE).chip, "Today: no release scheduled · no tracked earnings · not current: Fed calendar");
  // The Today card's record line says the server's reason as the chip does, and its state chip names the
  // same source as the one on screen.
  const tc = read("client/src/components/TodayCard.tsx");
  assert.match(tc, /const recordLine = recordOff \? `Record of these levels: \$\{recordOff\}\.` : recordSummaryLine\(/);
  assert.match(tc, /source: isDemo \? "Sample" : "Schwab" \}, Date\.now\(\)\)\.text;/);
  // Read times in view.
  for (const [f, id] of [["VixLineCard", "today-vix-read-at"], ["TodayCalendarLines", "today-calendar-read-at"], ["TickerScanCard", "ticker-scan-read-at"], ["TradeEnvironmentStrip", "trade-environment-read-at"], ["RegimeChip", "-read-at"]]) {
    assert.ok(read(`client/src/components/${f}.tsx`).includes(id), `${f}: ${id}`);
  }
  assert.match(read("client/src/pages/dashboard.tsx"), /<RegimeChip origin="signals" showTime \/>/);
  assert.match(read("client/src/components/VixLineCard.tsx"), /closed · last session/);
  // The ticker box: Enter opens the ticker on the Chart tab (as the lookup box did); with the box empty, Chart
  // opens the ticker already scanned.
  const tb = read("client/src/components/TickerScanCard.tsx");
  assert.match(tb, /onSubmit=\{\(e\) => \{ e\.preventDefault\(\); openChart\(\); \}\}/);
  assert.match(tb, /const chartSym = tickerSpelling\(draft\) \|\| \(symbol \? tickerSpelling\(symbol\) : ""\);/);
});
