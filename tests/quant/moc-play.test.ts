import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gradeMocPlay, mocRecordLine, playAheadOfSpot, timeLeftGate, validMocPlay, MOC_RULES_VERSION, type MocBar, type MocPlay } from "../../shared/mocPlay";
import { briefReadLine, derivedTouchNote, farStrikeInMove, playWindowLine, spreadInMove, targetsInMove } from "../../shared/mocBrief";
import { enhancerBrief, EOD_SYSTEM_PROMPT } from "../../shared/eodEnhancer";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import { firstTargetBeyond } from "../../shared/mocBrief";

const T0 = 1_800_000_000; // seconds
const bar = (k: number, high: number, low: number, close: number): MocBar => ({ t: T0 + k * 300, high, low, close });
const saved = T0 * 1000, cutoff = (T0 + 6 * 300) * 1000, close = (T0 + 9 * 300) * 1000;
const long: MocPlay = { type: "WALL REJECTION", direction: "long", kind: "touch", entry: 7394, stop: 7389, target: 7464 };

test("the 2026-12-03 case: the index stops 0.42 above the wall, so the play never triggers", () => {
  const g = gradeMocPlay(long, [bar(0, 7401, 7396.15, 7396.25), bar(1, 7398, 7394.42, 7397.7), bar(2, 7407, 7397.29, 7406.41)], saved, cutoff, close)!;
  assert.equal(g.outcome, "not triggered");
  assert.equal(g.points, null);
});

test("a touch fills at the level; the target and the stop are read from the next bar on", () => {
  const hit = gradeMocPlay(long, [bar(0, 7400, 7393.5, 7396), bar(1, 7420, 7395, 7418), bar(2, 7470, 7417, 7466)], saved, cutoff, close)!;
  assert.deepEqual([hit.outcome, hit.fill, hit.exit, hit.points], ["target", 7394, 7464, 70]);
  // The stop is a 5-minute CLOSE below it: a dip under it that closes back above does not stop the play.
  const dip = gradeMocPlay(long, [bar(0, 7400, 7393.5, 7396), bar(1, 7397, 7385, 7392), bar(2, 7396, 7386, 7388)], saved, cutoff, close)!;
  assert.deepEqual([dip.outcome, dip.exit, dip.points], ["stop", 7388, -6]);
  const open = gradeMocPlay(long, [bar(0, 7400, 7393.5, 7396), bar(1, 7402, 7395, 7401)], saved, cutoff, close)!;
  assert.deepEqual([open.outcome, open.exit, open.points], ["open at the close", 7401, 7]);
  const both = gradeMocPlay(long, [bar(0, 7400, 7393.5, 7396), bar(1, 7470, 7380, 7385)], saved, cutoff, close)!;
  assert.equal(both.outcome, "target and stop in one bar");
  assert.equal(both.points, null);
});

test("no look-back and no entry after the cutoff", () => {
  // A touch in a bar that started before the save does not count; nor does one at or after the cutoff.
  assert.equal(gradeMocPlay(long, [bar(-1, 7400, 7390, 7396), bar(0, 7400, 7396, 7398)], saved, cutoff, close)!.outcome, "not triggered");
  assert.equal(gradeMocPlay(long, [bar(0, 7400, 7396, 7398), bar(6, 7400, 7390, 7396), bar(7, 7470, 7395, 7466)], saved, cutoff, close)!.outcome, "not triggered");
  assert.equal(gradeMocPlay(long, [], saved, cutoff, close), null);
});

test("a breakout enters on a 5-minute close through the level and stops on a close back through it", () => {
  const up: MocPlay = { type: "FLIP BREAKOUT", direction: "long", kind: "close-through", entry: 7400, stop: 7400, target: 7430 };
  assert.equal(validMocPlay(up), true);
  // A wick through that closes back below does not enter.
  assert.equal(gradeMocPlay(up, [bar(0, 7405, 7395, 7399)], saved, cutoff, close)!.outcome, "not triggered");
  const g = gradeMocPlay(up, [bar(0, 7405, 7395, 7403), bar(1, 7404, 7396, 7398)], saved, cutoff, close)!;
  assert.deepEqual([g.outcome, g.fill, g.exit, g.points], ["stop", 7403, 7398, -5]);
  const short: MocPlay = { type: "WALL REJECTION", direction: "short", kind: "touch", entry: 7450, stop: 7455, target: 7420 };
  const s = gradeMocPlay(short, [bar(0, 7450.5, 7440, 7442), bar(1, 7443, 7419, 7421)], saved, cutoff, close)!;
  assert.deepEqual([s.outcome, s.points], ["target", 30]);
  assert.equal(validMocPlay({ ...short, stop: 7440 }), false);
  assert.equal(validMocPlay({ ...long, target: 7390 }), false);
});

test("the first target is the nearest named level at least a point beyond the entry", () => {
  const lv = [{ name: "zero-γ", price: 7392 }, { name: "HVL", price: 7464 }, { name: "call wall", price: 7500 }];
  assert.equal(firstTargetBeyond(7394, "long", lv), 7464);
  assert.equal(firstTargetBeyond(7394, "short", lv), 7392);
  assert.equal(firstTargetBeyond(7600, "long", lv), null);
});

test("the record counts every outcome, gives index points, and says they are not the spread's result", () => {
  assert.match(mocRecordLine([]), /^Record of the picker's plays: not measured yet\. The first brief in a regular session that prints a play/);
  assert.match(mocRecordLine([{ outcome: "not gradable", points: null }, { outcome: null, points: null }]), /not measured yet \(1 saved with a trigger that is not a price level/);
  const line = mocRecordLine([
    { outcome: "not triggered", points: null }, { outcome: "target", points: 70 }, { outcome: "stop", points: -6 },
    { outcome: "open at the close", points: 7 }, { outcome: "target and stop in one bar", points: null }, { outcome: "not gradable", points: null }, { outcome: "not graded", points: null },
  ]);
  assert.equal(line, "Record of the picker's plays: 5 graded. never triggered 1; reached the first target 1; stopped 1; still open at the close 1; target and stop in the same bar, not decided, 1. Across the 3 that triggered (stopped, reached the target, or marked at the close), the index moved +71.0 points in the play's direction in total. These are index points against the play's own levels, not the result of the option spread the brief names. The first brief in a regular session that prints a play (from 9:45 AM ET, before the last entry time, its level inside the move options price for the time left) is the one saved; it is graded after the close from the index's 5-minute bars. A target counts when the index trades there; a stop counts on a 5-minute close beyond it. Saved with a trigger that is not a price level, so not graded: 1.");
});

test("the brief saves the play, grades due ones and carries the record", () => {
  const src = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(src, /saveMocPlay\(_lastMocPlay\.label, _lastMocPlay\.play, _lastMocPlay\.spot, eodNowMs, _lastMocPlay\.move\)/);
  assert.match(src, /## RECORD\\n\$\{mocRecord\(\)\.line\}/);
  const rec = readFileSync(new URL("../../server/mocPlayRecord.ts", import.meta.url), "utf8");
  assert.match(rec, /nowMs > close - NO_NEW_ENTRY_MINUTES \* 60_000\) return/);
  assert.match(rec, /INSERT OR IGNORE INTO moc_plays/);
});

test("a play is saved only while its entry is still ahead of the price, and a gap through the level fills at the open", () => {
  assert.equal(playAheadOfSpot(long, 7400), true);             // put wall below the price
  assert.equal(playAheadOfSpot(long, 7390), false);            // "wall" already above the price: stale levels
  assert.equal(playAheadOfSpot(long, 7700), false);            // more than 3% away
  const short: MocPlay = { type: "WALL REJECTION", direction: "short", kind: "touch", entry: 7450, stop: 7455, target: 7420 };
  assert.equal(playAheadOfSpot(short, 7440), true);
  assert.equal(playAheadOfSpot(short, 7460), false);
  const up: MocPlay = { type: "FLIP BREAKOUT", direction: "long", kind: "close-through", entry: 7400, stop: 7400, target: 7430 };
  assert.equal(playAheadOfSpot(up, 7395), true);               // the break is still ahead
  assert.equal(playAheadOfSpot(up, 7405), false);              // already through: a break cannot be observed
  assert.equal(playAheadOfSpot(long, NaN), false);
  const g = gradeMocPlay(long, [{ t: T0, open: 7391, high: 7396, low: 7390, close: 7395 }, bar(1, 7402, 7394, 7401)], saved, cutoff, close)!;
  assert.deepEqual([g.fill, g.outcome, g.points], [7391, "open at the close", 10]);
  const rec = readFileSync(new URL("../../server/mocPlayRecord.ts", import.meta.url), "utf8");
  assert.match(rec, /validMocPlay\(play\) && playAheadOfSpot\(play, spot, move\)/);
  assert.match(rec, /nowMs < open \+ 15 \* 60_000/);
});

// Rules 2 (2026-12-07): the level a play is built on must sit inside the move options still price for the time left.
const at = (d: string, m: number) => etWallToEpochMs(d, m);
const LEVELS = [{ name: "call wall", price: 7300 }, { name: "put wall", price: 7150 }, { name: "zero-γ", price: 7290 }, { name: "gamma flip", price: 7290 }, { name: "HVL", price: 7412 }];

test("the 2026-12-07 case: near 7,200 with minutes left, a play on a flip 90 points away is withheld, in plain words", () => {
  const g = timeLeftGate({ spot: 7200, level: { name: "gamma flip", price: 7290 }, others: LEVELS, move: 12, nowMs: at("2026-12-07", 15 * 60 + 42) });
  assert.equal(g.state, "no_level");
  assert.equal(g.line, "No play for the time left: the nearest level, put wall 7,150, is 50 points away and options price about 12 points by the close (read at 3:42 PM Eastern). The level this play is built on, gamma flip 7,290, is 90 points away.");
  // The play's own level is the nearest one: the sentence the owner was promised, word for word.
  const own = timeLeftGate({ spot: 7200, level: { name: "put wall", price: 7150 }, others: LEVELS, move: 12, nowMs: at("2026-12-07", 15 * 60 + 42) });
  assert.equal(own.line, "No play for the time left: the nearest level, put wall 7,150, is 50 points away and options price about 12 points by the close (read at 3:42 PM Eastern).");
  // A nearer level exists and is in reach, but the picker did not build on it: said, not hidden.
  const other = timeLeftGate({ spot: 7200, level: { name: "HVL", price: 7412 }, others: [{ name: "put wall", price: 7195 }], move: 12, nowMs: at("2026-12-07", 14 * 60) });
  assert.match(other.line, /^No play for the time left: the level this play is built on, HVL 7,412, is 212 points away and options price about 12 points by the close \(read at 2:00 PM Eastern\)\. Put wall 7,195 is 5 points away, but the picker's rules build no play on it in this regime\.$/);
});

test("a level inside the priced move passes, the edge counts as inside, and the line says how far and how much is priced", () => {
  const g = timeLeftGate({ spot: 7200, level: { name: "put wall", price: 7195 }, others: LEVELS, move: 12, nowMs: at("2026-12-07", 14 * 60 + 30) });
  assert.equal(g.state, "play");
  assert.equal(g.line, "put wall 7,195 is 5 points from the price, inside the move options price for the time left (about 12 points by the close, read at 2:30 PM Eastern).");
  // The read time is the option data's when it is given.
  assert.match(timeLeftGate({ spot: 7200, level: { name: "put wall", price: 7195 }, move: 12, nowMs: at("2026-12-07", 14 * 60 + 30), moveReadMs: at("2026-12-07", 14 * 60 + 29) }).line, /read at 2:29 PM Eastern\)\.$/);
  assert.equal(timeLeftGate({ spot: 7200, level: { name: "call wall", price: 7212 }, move: 12, nowMs: at("2026-12-07", 14 * 60 + 30) }).state, "play");
  assert.equal(timeLeftGate({ spot: 7200, level: { name: "call wall", price: 7212.5 }, move: 12, nowMs: at("2026-12-07", 14 * 60 + 30) }).state, "no_level");
});

test("past the last entry time the brief says so with both times; with no priced move the play is withheld with the reason", () => {
  const late = timeLeftGate({ spot: 7200, level: { name: "put wall", price: 7198 }, move: 12, nowMs: at("2026-12-07", 15 * 60 + 50) });
  assert.equal(late.state, "past_last_entry");
  assert.equal(late.line, "No new play: the last entry time was 3:45 PM Eastern and this brief was read at 3:50 PM Eastern, 10 minutes before the close.");
  assert.equal(timeLeftGate({ spot: 7200, level: { name: "put wall", price: 7198 }, move: 12, nowMs: at("2026-12-07", 15 * 60 + 44) }).state, "play");
  // An early close (the day after Thanksgiving): the last entry time is 12:45 PM.
  assert.match(timeLeftGate({ spot: 7200, level: { name: "put wall", price: 7198 }, move: 12, nowMs: at("2026-11-27", 12 * 60 + 50) }).line, /last entry time was 12:45 PM Eastern and this brief was read at 12:50 PM Eastern, 10 minutes before the close/);
  const noMove = timeLeftGate({ spot: 7200, level: { name: "put wall", price: 7198 }, move: null, moveWhy: "the option data is a held copy after a failed refresh", nowMs: at("2026-12-07", 14 * 60) });
  assert.equal(noMove.state, "no_priced_move");
  assert.equal(noMove.line, "No play: the move options price for the time left was not read (the option data is a held copy after a failed refresh), so no level can be checked against it.");
  for (const t of [at("2026-12-07", 16 * 60 + 1), at("2026-12-05", 11 * 60), at("2026-12-25", 11 * 60)]) {
    assert.equal(timeLeftGate({ spot: 7200, level: { name: "put wall", price: 7198 }, move: 12, nowMs: t }).state, "no_session");
  }
});

test("no gate sentence reads as an instruction", () => {
  const lines = [
    timeLeftGate({ spot: 7200, level: { name: "gamma flip", price: 7290 }, others: LEVELS, move: 12, nowMs: at("2026-12-07", 15 * 60 + 42) }).line,
    timeLeftGate({ spot: 7200, level: { name: "put wall", price: 7195 }, move: 12, nowMs: at("2026-12-07", 14 * 60) }).line,
    timeLeftGate({ spot: 7200, level: { name: "put wall", price: 7195 }, move: 12, nowMs: at("2026-12-07", 15 * 60 + 50) }).line,
    timeLeftGate({ spot: 7200, level: { name: "put wall", price: 7195 }, move: null, nowMs: at("2026-12-07", 14 * 60) }).line,
    timeLeftGate({ spot: 7200, level: { name: "put wall", price: 7195 }, move: 12, nowMs: at("2026-12-05", 14 * 60) }).line,
    playWindowLine(at("2026-12-07", 15 * 60 + 33)) ?? "",
  ];
  for (const l of lines) assert.doesNotMatch(l, /\b(buy|sell|take|enter|exit|will|should)\b/i, l);
  assert.equal(playWindowLine(at("2026-12-07", 15 * 60 + 33)), "Last entry time 3:45 PM Eastern; the session closes at 4:00 PM Eastern. Read at 3:33 PM Eastern, 12 minutes before the last entry time.");
  assert.equal(playWindowLine(at("2026-12-07", 16 * 60 + 5)), null);
});

test("rules 2: a saved entry must be inside the priced move, old rows are graded but counted apart, and the brief withholds a failed play", () => {
  assert.equal(MOC_RULES_VERSION, 2);
  assert.equal(playAheadOfSpot(long, 7400, 10), true);    // 6 points below, 10 priced
  assert.equal(playAheadOfSpot(long, 7420, 10), false);   // 26 points below, 10 priced: rules 1 saved this
  assert.equal(playAheadOfSpot(long, 7420), true);        // the rules 1 behaviour, kept for rows already saved
  // No date: rules 1 rows were also saved on 2026-12-07 itself, before rules 2 shipped.
  assert.match(mocRecordLine([], 3), / Saved under the earlier rule \(an entry anywhere within 3% of the price\), kept and not counted here: 3\.$/);
  assert.doesNotMatch(mocRecordLine([], 3), /before 2026|Saved before/);
  assert.doesNotMatch(mocRecordLine([]), /earlier rule/);
  const rec = readFileSync(new URL("../../server/mocPlayRecord.ts", import.meta.url), "utf8");
  assert.match(rec, /SELECT \* FROM moc_plays WHERE outcome IS NULL ORDER BY day/, "rows of every rules version are still graded");
  assert.match(rec, /set\.run\(g\.outcome, g\.fill, g\.exit, g\.points, nowMs, r\.day, r\.rules\)/);
  assert.match(rec, /SELECT \* FROM moc_plays WHERE rules = \? ORDER BY day/, "the record line counts the current rules only");
  const src = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(src, /_lastMocPlay = gate\.state === "play" \? \{/, "a withheld play is not saved");
  assert.match(src, /\.\.\.\(gate\.state !== "play" \? \[\s+`- \$\{gate\.line\}`,/, "a withheld play prints the reason in place of the setup");
  assert.match(src, /const withheld = _lastMocGate && _lastMocGate\.state !== "play"/);
  assert.doesNotMatch(src, /enter 2:30-3:00 ET, close by 3:55 ET`,\s+\};\s+[^]*- Time horizon:/, "the fixed entry-window line is no longer printed");
  assert.doesNotMatch(src, /`- Time horizon: /);
});

test("the brief's one-day move is the price times the one-day IV the form sends, not divided by sqrt(252) a second time", () => {
  const src = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(src, /const oneDayEm = spx > 0 && iv > 0 \? spx \* \(iv \/ 100\) : 0;/);
  const desk = readFileSync(new URL("../../client/src/components/TradeDesk.tsx", import.meta.url), "utf8");
  assert.match(desk, /const iv1d = vixVal != null \? \(vixToAtmPct\(vixVal\) \/ Math\.sqrt\(252\)\)\.toFixed\(2\) : null;/, "the form's IV is already a one-day figure");
});

// Review of 2026-12-07 (PR #339).
const MON = "2026-12-07";

test("the enhancers are sent the move still priced, its read time and the rule; the system prompt says the same and no fixed window", () => {
  const b = enhancerBrief({
    nowMs: at(MON, 15 * 60 + 44), qBucket: "FRAGILE", pricedMove: { move: 12, readMs: at(MON, 15 * 60 + 43), why: null },
    spx: 7200, vix: 18, iv: 1.1, qscore: 70, gex: -1.2, callWall: 7412, putWall: 7195, zeroGamma: 7290, hvl: 7300, gammaFlip: 7205,
    pcRatio: 1.1, opex: false, notes: "",
  });
  assert.match(b, /CURRENT MARKET STATE \(read at 3:44 PM Eastern on Monday, December 7, 2026\)/);
  assert.match(b, /Move options still price for the time left: about \u00b112 points \(the at-the-money call and put for today, together\), read at 3:43 PM Eastern\./);
  assert.match(b, /Edges of that move: 7,188 to 7,212\./);
  assert.match(b, /Levels inside that move: Put Wall 7,195 \(5 points away\), Gamma Flip 7,205 \(5 points away\)\./);
  assert.match(b, /Call Wall 7,412 \(200 points past the move still priced\)/);
  assert.match(b, /Last entry time 3:45 PM Eastern; the session closes at 4:00 PM Eastern\. This brief was read at 3:44 PM Eastern\./);
  assert.match(b, /- A setup only on a level inside the move still priced; every target and spread strike inside it\./);
  assert.match(b, /write "No play" and explain why only/);
  assert.match(b, /never tell the reader to buy, sell or take a position/);
  // Not read: the brief says so and says "No play".
  const none = enhancerBrief({ nowMs: at(MON, 15 * 60), qBucket: "MIXED", pricedMove: { move: null, why: "the option data is a held copy after a failed refresh" }, spx: 7200, vix: 18, iv: 1.1, qscore: 40, gex: 1, callWall: 7250, putWall: 7150, zeroGamma: 7190, hvl: 7200, gammaFlip: 7190, pcRatio: 1, opex: false });
  assert.match(none, /not read \(the option data is a held copy after a failed refresh\)\. No level can be checked against it: write "No play"/);
  // Past the last entry time.
  assert.match(enhancerBrief({ nowMs: at(MON, 15 * 60 + 50), qBucket: "MIXED", pricedMove: { move: 8 }, spx: 7200, vix: 18, iv: 1.1, qscore: 40, gex: 1, callWall: 7250, putWall: 7150, zeroGamma: 7190, hvl: 7200, gammaFlip: 7190, pcRatio: 1, opex: false }), /after the last entry time: write "No play"/);
  assert.doesNotMatch(EOD_SYSTEM_PROMPT, /3:00-3:45|Last-entry window|2:30-3:00|best time to enter|Hard 3:45/);
  assert.match(EOD_SYSTEM_PROMPT, /A setup may be built only on a level inside that move\. Every target and every spread strike stays inside it\./);
  assert.match(EOD_SYSTEM_PROMPT, /write "No play" under PRIMARY SETUP/);
  assert.match(EOD_SYSTEM_PROMPT, /never tell the reader to buy, sell or take a position/);
  const src = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(src, /const userBrief = enhancerBrief\(\{/);
  assert.doesNotMatch(src, /const EOD_SYSTEM_PROMPT = /, "one system prompt, the shared one");
  assert.match(src, /const claudePromise = withheld \? Promise\.reject/);
  assert.match(src, /const gptPromise = withheld \? Promise\.reject/);
});

test("a play's target and spread are held to the move still priced, and a level past it says how far past", () => {
  // The review's case: SPX 7,200, flip 7,205 (in reach, 12 points priced), call wall 7,412.
  assert.equal(spreadInMove("debit", 7200, 7412, "call", 7200, 12), "SPX 7200/7210 call debit spread (far strike held inside the move still priced; 7,412, the far strike the picker named, lies 200 points past the move still priced)");
  const t = targetsInMove(7205, "long", [{ name: "call wall", price: 7412 }], 7200, 12);
  assert.deepEqual(t, { text: "the edge of the move still priced, 7,212 (call wall 7,412 lies 200 points past the move still priced)", first: 7212 });
  // Inside the move: kept as named; the next one past it is said with its distance.
  assert.deepEqual(targetsInMove(7195, "long", [{ name: "zero-γ", price: 7206 }, { name: "HVL", price: 7300 }], 7200, 12), { text: "zero-γ 7,206; HVL 7,300 lies 88 points past the move still priced", first: 7206 });
  assert.deepEqual(targetsInMove(7211, "long", [{ name: "call wall", price: 7412 }], 7200, 12).first, 7212);
  assert.deepEqual(targetsInMove(7212, "long", [{ name: "call wall", price: 7412 }], 7200, 12), { text: "no target inside the move still priced (call wall 7,412 lies 200 points past the move still priced)", first: null });
  // Short side, and a credit spread whose wing is past the move.
  assert.equal(spreadInMove("credit", 7205, 7220, "call", 7200, 12), "SPX 7205/7210 call credit spread (far strike held inside the move still priced; 7,220, the far strike the picker named, lies 8 points past the move still priced)");
  assert.equal(spreadInMove("debit", 7200, 7180, "put", 7200, 12), "SPX 7200/7190 put debit spread (far strike held inside the move still priced; 7,180, the far strike the picker named, lies 8 points past the move still priced)");
  assert.equal(spreadInMove("credit", 7205, 7215, "call", 7200, 3), "no call spread with both strikes inside the move still priced (about 3 points)");
  assert.equal(spreadInMove("credit", 7205, 7210, "call", 7200, 12), "SPX 7205/7210 call credit spread");
  assert.equal(farStrikeInMove(7200, 7412, 7200, null), 7412, "no move given: unchanged (the play is withheld then anyway)");
  // The brief uses them for every structure and target, and grades the held target.
  const src = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(src, /const verticalBuy = \(long: number, short: number, side: "call" \| "put"\) => spreadInMove\("debit"/);
  assert.match(src, /const verticalSell = \(short: number, long: number, side: "call" \| "put"\) => spreadInMove\("credit"/);
  assert.doesNotMatch(src, /target: `HVL \$\{hvl|target: aboveZg \? `call wall|target: `back to HVL|targetsBeyond\(|firstTargetBeyond\(/);
  assert.match(src, /entry: gammaFlip, stop: gammaFlip, target: tgt\(gammaFlip/);
});

test("the derived targets: dropped when the play is withheld; otherwise each touch figure is a full-day rule of thumb with its n, and a far level says how far past", () => {
  const n = derivedTouchNote({ name: "Call Wall", price: 7412, adjProb: 0.04, wfTouchRate: 0.52, wfN: 1162 }, 7200, 12);
  assert.equal(n, "about 4% to be touched within a full day, a rule of thumb (a walk-forward touch rate of 52% on 1,162 observations, adjusted for distance), not a count for the time left; 200 points past the move still priced");
  assert.doesNotMatch(derivedTouchNote({ name: "Put Wall", price: 7195, adjProb: 0.6, wfTouchRate: 0.5, wfN: 1162 }, 7200, 12), /past the move/);
  assert.match(derivedTouchNote({ name: "HVL", price: 7195, adjProb: 0.6, wfTouchRate: 0.5 }, 7200, 12), /on a count the table did not give/);
  const src = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(src, /const shownTargets = withheld \|\| !derivedTargets \? null :/);
  assert.match(src, /derivedTargets: shownTargets,/);
  assert.doesNotMatch(src, /adj touch/);
  const td = readFileSync(new URL("../../server/targetDerivation.ts", import.meta.url), "utf8");
  assert.match(td, /wfN: stats\.n,/);
  const desk = readFileSync(new URL("../../client/src/components/TradeDesk.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(desk, /adj touch/);
});

test("the printed brief names the time it was read, never a relative time; the card shows the build time", () => {
  assert.equal(briefReadLine(at(MON, 15 * 60 + 30)), "Read at 3:30 PM Eastern on Monday, December 7, 2026. This brief does not update on its own; every level and time in it is as of then.");
  const lines = [
    playWindowLine(at(MON, 15 * 60 + 30)) ?? "",
    timeLeftGate({ spot: 7200, level: { name: "put wall", price: 7195 }, move: 12, nowMs: at(MON, 15 * 60 + 30) }).line,
    timeLeftGate({ spot: 7200, level: { name: "put wall", price: 7195 }, move: 12, nowMs: at(MON, 15 * 60 + 50) }).line,
  ];
  for (const l of lines) {
    assert.match(l, /read at \d{1,2}:\d{2} PM Eastern/i, l);
    assert.doesNotMatch(l, /\bnow\b|from now|\bago\b/, l);
  }
  const src = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(src, /`_\$\{briefReadLine\(input\.nowMs\)\}_`,/);
  assert.match(src, /readLine: briefReadLine\(eodNowMs\),/);
  const desk = readFileSync(new URL("../../client/src/components/TradeDesk.tsx", import.meta.url), "utf8");
  assert.match(desk, /data-testid="text-eod-read-at">\{result\.meta\.readLine\}/);
});
