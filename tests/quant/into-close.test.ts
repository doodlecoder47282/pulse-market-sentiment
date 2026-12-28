// "Into the close": the magnet, the priced band, every state, and the record (shared/intoClose.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import { defineLevel, PRICED_MOVE_LIMIT } from "../../shared/levelGlossary";
import {
  closeClock, closeFromBars, intoClose, intoCloseRecord, intoCloseRowFrom, intoCloseSaveDue, longDate,
  CLOSE_MAGNET_NAME, INTO_CLOSE_CAVEAT, INTO_CLOSE_MIN_SESSIONS, MAGNET_IS, MAGNET_SHORT, intoCloseFace, type IntoCloseRow, pinReadAt } from "../../shared/intoClose";
import { levelSetLabel } from "../../shared/levelPlainName";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext";
import { intoCloseStateChip } from "../../shared/signalsCompact";

const at = (d: string, m: number) => etWallToEpochMs(d, m);
const MON = "2026-12-07";
const live = { nowMs: at(MON, 15 * 60 + 42), price: 7204, pin: 7200, move: 12, current: true };

test("the clock: hidden before 3:00 PM, a card from 3:00 PM to the end of the day, an hour earlier on an early close, nothing on a holiday or weekend", () => {
  assert.equal(closeClock(at(MON, 14 * 60 + 59)).phase, "before");
  assert.equal(closeClock(at(MON, 15 * 60)).phase, "live");
  assert.equal(closeClock(at(MON, 15 * 60 + 42)).minutesLeft, 18);
  assert.equal(closeClock(at(MON, 16 * 60)).phase, "closed");
  assert.equal(closeClock(at(MON, 23 * 60)).phase, "closed");
  assert.equal(closeClock(at("2026-11-27", 11 * 60 + 59)).phase, "before");   // closes 1:00 PM
  assert.equal(closeClock(at("2026-11-27", 12 * 60)).phase, "live");
  assert.equal(closeClock(at("2026-11-27", 13 * 60 + 1)).phase, "closed");
  assert.equal(closeClock(at("2026-12-25", 15 * 60 + 30)).phase, "no_session");
  assert.equal(closeClock(at("2026-12-05", 15 * 60 + 30)).phase, "no_session");
});

test("the owner's case: a magnet 4 points under the price, inside the move still priced, with the band and no rate", () => {
  const r = intoClose(live);
  assert.deepEqual([r.state, r.show, r.headline, r.number, r.numberIsMagnet, r.inside], ["live", "card", "Magnet", "7,200", true, true]);
  assert.equal(r.clock, "18 minutes to the close · 3:42 PM ET");
  assert.equal(r.sub, "4 points under the price · inside the move still priced");
  assert.equal(r.read, "Close magnet 7,200, 4 points under the price. Inside the move still priced. A close magnet is the strike in today's expiry where the modelled dealer hedging calms moves the most, among strikes within 1.5% of the price. This desk is counting how often the close ends near it: 0 sessions so far.");
  assert.doesNotMatch(r.read, /tend to|drift|often drawn|drawn toward/, "no uncounted claim about closes");
  assert.equal(r.band, "Options price 7,192 to 7,216 for the close");
  assert.deepEqual([r.bandLow, r.bandHigh], ["7,192", "7,216"]);
  assert.equal(r.limit, PRICED_MOVE_LIMIT);
  assert.equal(r.caveat, INTO_CLOSE_CAVEAT);
  assert.match(r.caveat, /^Nobody knows the closing price\./);
  assert.equal(r.record, `Record: 0 sessions so far. No rate until there are ${INTO_CLOSE_MIN_SESSIONS}.`);
  // The edge counts as inside; one point past it does not.
  assert.equal(intoClose({ ...live, pin: 7216 }).inside, true);
  assert.equal(intoClose({ ...live, pin: 7217 }).inside, false);
  assert.equal(intoClose({ ...live, pin: 7204 }).read.startsWith("Close magnet 7,204, at the price."), true);
});

test("no magnet inside the move: said plainly, with the nearest one and what is priced; no pin at all says that", () => {
  const out = intoClose({ ...live, pin: 7250 });
  assert.deepEqual([out.headline, out.number, out.inside], ["No magnet in range", "7,250", false]);
  assert.equal(out.read, "No close magnet inside the move still priced. The nearest, 7,250, is 46 points over the price; options price about 12 points by the close.");
  const none = intoClose({ ...live, pin: null });
  assert.deepEqual([none.headline, none.number, none.numberIsMagnet], ["No magnet in range", "", false]);
  assert.equal(none.read, "No close magnet inside the move still priced: today's expiry names no close magnet within 1.5% of the price.");
  assert.equal(none.band, "Options price 7,192 to 7,216 for the close");
  // The move was not read: the magnet is shown, in reach is not claimed either way, and no band is drawn.
  const noMove = intoClose({ ...live, move: null });
  assert.deepEqual([noMove.inside, noMove.band, noMove.limit], [null, "", ""]);
  assert.match(noMove.read, /^Close magnet 7,200, 4 points under the price\. The move options price for the time left was not read/);
});

test("data not current: no magnet and no band are named, and the last good time is given", () => {
  const r = intoClose({ ...live, current: false, staleWhy: "the last refresh failed", lastGood: "3:12 PM ET on Monday, December 7, 2026" });
  assert.deepEqual([r.state, r.headline, r.number, r.band, r.limit], ["live_not_current", "Data not current", "", "", ""]);
  assert.equal(r.read, "Option data is not current: the last refresh failed. No close magnet and no band are named on it. Last good data: 3:12 PM ET on Monday, December 7, 2026.");
  assert.equal(intoClose({ ...live, price: null }).state, "live_not_current");
});

test("before the card's hour and on a day with no session: one quiet line, with the last session's result when there is one", () => {
  const b = intoClose({ ...live, nowMs: at(MON, 10 * 60) });
  assert.deepEqual([b.state, b.show], ["before", "line"]);
  assert.equal(b.read, "Into the close: the close magnet and the priced band appear at 3:00 PM Eastern, 60 minutes before today's 4:00 PM close.");
  const prev: IntoCloseRow = { day: "2026-12-04", savedMs: at("2026-12-04", 15 * 60 + 30), price: 7300, pin: 7300, move: 15, close: 7296 };
  assert.match(intoClose({ ...live, nowMs: at(MON, 10 * 60), previous: prev }).read, / Last session \(Friday, December 4, 2026\): closed 7,296; the close magnet at 3:30 PM ET was 7,300, 4 points away\.$/);
  const h = intoClose({ ...live, nowMs: at("2026-12-25", 15 * 60 + 30) });
  assert.deepEqual([h.state, h.show], ["no_session", "line"]);
  assert.equal(h.read, "Into the close: no session today, Friday, December 25, 2026 is a market holiday (Christmas Day). The read starts at 3:00 PM Eastern on Monday, December 28, 2026.");
  assert.match(intoClose({ ...live, nowMs: at("2026-12-05", 12 * 60) }).read, /Saturday, December 5, 2026 is a weekend\. The read starts at 3:00 PM Eastern on Monday, December 7, 2026\./);
  assert.match(intoClose({ ...live, nowMs: at("2026-11-27", 9 * 60 + 45) }).read, /appear at 12:00 PM Eastern, 60 minutes before today's 1:00 PM close/);
});

test("after the close: the close against the magnet saved 30 minutes before it, never the live map's", () => {
  const row: IntoCloseRow = { day: MON, savedMs: at(MON, 15 * 60 + 30), price: 7204, pin: 7200, move: 14, close: 7196 };
  const r = intoClose({ ...live, nowMs: at(MON, 16 * 60 + 30), pin: 7150, today: row });
  assert.deepEqual([r.state, r.show, r.headline, r.number, r.numberIsMagnet], ["closed", "card", "Closed", "7,196", false]);
  assert.equal(r.read, "Closed 7,196. Close magnet at 3:30 PM ET was 7,200; the close was 4 points away.");
  // R-S1 (owner review, December 20, 2026): the saved time is on the face and the distance is tied to the close.
  assert.equal(r.sub, "magnet 7,200 at 3:30 PM ET · close 4 points away");
  assert.equal(r.bandNote, "The close magnet is the one saved at 3:30 PM ET, when the price was 7,204. It was inside the move then priced (about 14 points).");
  assert.equal(r.clock, "closed at 4:00 PM ET · Monday, December 7, 2026");
  assert.equal(r.band, "");
  // Saved, not graded yet; and nothing saved.
  assert.equal(intoClose({ ...live, nowMs: at(MON, 16 * 60 + 5), today: { ...row, close: null } }).read, "The session has closed. The close is not saved yet; the close magnet at 3:30 PM ET was 7,200.");
  assert.match(intoClose({ ...live, nowMs: at(MON, 16 * 60 + 5) }).read, /^The session has closed\. No row was saved 30 minutes before the close today, so this session is not in the record\. The last option map names 7,200 as the close magnet, with the last price at 7,204\.$/);
  assert.equal(intoClose({ ...live, nowMs: at(MON, 16 * 60 + 30), today: { ...row, pin: null } }).read, "Closed 7,196. No close magnet was named at 3:30 PM ET, when the price was 7,204.");
});

test("the row: saved only in the ten minutes from 3:30 PM, only on current data for today's expiry, with or without a magnet", () => {
  assert.equal(intoCloseSaveDue(at(MON, 15 * 60 + 29)), false);
  assert.equal(intoCloseSaveDue(at(MON, 15 * 60 + 30)), true);
  assert.equal(intoCloseSaveDue(at(MON, 15 * 60 + 39)), true);
  assert.equal(intoCloseSaveDue(at(MON, 15 * 60 + 40)), false);
  assert.equal(intoCloseSaveDue(at("2026-11-27", 12 * 60 + 30)), true);
  assert.equal(intoCloseSaveDue(at("2026-12-05", 15 * 60 + 30)), false);
  const t = at(MON, 15 * 60 + 31);
  assert.deepEqual(intoCloseRowFrom({ price: 7204, pin: 7200, move: 14, current: true, expiry: MON }, t).row, { day: MON, savedMs: t, price: 7204, pin: 7200, move: 14, close: null });
  assert.deepEqual(intoCloseRowFrom({ price: 7204, pin: null, move: null, current: true, expiry: MON }, t).row, { day: MON, savedMs: t, price: 7204, pin: null, move: null, close: null });
  assert.equal(intoCloseRowFrom({ price: 7204, pin: 7200, move: 14, current: false, expiry: MON }, t).row, null);
  assert.equal(intoCloseRowFrom({ price: 7204, pin: 7200, move: 14, current: true, expiry: "2026-12-08" }, t).why, "the nearest expiry is not today's");
  assert.equal(intoCloseRowFrom({ price: 7204, pin: 7200, move: 14, current: true, expiry: MON }, at(MON, 14 * 60)).row, null);
});

test("the close is the last 5-minute bar of the session; bars that stop short give none", () => {
  const sec = (m: number) => at(MON, m) / 1000;
  assert.equal(closeFromBars([{ t: sec(15 * 60 + 50), close: 7199 }, { t: sec(15 * 60 + 55), close: 7196.4 }, { t: sec(16 * 60), close: 7197 }], MON), 7196.4);
  assert.equal(closeFromBars([{ t: sec(15 * 60 + 45), close: 7199 }, { t: sec(15 * 60 + 50), close: 7198 }], MON), null);
  assert.equal(closeFromBars([{ t: at("2026-11-27", 12 * 60 + 55) / 1000, close: 7100 }], "2026-11-27"), 7100);
  assert.equal(closeFromBars([], "2026-12-05"), null);
});

test("the record: counts only, and no rate until 30 sessions had a magnet inside the priced move", () => {
  const row = (i: number, pin: number | null, close: number | null, move: number | null = 15): IntoCloseRow => {
    const day = `2026-${String(1 + Math.floor(i / 28)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`;
    return { day, savedMs: at(day, 15 * 60 + 30), price: 7200, pin, move, close };
  };
  assert.equal(intoCloseRecord([]).line, "Record: 0 sessions so far. No rate until there are 30.");
  const few = intoCloseRecord([row(0, 7205, 7204), row(1, 7205, 7190), row(2, 7260, 7204), row(3, null, 7204), row(4, 7205, null)]);
  assert.deepEqual([few.sessions, few.noMagnet, few.waiting], [2, 2, 1]);
  assert.equal(few.line, "Record: 2 sessions so far. No rate until there are 30. 2 more sessions had no close magnet inside the priced move. 1 session is saved and not graded yet.");
  assert.doesNotMatch(few.line, /\d+ of \d+|%/);
  // 30 sessions: 20 close within 0.1% (7.2 points) of the magnet; 24 close nearer it than the price was.
  const many = intoCloseRecord([
    ...Array.from({ length: 20 }, (_, i) => row(i, 7210, 7208)),          // 2 away: near, and nearer than 10
    ...Array.from({ length: 4 }, (_, i) => row(20 + i, 7210, 7202)),      // 8 away: not near, nearer than 10
    ...Array.from({ length: 6 }, (_, i) => row(24 + i, 7210, 7190)),      // 20 away: neither
  ]);
  assert.deepEqual([many.sessions, many.near, many.nearer], [30, 20, 24]);
  assert.equal(many.line, "Record: closed within 0.1% of the close magnet in 20 of 30 sessions, and nearer the close magnet than the price was 30 minutes before the close in 24 of 30. Counted on sessions with a close magnet inside the priced move when the row was saved, 30 minutes before the close, Thursday, January 1, 2026 to Monday, February 2, 2026.");
  // From 30 sessions the counted rate, with its n, takes the place of the running count.
  assert.match(intoClose({ ...live, record: many }).read, / This desk's count: the close ended within 0\.1% of the close magnet in 20 of 30 sessions\.$/);
  assert.match(intoClose({ ...live, record: few }).read, / This desk is counting how often the close ends near it: 2 sessions so far\.$/);
  assert.equal(longDate("2026-12-07"), "Monday, December 7, 2026");
});

test("house rules: no sentence says buy, sell, take, will or should, and none claims the closing price", () => {
  const row: IntoCloseRow = { day: MON, savedMs: at(MON, 15 * 60 + 30), price: 7204, pin: 7200, move: 14, close: 7196 };
  const reads = [
    intoClose(live), intoClose({ ...live, pin: 7250 }), intoClose({ ...live, pin: null }), intoClose({ ...live, move: null }),
    intoClose({ ...live, current: false }), intoClose({ ...live, nowMs: at(MON, 10 * 60), previous: row }),
    intoClose({ ...live, nowMs: at("2026-12-25", 12 * 60) }), intoClose({ ...live, nowMs: at(MON, 16 * 60 + 30), today: row }),
    intoClose({ ...live, nowMs: at(MON, 16 * 60 + 30) }),
  ];
  for (const r of reads) for (const s of [r.read, r.sub, r.band, r.bandNote, r.limit, r.caveat, r.record, r.headline, r.clock]) {
    assert.doesNotMatch(s, /\b(buy|sell|take|will|should|guarantee)\b/i, s);
    assert.doesNotMatch(s, /closes at \d|to close at|close at \d/i, s);
  }
});

test("the magnet's name opens a definition that says what it is not; the card and the server use the shared words", () => {
  const d = defineLevel(CLOSE_MAGNET_NAME)!;
  assert.equal(d.name, "CLOSE MAGNET");
  assert.match(d.from, /For today's expiry alone/);
  assert.match(d.not, /not the closing price and not a forecast of it/);
  assert.match(d.not, /not a stacked level, which marks where three separate readings land together/);
  assert.doesNotMatch(d.means, /often drawn|tend to/, "no uncounted claim in the definition");
  assert.match(d.means, /This desk is counting how often the close ends near it; no rate is given until 30 sessions are counted\./);
  const card = readFileSync(new URL("../../client/src/components/IntoCloseCard.tsx", import.meta.url), "utf8");
  // The map's read is one hook (tradedesk/deskData.tsx, HMDI-3 part 5) under the key the Signals card uses.
  assert.match(card, /const q = useOdteMapRead<MapResp>\(symbol, \{ enabled: active && needsMap, poll: active && phase === "live" \}\);/);
  assert.match(readFileSync(new URL("../../client/src/components/tradedesk/deskData.tsx", import.meta.url), "utf8"), /queryKey: \["\/api\/odte\/map", symbol\]/, "the live numbers come from the map the Signals card already fetches");
  assert.match(card, /<DefineLevel wrap label=\{CLOSE_MAGNET_NAME\}/);
  assert.match(card, /move: m\?\.range\?\.straddle \?\? null/, "the priced move is the SNIPR card's number");
  assert.doesNotMatch(card, /\* ?10\b|\/ ?10\b/, "no fixed SPX/SPY conversion");
  const dash = readFileSync(new URL("../../client/src/pages/dashboard.tsx", import.meta.url), "utf8");
  assert.match(dash, /<IntoCloseCard active=\{activeTab === "signals"\} only="card" \/>/);
  const desk = readFileSync(new URL("../../client/src/components/TradeDesk.tsx", import.meta.url), "utf8");
  assert.match(desk, /<IntoCloseCard testId="desk-into-close" \/>/);
  const rec = readFileSync(new URL("../../server/intoCloseRecord.ts", import.meta.url), "utf8");
  assert.match(rec, /INSERT OR IGNORE INTO into_close_log/);
  assert.match(rec, /editionFromEnv\(\) === "demo"/);
  assert.doesNotMatch(rec, /fetch\(|https?:\/\//, "Schwab only: no other data source");
  const css = readFileSync(new URL("../../client/src/index.css", import.meta.url), "utf8");
  assert.match(css, /\.bc-close-number \{[^}]*font-size: clamp\(40px, 13vw, 54px\)/);
  // The amber bar: "Options price A to B for the close", not "Priced to end between".
  assert.match(card, /<span className="bc-poster bc-bar-name">Options price<\/span>/);
  assert.match(card, /\{r\.bandLow\} to \{r\.bandHigh\}/);
  assert.match(card, /<span className="bc-poster bc-bar-name">for the close<\/span>/);
  assert.doesNotMatch(card, /Priced to end between/);
});

test("a row given up on (graded with no close) is counted as could not be graded, never as waiting", () => {
  const base: IntoCloseRow = { day: "2026-11-02", savedMs: at("2026-11-02", 15 * 60 + 30), price: 7200, pin: 7205, move: 15, close: null };
  const r = intoCloseRecord([
    { ...base, gradedMs: at("2026-11-12", 16 * 60 + 30) },                 // abandoned: graded_ms set, close NULL
    { ...base, day: "2026-12-07", savedMs: at(MON, 15 * 60 + 30) },          // today's, waiting
    { ...base, day: "2026-11-03", close: 7204, gradedMs: at("2026-11-03", 16 * 60 + 30) },
  ]);
  assert.deepEqual([r.sessions, r.waiting, r.ungraded, r.noMagnet], [1, 1, 1, 0]);
  assert.equal(r.line, "Record: 1 session so far. No rate until there are 30. 1 session is saved and not graded yet. 1 session could not be graded: no close was found in the index's 5-minute bars.");
  const rec = readFileSync(new URL("../../server/intoCloseRecord.ts", import.meta.url), "utf8");
  assert.match(rec, /close: r\.close, gradedMs: r\.graded_ms \?\? null \}\);/, "graded_ms is carried from the table");
  assert.match(rec, /readMs: Number\.isFinite\(b\.chainReceivedAtMs\)/, "the priced move carries its read time");
});

// Owner review, December 20, 2026, R-S1: "Into the close: magnet 30 points away" did not say what a magnet is.
test("R-S1: every card state says what a magnet is on its face, and no state's face passes 40 words", () => {
  assert.equal(MAGNET_SHORT, "Close magnet: today's strike where modelled dealer hedging calms moves.");
  assert.ok(wordCount(MAGNET_SHORT) <= 10, "ten words at most");
  // The short line says nothing the full definition does not.
  for (const w of ["strike", "today's", "modelled dealer hedging", "calms moves"]) { assert.ok(MAGNET_SHORT.includes(w), w); assert.ok(MAGNET_IS.replace("the modelled", "modelled").includes(w === "today's" ? "today's expiry" : w), `${w} is in the definition`); }
  const row: IntoCloseRow = { day: MON, savedMs: at(MON, 15 * 60 + 30), price: 7204, pin: 7200, move: 14, close: 7196 };
  const closed = at(MON, 16 * 60 + 30);
  const states: Array<[string, ReturnType<typeof intoClose>, boolean?]> = [
    ["magnet in range", intoClose(live)],
    ["magnet at the price", intoClose({ ...live, pin: 7204 })],
    ["magnet out of range, far", intoClose({ ...live, price: 7204.5, pin: 7310.5, move: 12.25 })],
    ["no pin named", intoClose({ ...live, pin: null })],
    ["no pin, no move", intoClose({ ...live, pin: null, move: null })],
    ["move not read", intoClose({ ...live, move: null })],
    ["one minute left", intoClose({ ...live, nowMs: at(MON, 15 * 60 + 59), pin: 7250 })],
    ["data not current, longest reason", intoClose({ ...live, current: false, staleWhy: "the option map has not been read yet", lastGood: "3:12 PM ET on Monday, December 7, 2026" })],
    ["data not current, no price", intoClose({ ...live, price: null })],
    ["closed, close magnet", intoClose({ ...live, nowMs: closed, today: row })],
    ["closed, close magnet outside the move", intoClose({ ...live, nowMs: closed, today: { ...row, pin: 7300 } })],
    ["closed, no close magnet named", intoClose({ ...live, nowMs: closed, today: { ...row, pin: null } })],
    ["closed, close not saved", intoClose({ ...live, nowMs: closed, today: { ...row, close: null } })],
    ["closed, no row", intoClose({ ...live, nowMs: closed })],
    ["closed, saved row not read", intoClose({ ...live, nowMs: closed }), true],
    ["closed on an early-close day", intoClose({ ...live, nowMs: at("2026-11-27", 13 * 60 + 30), today: { ...row, day: "2026-11-27", savedMs: at("2026-11-27", 12 * 60 + 30) } })],
    ["closed on the longest date", intoClose({ ...live, nowMs: at("2026-09-30", 16 * 60 + 30), today: { ...row, day: "2026-09-30", savedMs: at("2026-09-30", 15 * 60 + 30), price: 12345.5, pin: 12350, close: 12290.25 } })],
  ];
  let worst = 0;
  for (const [name, r, rowFailed] of states) {
    assert.equal(r.show, "card", name);
    assert.equal(r.what, MAGNET_SHORT, `${name}: the close magnet line`);
    const read = rowFailed ? "The session has closed. Today's saved row could not be read, so the close is not set against the close magnet here." : r.read;
    const pinAt = pinReadAt(r, r.state === "live" ? 1 : null, /closed, close magnet|early-close|longest/.test(name) ? row : null);
    const face = intoCloseFace(r, intoCloseStateChip(r, !!rowFailed), read, pinAt != null ? levelSetLabel("session") : null);
    if (pinAt != null) assert.ok(face.includes("Session set"), `${name}: a card with a level names its set`);
    assert.ok(face.includes(MAGNET_SHORT), `${name}: the line is on the face`);
    const words = wordCount(face.join(" "));
    worst = Math.max(worst, words);
    assert.ok(words <= CARD_WORD_BUDGET, `${name}: ${words} words on the face (${face.join(" | ")})`);
    for (const line of face) assert.ok(line.length <= 80, `${name}: a face line of ${line.length} characters: ${line}`);
    assert.doesNotMatch(face.join(" "), /\b(buy|sell|take|will|target|bias)/i, name);
  }
  assert.ok(worst >= 30, `the worst state is measured (${worst} words)`);
  // The quiet line (before the card's hour, no session) is one chip: no close magnet line there.
  assert.equal(intoClose({ ...live, nowMs: at(MON, 10 * 60) }).what, "");
  assert.deepEqual(intoCloseFace(intoClose({ ...live, nowMs: at(MON, 10 * 60) })), []);
  const card = readFileSync("client/src/components/IntoCloseCard.tsx", "utf8");
  // After the close the card is short: no sentence repeats "closed"; the chip says what is missing, the Details the rest.
  const noRow = intoClose({ ...live, nowMs: closed });
  assert.deepEqual(intoCloseFace(noRow, intoCloseStateChip(noRow)), ["Into the close", "closed at 4:00 PM ET · Monday, December 7, 2026", "Closed", MAGNET_SHORT, "not in the record", "Details"]);
  assert.equal(intoClose({ ...live, nowMs: closed, today: { ...row, pin: null } }).sub, "no magnet named at 3:30 PM ET");
  assert.match(card, /\{!r\.sub && r\.state !== "closed" && <p className="bc-close-read"/);
  // The card draws the face list's parts, the level's name as the tap, and keeps the full sentence in Details.
  assert.match(card, /data-testid=\{`\$\{testId\}-what`\}/);
  assert.match(card, /<DefineLevel label=\{CLOSE_MAGNET_NAME\}[^>]*>\{levelCalcName\("pin-near-price"\)\}<\/DefineLevel>/);
  assert.match(card, /r\.what && !read\.includes\(MAGNET_IS\) \? MAGNET_IS : null/);
});
