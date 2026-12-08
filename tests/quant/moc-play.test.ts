import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gradeMocPlay, mocRecordLine, moveReadAt, playAheadOfSpot, timeLeftGate, triggerGate, validMocPlay, MOC_RULES_VERSION, type MocBar, type MocPlay } from "../../shared/mocPlay";
import { briefReadLine, derivedTouchNote, farStrikeInMove, flagPastMove, noSpreadLine, pastMoveText, playWindowLine, spreadFitsMove, spreadGate, spreadInMove, spreadStrikes, stopText, targetsInMove, verticalSpread, NO_LEVEL_BEYOND } from "../../shared/mocBrief";
import { enhancerBrief, EOD_SYSTEM_PROMPT } from "../../server/eodEnhancer";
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
  assert.equal(line, "Record of the picker's plays: 5 graded. never triggered 1; reached the first target 1; stopped 1; still open at the close 1; target and stop in the same bar, not decided, 1. Across the 3 that triggered (stopped, reached the target, or marked at the close), the index moved +71.0 points in the play's direction in total. These are index points against the play's own levels, not the result of the option spread the brief names. The first brief in a regular session that prints a play (from 9:45 AM ET, before the last entry time, its level inside the move options price for the time left) is the one saved; it is graded after the close from the index's 5-minute bars. The first target is the nearest named level beyond the entry, or the edge of the move still priced when that level lies past it. A target counts when the index trades there; a stop counts on a 5-minute close beyond it. Saved with a trigger that is not a price level, so not graded: 1.");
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
  assert.match(src, /const v = verticalSpread\(kind, near, far, side, spx, mv, strikeStep\);/);
  assert.match(src, /const verticalBuy = \(long: number, short: number, side: "call" \| "put"\) => vertical\("debit"/);
  assert.match(src, /const verticalSell = \(short: number, long: number, side: "call" \| "put"\) => vertical\("credit"/);
  assert.doesNotMatch(src, /target: `HVL \$\{hvl|target: aboveZg \? `call wall|target: `back to HVL|targetsBeyond\(|firstTargetBeyond\(/);
  assert.match(src, /entry: gammaFlip, stop: gammaFlip, target: tgt\(gammaFlip/);
});

test("the derived targets: dropped when the play is withheld; otherwise each touch figure is a full-day rule of thumb with its n, and a far level says how far past", () => {
  const n = derivedTouchNote({ name: "Call Wall", price: 7412, adjProb: 0.04, wfTouchRate: 0.52, wfN: 1162 }, 7200, 12);
  assert.equal(n, "about 4% to be touched within a full day, a rule of thumb (a walk-forward touch rate of 52% on 1,162 observations, adjusted for distance), not a count for the time left; 200 points past the move still priced");
  assert.doesNotMatch(derivedTouchNote({ name: "Put Wall", price: 7195, adjProb: 0.6, wfTouchRate: 0.5, wfN: 1162 }, 7200, 12), /past the move/);
  assert.match(derivedTouchNote({ name: "HVL", price: 7195, adjProb: 0.6, wfTouchRate: 0.5 }, 7200, 12), /on a count the table did not give/);
  const src = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(src, /const shownTargets = withheld \|\| !dt \? null :/);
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
  // One read line, on the card above the brief; the brief itself does not repeat it.
  assert.doesNotMatch(src, /`_\$\{briefReadLine\(input\.nowMs\)\}_`,/);
  assert.match(src, /readLine: briefReadLine\(eodNowMs\),/);
  const desk = readFileSync(new URL("../../client/src/components/TradeDesk.tsx", import.meta.url), "utf8");
  assert.match(desk, /data-testid="text-eod-read-at">\{result\.meta\.readLine\}/);
});

// Re-review of 2026-12-07 (PR #339).
test("the edge of the move is a target only when a named level lies beyond the entry and past the edge", () => {
  // Probe 1: the only level is on the wrong side of the entry. No target is invented at the edge.
  assert.deepEqual(targetsInMove(7195, "long", [{ name: "call wall", price: 7180 }], 7200, 12), { text: NO_LEVEL_BEYOND, first: null });
  assert.equal(NO_LEVEL_BEYOND, "no named level beyond the entry");
  // Probe 2: a short fade toward an HVL that lies above the price: no target.
  assert.deepEqual(targetsInMove(7200, "short", [{ name: "HVL", price: 7205 }], 7200, 8), { text: NO_LEVEL_BEYOND, first: null });
  // A level beyond the entry and past the edge: the edge is the target, and the level is named with its distance.
  assert.deepEqual(targetsInMove(7205, "long", [{ name: "call wall", price: 7412 }], 7200, 12).first, 7212);
  // The record line says what a first target can be.
  assert.match(mocRecordLine([]), /The first target is the nearest named level beyond the entry, or the edge of the move still priced when that level lies past it\./);
  const src = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(src, /when no wall lies beyond the flip, there is none/);
});

test("plays triggered at the full-day 1D EM edge are not printed when that edge lies past the move still priced", () => {
  // 3:40 PM: SPX 7,200, HVL 7,197 (3 points, in reach), 1D IV 0.8% (1D EM about 58 points), about 8 points priced.
  const nowMs = at(MON, 15 * 60 + 40);
  const g = timeLeftGate({ spot: 7200, level: { name: "HVL", price: 7197 }, move: 8, nowMs });
  assert.equal(g.state, "play");
  const held = triggerGate(g, { name: "HVL plus the 1D EM", price: 7197 + 57.6 }, 7200, nowMs, null, "trigger");
  assert.equal(held.state, "no_level");
  assert.equal(held.line, "No play for the time left: this play's trigger, HVL plus the 1D EM 7,255, lies 47 points past the move options price for the time left (about 8 points by the close, read time not known).");
  assert.equal(triggerGate(g, { name: "1D EM upper", price: 7257.6 }, 7200, nowMs, undefined, "stop").line, "No play for the time left: this play's stop, 1D EM upper 7,258, lies 50 points past the move options price for the time left (about 8 points by the close, read at 3:40 PM Eastern).");
  // Inside the move: unchanged.
  assert.equal(triggerGate(g, { name: "1D EM upper", price: 7206 }, 7200, nowMs).state, "play");
  const src = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(src, /const emOut = mv != null && oneDayEm > mv;/);
  assert.equal((src.match(/if \(!emOut\) alternates\.push\(\{\s+type: "MEAN REVERSION"/g) ?? []).length, 2, "both 1D EM mean-reversion alternates are dropped when the edge lies past the move");
  assert.match(src, /if \(mrTrigger\) gate = triggerGate\(gate, mrTrigger,/);
  assert.match(src, /if \(mrStop\) gate = triggerGate\(gate, mrStop,/);
  assert.doesNotMatch(src, /"1D EM extension hit"|SPX at \\u22651D EM extension/);
});

test("a stop past the move says how far past; the read time is said as not known when the chain carried none", () => {
  assert.equal(stopText("above", 7260, "1D EM upper", 7208, 8), "close above 7,260 (1D EM upper; 44 points past the move still priced)");
  assert.equal(stopText("below", 7195, null, 7200, 12), "close below 7,195");
  assert.equal(timeLeftGate({ spot: 7200, level: { name: "put wall", price: 7195 }, move: 12, nowMs: at(MON, 14 * 60), moveReadMs: null }).line, "put wall 7,195 is 5 points from the price, inside the move options price for the time left (about 12 points by the close, read time not known).");
  const b = enhancerBrief({ nowMs: at(MON, 15 * 60), qBucket: "MIXED", pricedMove: { move: 12, readMs: null }, spx: 7200, vix: 18, iv: 1, qscore: 40, gex: 1, callWall: 7250, putWall: 7150, zeroGamma: 7190, hvl: 7200, gammaFlip: 7190, pcRatio: 1, opex: false });
  assert.match(b, /\(the at-the-money call and put for today, together\), read time not known\./);
  const rec = readFileSync(new URL("../../server/intoCloseRecord.ts", import.meta.url), "utf8");
  assert.match(rec, /readMs: Number\.isFinite\(b\.chainReceivedAtMs\) \? Number\(b\.chainReceivedAtMs\) : null/);
});

test("the enhancers' text is checked against the move before it is shown, and their prompt hedges", () => {
  const out = flagPastMove("Primary: SPX 7200/7210 call debit spread. Target 7,412, then 7395.5. Built 2026-12-07 at 3:44 PM.", 7200, 12);
  assert.equal(out, "Primary: SPX 7200/7210 call debit spread. Target 7,412, then 7395.5. Built 2026-12-07 at 3:44 PM.\n\n**Checked against the move still priced:**\n- 7,396 mentioned above lies 184 points past the move still priced (about 12 points by the close).\n- 7,412 mentioned above lies 200 points past the move still priced (about 12 points by the close).");
  assert.equal(flagPastMove("Target 7,205.", 7200, 12), "Target 7,205.");
  assert.equal(flagPastMove("Target 7,412.", 7200, null), "Target 7,412.");
  assert.match(EOD_SYSTEM_PROMPT, /Hedge every claim; never say 'will'\./);
  assert.doesNotMatch(EOD_SYSTEM_PROMPT, /No hedging language/);
  const src = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(src, /claude: claudeResult\.status === "fulfilled" \? flagPastMove\(claudeResult\.value, spotN, pm\.move\) : null,/);
  assert.match(src, /gpt: gptResult\.status === "fulfilled" \? flagPastMove\(gptResult\.value, spotN, pm\.move\) : null,/);
  assert.match(src, /from "\.\/eodEnhancer";/, "the enhancer prompt is server-only");
  const desk = readFileSync(new URL("../../client/src/components/TradeDesk.tsx", import.meta.url), "utf8");
  assert.match(desk, /const enhancerNote = result\?\.meta\?\.withheld \? `Not asked: \$\{result\.meta\.withheld\}` : null;/);
  assert.match(desk, /\{error && !note && \(/, "a withheld play's 'not asked' is not drawn as an error");
});

test("derived touch figures measured on stand-ins say so", () => {
  const t = { name: "Call Wall", price: 7205, adjProb: 0.45, wfTouchRate: 0.52, wfN: 1162 };
  assert.equal(derivedTouchNote(t, 7200, 12, false), "about 45% to be touched within a full day, a rule of thumb (a walk-forward touch rate of 52% on 1,162 observations, adjusted for distance), measured on volatility-band stand-ins for this level, not on dealer levels, not a count for the time left");
  assert.doesNotMatch(derivedTouchNote(t, 7200, 12, true), /stand-ins/);
  const td = readFileSync(new URL("../../server/targetDerivation.ts", import.meta.url), "utf8");
  assert.match(td, /dealerLevelsTested = getWalkForwardSummary\(\)\.dealerLevelsTested;/);
});

// Follow-ups to PR #339 (review of 2026-12-07).
test("a play whose spread cannot fit inside the move is withheld, primary and alternate, and the primary is not saved", () => {
  // The review's case: 3:40 PM, the S&P 500 at 7,200, the call wall at 7,205, about 8 points priced.
  const nowMs = at(MON, 15 * 60 + 40);
  const g = timeLeftGate({ spot: 7200, level: { name: "call wall", price: 7205 }, move: 8, nowMs, moveReadMs: nowMs });
  assert.equal(g.state, "play", "the wall itself is in reach");
  // WALL REJECTION 7205/7220 call credit spread and FLIP BREAKOUT 7205/7225 call debit spread: no strike pair fits.
  assert.equal(spreadFitsMove("credit", 7205, 7220, 7200, 8), false);
  assert.equal(spreadFitsMove("debit", 7205, 7225, 7200, 8), false);
  assert.match(spreadInMove("credit", 7205, 7220, "call", 7200, 8), /^no call spread with both strikes inside the move still priced/);
  const held = spreadGate(g, spreadFitsMove("credit", 7205, 7220, 7200, 8), moveReadAt(nowMs, nowMs));
  assert.equal(held.state, "no_level");
  assert.equal(held.line, "No play for the time left: no spread fits inside the move options price for the time left (about 8 points by the close, read at 3:40 PM Eastern).");
  assert.equal(noSpreadLine(8, moveReadAt(null, nowMs)), "No play for the time left: no spread fits inside the move options price for the time left (about 8 points by the close, read time not known).");
  assert.doesNotMatch(held.line, /\b(buy|sell|take|will|should)\b/i);
  // A spread that fits (moved in or as named) leaves the gate alone; an already withheld gate keeps its own reason.
  assert.equal(spreadFitsMove("debit", 7200, 7412, 7200, 12), true);
  assert.equal(spreadGate(g, true, "read at 3:40 PM Eastern"), g);
  const late = timeLeftGate({ spot: 7200, level: { name: "call wall", price: 7205 }, move: 8, nowMs: at(MON, 15 * 60 + 50) });
  assert.equal(spreadGate(late, false, "read at 3:50 PM Eastern"), late);
  assert.equal(spreadFitsMove("credit", 7205, 7220, 7200, null), true, "no move read: the time-left gate withholds the play already");
  // The brief: the primary is gated on its structure before the gate is kept, so it is neither printed nor saved and
  // the enhancers are not asked; an alternate that does not fit prints the reason only.
  const src = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(src, /return \{ structure: v\.text, fits: v\.fits \};/);
  assert.match(src, /const verticalBuy = \(long: number, short: number, side: "call" \| "put"\) => vertical\("debit", long, short, side\);/);
  assert.match(src, /const verticalSell = \(short: number, long: number, side: "call" \| "put"\) => vertical\("credit", short, long, side\);/);
  assert.match(src, /gate = spreadGate\(gate, fits\(primary\), readAt\);\s+_lastMocGate = gate;/);
  assert.match(src, /_lastMocPlay = gate\.state === "play" \? \{/);
  assert.match(src, /fits\(a\) \|\| pricedMove == null\s+\? `\$\{i \+ 1\}\. \$\{a\.type\} \(\$\{a\.direction\}\): \$\{a\.structure\}\. Trigger:/);
  assert.match(src, /: `\$\{i \+ 1\}\. \$\{a\.type\} \(\$\{a\.direction\}\): \$\{noSpreadLine\(pricedMove, readAt\)\}`\)/);
});

test("the text check skips counts and still catches strikes and \"7.4k\" prices", () => {
  const head = "\n\n**Checked against the move still priced:**\n";
  // The review's case: 6,000 is a count, 7200 the strike.
  assert.equal(flagPastMove("6,000 contracts at the 7200 strike.", 7100, 12), `6,000 contracts at the 7200 strike.${head}- 7,200 mentioned above lies 88 points past the move still priced (about 12 points by the close).`);
  for (const t of ["6,000 contracts", "6000 shares", "6,500 lots", "6,800 trades", "6,900 traded", "7,400 contracts", "7.4k contracts", "7400.5 contracts", "7,300 Contracts"]) {
    assert.equal(flagPastMove(`${t} today.`, 7100, 12), `${t} today.`, t);
  }
  // A price is still caught when a count word appears elsewhere.
  assert.match(flagPastMove("Calls traded at 7,300 with 6,000 contracts.", 7100, 12), /- 7,300 mentioned above lies 188 points past/);
  assert.doesNotMatch(flagPastMove("Calls traded at 7,300 with 6,000 contracts.", 7100, 12), /- 6,000/);
  // "7.4k" and "7.41K" are prices.
  assert.equal(flagPastMove("Upside toward 7.4k, then 7.41K.", 7200, 12), `Upside toward 7.4k, then 7.41K.${head}- 7,400 mentioned above lies 188 points past the move still priced (about 12 points by the close).\n- 7,410 mentioned above lies 198 points past the move still priced (about 12 points by the close).`);
  assert.equal(flagPastMove("Pin near 7.2k.", 7200, 12), "Pin near 7.2k.");
  assert.equal(flagPastMove("A 7.4kg weight, 17.4k views.", 7200, 12), "A 7.4kg weight, 17.4k views.");
  // Unchanged from before: decimals, dates and times.
  assert.match(flagPastMove("Target 7395.5.", 7200, 12), /- 7,396 mentioned above lies 184 points/);
  assert.equal(flagPastMove("Built 2026-12-07 at 3:44 PM.", 7200, 12), "Built 2026-12-07 at 3:44 PM.");
});

test("both spread strikes sit on the listed 5-point grid; a credit spread's short strike never rounds through its wall", () => {
  // The review's case: the call wall at 7,203 printed and saved "SPX 7203/7205 call credit spread"; SPX lists no 7,203.
  // Rounded down, the short call was 7,200: 3 points in the money at its own trigger, "tag of call wall 7203". A credit
  // spread's short strike rounds away from the price: 7,205. SPX 7,200 with 8 points priced (edge 7,208): the narrowest
  // pair, 7205/7210, runs past the edge, so no spread fits and the play is withheld.
  assert.deepEqual(spreadStrikes("credit", 7203, 7218, 7200, 8), { near: 7205, far: null, fits: false, farOnGrid: 7220 });
  assert.deepEqual(verticalSpread("credit", 7203, 7218, "call", 7200, 8), { text: "no call spread with both strikes inside the move still priced (about 8 points)", fits: false });
  const nowMs = at(MON, 15 * 60 + 40);
  const g = timeLeftGate({ spot: 7200, level: { name: "call wall", price: 7203 }, move: 8, nowMs, moveReadMs: nowMs });
  assert.equal(g.state, "play", "the wall itself is in reach");
  const held = spreadGate(g, verticalSpread("credit", 7203, 7218, "call", 7200, 8).fits, moveReadAt(nowMs, nowMs));
  assert.equal(held.state, "no_level");
  assert.equal(held.line, "No play for the time left: no spread fits inside the move options price for the time left (about 8 points by the close, read at 3:40 PM Eastern).");
  // With room in the move the short call sits at 7,205, above the wall, never below it.
  assert.equal(spreadInMove("credit", 7203, 7218, "call", 7200, 15), "SPX 7205/7215 call credit spread (far strike held inside the move still priced; 7,218, the far strike the picker named, lies 3 points past the move still priced)");
  assert.equal(spreadInMove("credit", 7203, 7218, "call", 7200, 30), "SPX 7205/7220 call credit spread");
  // The put wall mirror: 7,197 with SPX 7,200 and 8 points priced (edge 7,192). Rounded up it read "SPX 7200/7195 put
  // credit spread"; the short put now rounds down to 7,195, and 7195/7190 runs past the edge: withheld.
  assert.deepEqual(spreadStrikes("credit", 7197, 7182, 7200, 8), { near: 7195, far: null, fits: false, farOnGrid: 7180 });
  assert.equal(spreadFitsMove("credit", 7197, 7182, 7200, 8), false);
  assert.equal(spreadInMove("credit", 7197, 7182, "put", 7200, 30), "SPX 7195/7180 put credit spread");
  assert.equal(spreadInMove("credit", 7192, 7177, "put", 7200, 30), "SPX 7190/7175 put credit spread");
  // A debit spread's long strike still rounds toward the price: a breakout from 7,201 buys the 7,200 call.
  assert.equal(spreadInMove("debit", 7201, 7230, "call", 7201, 40), "SPX 7200/7230 call debit spread");
  assert.equal(spreadInMove("debit", 7199, 7170, "put", 7199, 40), "SPX 7200/7170 put debit spread");
  // No move read: the strikes are still rounded (the play is withheld then anyway).
  assert.deepEqual(spreadStrikes("credit", 7203, 7218, 7200, null), { near: 7205, far: 7220, fits: true, farOnGrid: 7220 });
  // Every strike printed is a multiple of 5; a credit call's short strike is never below the wall, a credit put's never above.
  for (const [near, far, spot, mv] of [[7203, 7218, 7197, 12], [7207, 7222, 7199, 25], [7193, 7178, 7201, 15], [7211, 7231, 7204, 20]]) {
    for (const kind of ["debit", "credit"] as const) {
      const k = spreadStrikes(kind, near, far, spot, mv);
      assert.equal(k.near % 5, 0, `${kind} ${near}`);
      if (k.far != null) assert.equal(k.far % 5, 0, `${kind} ${far}`);
      if (kind === "credit") assert.ok(far > near ? k.near >= near : k.near <= near, `${near}`);
    }
  }
  // The brief rounds with the strike step the code already knows for SPX, and carries the fit with each structure.
  const src = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(src, /const strikeStep = strikeSpacingFor\("SPX", spx\);/);
  assert.match(src, /const fits = \(p: Setup\) => p\.fits !== false;/);
  assert.doesNotMatch(src, /noFit|structure: vertical(Buy|Sell)\(/);
  const policy = readFileSync(new URL("../../server/schwabDataPolicy.ts", import.meta.url), "utf8");
  assert.match(policy, /if \(b === "SPX" \|\| b === "SPXW" \|\| b === "RUT"\) return 5;/);
});

test("a spread that fit on unlisted strikes and does not fit on the grid is withheld with the no-spread sentence", () => {
  // SPX 7,201 with about 3.5 points priced (edge 7,204.5); a breakout from 7,201 to a call wall at 7,204. Before: "SPX
  // 7201/7204 call debit spread", both strikes inside the move, neither listed. On the grid the narrowest pair is
  // 7200/7205, and 7,205 lies past the edge: no listed pair fits.
  assert.equal(farStrikeInMove(7201, 7204, 7201, 3.5), 7204, "the unlisted pair fit");
  assert.equal(spreadFitsMove("debit", 7201, 7204, 7201, 3.5), false);
  assert.deepEqual(verticalSpread("debit", 7201, 7204, "call", 7201, 3.5), { text: "no call spread with both strikes inside the move still priced (about 4 points)", fits: false });
  const g = timeLeftGate({ spot: 7201, level: { name: "gamma flip", price: 7202 }, move: 3.5, nowMs: at(MON, 15 * 60 + 40), moveReadMs: at(MON, 15 * 60 + 40) });
  assert.equal(g.state, "play");
  const held = spreadGate(g, verticalSpread("debit", 7201, 7204, "call", 7201, 3.5).fits, moveReadAt(at(MON, 15 * 60 + 40), at(MON, 15 * 60 + 40)));
  assert.equal(held.state, "no_level");
  assert.equal(held.line, "No play for the time left: no spread fits inside the move options price for the time left (about 4 points by the close, read at 3:40 PM Eastern).");
  // The same pair with a little more room fits on the grid.
  assert.equal(spreadInMove("debit", 7201, 7204, "call", 7201, 4), "SPX 7200/7205 call debit spread");
  assert.equal(spreadFitsMove("debit", 7201, 7204, 7201, 4), true);
});

test("the text check skips a count with one word before its unit and a bare \"7k\"", () => {
  const head = "\n\n**Checked against the move still priced:**\n";
  // The review's cases: "6,500 0DTE contracts" is a count; "7k" is not read as 7,000.
  assert.equal(flagPastMove("6,500 0DTE contracts at the 7200 strike.", 7100, 12), `6,500 0DTE contracts at the 7200 strike.${head}- 7,200 mentioned above lies 88 points past the move still priced (about 12 points by the close).`);
  for (const t of ["6,500 0DTE contracts", "6,500 SPX shares", "6,900 weekly lots", "6,800 trades", "6,900 traded"]) {
    assert.equal(flagPastMove(`${t} today.`, 7100, 12), `${t} today.`, t);
  }
  assert.equal(flagPastMove("About 7k in volume, toward 7K.", 7100, 12), "About 7k in volume, toward 7K.");
  assert.match(flagPastMove("Upside toward 7.4k.", 7200, 12), /- 7,400 mentioned above lies 188 points past/);
  // A strike named before a count word is still a price: "7,300 calls traded" names the 7,300 strike.
  assert.match(flagPastMove("The 7,300 calls traded heavily.", 7100, 12), /- 7,300 mentioned above lies 188 points past/);
  assert.match(flagPastMove("The 7,300 strike traded heavily.", 7100, 12), /- 7,300 mentioned above lies 188 points past/);
  // Trades and traded count only directly after the number: with a word between, the number is a price.
  for (const [t, p] of [["7,260 was traded", "7,260"], ["if 7,260 gets traded through", "7,260"], ["7250 is traded", "7,250"], ["7,260 then trades", "7,260"], ["7,300 level trades", "7,300"], ["7,260 area traded heavily", "7,260"]]) {
    assert.match(flagPastMove(`${t}.`, 7100, 12), new RegExp(`- ${p} mentioned above lies`), t);
  }
  // Two words before the unit are not skipped.
  assert.match(flagPastMove("7,300 more 0DTE contracts.", 7100, 12), /- 7,300 mentioned above/);
});

test("KEY LEVELS rows past the move say how far past, as the enhancers are asked to; the copied brief carries its read line", () => {
  assert.equal(pastMoveText("Call Wall", 7412, 7200, 12), "Call Wall 7,412 lies 200 points past the move still priced");
  assert.equal(pastMoveText("Put Wall", 7195, 7200, 12), null);
  const src = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(src, /const past = pastMoveText\(name, price, spx, mv\);\s+return `\| \$\{name\} \| \$\{shown\} \| \$\{role\} \| \$\{\(price - spx\)\.toFixed\(1\)\}\$\{past \? `; \$\{past\}` : ""\} \|`;/);
  for (const name of ["Call Wall", "Put Wall", "Zero Gamma", "HVL", "Gamma Flip"]) assert.match(src, new RegExp(`levelRow\\("${name}", `), name);
  assert.match(src, /\.\.\.weeklyTargets\.map\(\(t\) => levelRow\(t\.name, t\.strike,/);
  assert.doesNotMatch(src, /`\| Call Wall \| \$\{callWall/);
  assert.match(src, /live in server\/eodEnhancer\.ts/);
  const brief = readFileSync(new URL("../../shared/mocBrief.ts", import.meta.url), "utf8");
  assert.doesNotMatch(brief, /shared\/eodEnhancer\.ts/);
  assert.doesNotMatch(src, /shared\/eodEnhancer\.ts/);
  const desk = readFileSync(new URL("../../client/src/components/TradeDesk.tsx", import.meta.url), "utf8");
  assert.match(desk, /\{content && <CopyButton text=\{copyLead \? `\$\{copyLead\}\\n\\n\$\{content\}` : content\} \/>\}/);
  assert.equal((desk.match(/copyLead=\{result\?\.meta\?\.readLine \?\? null\}/g) ?? []).length, 3, "all three briefs");
  assert.match(desk, /<ReactMarkdown remarkPlugins=\{\[remarkGfm\]\}>\{content\}<\/ReactMarkdown>/, "the shown text is unchanged");
});
