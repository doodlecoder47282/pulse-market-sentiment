// Two faults fixed with the horizon boards (owner, Sunday, December 13, 2026):
//   1. the Models chart and model view printed "UPSIDE TARGET" and "DOWNSIDE TARGET": the levels now have plain names,
//      on the chart's tags, the rail, the level derivation, the record's labels and the Game plan's ladder names;
//   2. the Game plan card had the Friday-evening mismatch the week board fixed (next week's title over the ended week's
//      levels, from Friday's close to midnight Eastern and on a holiday Friday): the same rule as the week board's
//      (shared/gamePlan.ts staleWeekOf), at the same instants as tests/quant/week-board.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BANNED_WORDS_RE } from "../../shared/gamePlanRules";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import { buildHorizonDates } from "../../server/horizonDates";
import { buildGamePlan, gamePlanAi, gamePlanDetails, gamePlanFace, gamePlanStrings, ladderPart, rungName, staleWeekOf, staleWeekWhy, bannedWordIn } from "../../shared/gamePlan";
import { fixtureInputs } from "../../shared/gamePlanFixture";
import { MODEL_LEVEL_WORDS, modelLevelTag } from "../../shared/modelLevelWords";
import { cardLevelName } from "../../server/levelPlaybook";
import { DERIVATIONS } from "../../shared/levelDerivation";
import { envelopeTag, horizonHead } from "../../shared/modelFractal";

const TARGET = /\btargets?\b/i;

test("no level is named a target: the chart's tags, their meanings, the derivation, the rail and the record", () => {
  assert.equal(modelLevelTag("upsidePivot"), "SECOND LEVEL ABOVE");
  assert.equal(modelLevelTag("downsidePivot"), "SECOND LEVEL BELOW");
  assert.equal(rungName("upsidePivot"), "Second level above");
  assert.equal(rungName("downsidePivot"), "Second level below");
  for (const [k, w] of Object.entries(MODEL_LEVEL_WORDS)) { assert.ok(!TARGET.test(w.tag), `${k} tag ${w.tag}`); assert.ok(!TARGET.test(w.means), `${k}: ${w.means}`); }
  for (const d of DERIVATIONS) for (const s of [...d.names, d.rule, d.inputs, d.handSet ?? ""]) assert.ok(!TARGET.test(s), `${d.id}: ${s}`);
  const panel = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  assert.ok(!/UPSIDE TARGET|DOWNSIDE TARGET/.test(panel), "the rail and the strip under the chart");
  assert.ok(panel.includes('<RailRow label={modelLevelTag("upsidePivot")}') && panel.includes('<RailRow label={modelLevelTag("downsidePivot")}'));
  const bt = readFileSync(new URL("../../client/src/components/BacktestOverlay.tsx", import.meta.url), "utf8");
  assert.ok(!/"(Upside|Downside) target"/.test(bt));
  const models = readFileSync(new URL("../../server/models.ts", import.meta.url), "utf8");
  assert.ok(!/name: "CHARM TARGET"|CHARM TGT/.test(models));
  // The Discord prints use the same names (review of #382).
  const card = readFileSync(new URL("../../server/discordBatcaveCard.ts", import.meta.url), "utf8");
  assert.ok(!/"CHARM TARGET"|"UPSIDE TARGET"|"DOWNSIDE TARGET"/.test(card), "the Discord card's level names");
  // t1 and t2 are spot plus or minus 0.8 and 1.6 times the floor-to-ceiling width: the site's STRETCH names.
  // Master list X5: the names come from the site's table, by where the view read the level.
  for (const k of ["t1Up", "t2Up", "t1Down", "t2Down", "charmTarget", "upsidePivot", "zommaBridge"]) assert.equal(cardLevelName(k), modelLevelTag(k), k);
  assert.deepEqual([cardLevelName("callWall", { own: [], shared: ["ceiling"] }), cardLevelName("callWall", null), cardLevelName("zeroGamma"), cardLevelName("charmFlip")], ["CEILING", "CALL WALL", "TURNING POINT", "TIME-DECAY FLIP"]);
  assert.doesNotMatch(card, /gamma flips? |vomma cluster|charm drag|zomma bridge|\u03b3-/, "no code words in the notes");
  // Every word the card prints for a level (its names, its notes and the wick zones) is in the house's words.
  const printed = [
    card.slice(card.indexOf("const ANNOTATIONS"), card.indexOf("function annotate(")),
    card.slice(card.indexOf('sectionRule("WICK ZONES")'), card.indexOf("HALF-WIDTH")),
  ];
  assert.ok(printed.every((x) => x.length > 40), "the card's regions were found");
  for (const lit of printed.join("\n").match(/"[^"\n]*"|`[^`\n]*`/g) ?? []) assert.ok(!BANNED_WORDS_RE.test(lit), lit);
  const alert = readFileSync(new URL("../../server/discord.ts", import.meta.url), "utf8");
  assert.ok(!/UPSIDE TARGET|DOWNSIDE TARGET/.test(alert), "the Discord level alert");
  assert.ok(alert.includes("NEXT LEVEL UP ") && alert.includes("NEXT LEVEL DOWN "));
  // The chart's envelope tags carry the real end dates with the year.
  assert.equal(horizonHead("week", "2026-12-18", "2026-12-14"), "Week to Fri Dec 18, 2026");
  assert.equal(horizonHead("month", "2027-01-15", "2026-12-14"), "Month to Fri Jan 15, 2027");
  assert.equal(horizonHead("quarter", "2027-03-19", "2026-12-14"), "3 months to Fri Mar 19, 2027");
  assert.equal(envelopeTag({ seg: "quarter", endIso: "2027-03-19", anchor: 7066, lo: 6700, hi: 7400, sizeFrom: "priced by options" }, "2026-12-14").full, "3 months to Fri Mar 19, 2027: 6,700 to 7,400");
});

test("the Game plan from Friday's close to midnight, and around a holiday Friday: next week's title, none of the ended week's levels", () => {
  const cases: Array<[string, number, string, string | null]> = [
    ["Friday 4:30 PM ET", etWallToEpochMs("2026-12-18", 16 * 60 + 30), "2026-12-21", "2026-12-18"],
    ["Friday 10:00 PM ET", etWallToEpochMs("2026-12-18", 22 * 60), "2026-12-21", "2026-12-18"],
    ["Saturday 1:00 AM ET", etWallToEpochMs("2026-12-19", 60), "2026-12-21", null],
    ["Thursday 5:30 PM ET before Good Friday", etWallToEpochMs("2026-04-02", 17 * 60 + 30), "2026-04-06", "2026-04-02"],
    ["Good Friday 11:00 AM ET", etWallToEpochMs("2026-04-03", 11 * 60), "2026-04-06", "2026-04-02"],
    ["Monday 10:30 AM ET", etWallToEpochMs("2026-12-14", 10 * 60 + 30), "2026-12-14", null],
    ["Friday 3:00 PM ET", etWallToEpochMs("2026-12-18", 15 * 60), "2026-12-14", null],
  ];
  for (const [name, now, monday, stale] of cases) {
    const gi = fixtureInputs("weekly", now);
    // The Week view's own last date as the server labels it at that instant.
    const target = buildHorizonDates("weekly", now).targetIso;
    const p = buildGamePlan({ ...gi, model: { ...gi.model!, targetIso: target } });
    assert.equal(p.window.key, `weekly:${monday}`, `${name}: the titled week`);
    assert.equal(staleWeekOf(p.window, target), stale, name);
    assert.equal(p.staleWeek ?? null, stale, name);
    const f = gamePlanFace(p), l = ladderPart(p);
    if (!stale) {
      assert.ok(p.hold && p.ceiling && p.floor && p.ladders.up.length > 0, name);
      assert.equal(f.notRead, null, name);
      continue;
    }
    const why = staleWeekWhy(stale);
    assert.equal(why, `the Week view still prices the week that ended ${stale === "2026-12-18" ? "Dec 18, 2026" : "Apr 2, 2026"}`);
    assert.equal(f.notRead, `Not read: ${why}`, name);
    assert.deepEqual(f.tiles, []);
    assert.equal(f.move, null); assert.equal(f.odds, null); assert.equal(f.expiry, null);
    assert.deepEqual(l, { up: null, down: null, timing: null });
    assert.equal(p.hold, null); assert.equal(p.ceiling, null); assert.equal(p.floor, null); assert.equal(p.pricedMove, null); assert.equal(p.bands, null);
    assert.deepEqual(p.ladders, { up: [], down: [] });
    assert.equal(p.dealer.sign, null);
    assert.equal(p.expiry.callWall, null);
    // Nothing of the ended week: no level, band or percentage in any string the card shows or copies.
    const all = gamePlanStrings(p).join(" | ");
    assert.ok(!/7,195|6,883|7,023|%/.test([f.notRead, ...gamePlanDetails(p)].join(" ")), `${name}: ${all.slice(0, 300)}`);
    assert.equal(gamePlanAi(p).figures.length, 0);
    assert.match(gamePlanDetails(p).join(" "), new RegExp(`Not read: ${why}\\. The plan is titled for the week ahead`));
    assert.equal(bannedWordIn(gamePlanStrings(p)), null);
  }
  // Only the Week view: the other views' windows end on their own dates.
  const gi = fixtureInputs("monthly", etWallToEpochMs("2026-12-18", 16 * 60 + 30));
  assert.equal(buildGamePlan(gi).staleWeek ?? null, null);
  // One rule for both: the week board's gatherer calls the same function.
  const wb = readFileSync(new URL("../../server/weekBoard.ts", import.meta.url), "utf8");
  assert.ok(wb.includes("staleWeekOf(plan.window, target)"));
});

test("a hold line outside the ceiling and floor is labelled as read, not moved (review of #382: 7,318 under the floor 7,321)", async () => {
  const { holdPlace, gamePlanFace, gamePlanDetails } = await import("../../shared/gamePlan");
  const base = { hold: { price: 7318, kind: "turning point" as const, from: "the model", record: null, recordWhy: "no record" }, ceiling: { price: 7400, next: null }, floor: { price: 7321, next: null } };
  assert.equal(holdPlace(base), "below floor");
  assert.equal(holdPlace({ ...base, hold: { ...base.hold, price: 7410 } }), "above ceiling");
  assert.equal(holdPlace({ ...base, hold: { ...base.hold, price: 7350 } }), null);
  assert.equal(holdPlace({ ...base, floor: null }), null);
  const { gamePlanFixture } = await import("../../shared/gamePlanFixture");
  const p = gamePlanFixture("daily", "ok");
  const q = { ...p, hold: { ...p.hold!, price: p.floor!.price - 3 } };
  assert.match(gamePlanFace(q).tiles[0].note ?? "", /below floor/);
  assert.match(gamePlanDetails(q).join(" "), /sits below the floor .*two different reads of the same chain\. Shown as read, not moved\./);
  assert.equal(q.hold.price < q.floor!.price, true, "the level itself is not moved");
});

test("each horizon card on a Workspace board has its own description (review of #382)", async () => {
  // The registry itself, not its text: a description that takes level names from the one table is read as it is drawn.
  const { PANELS } = await import("../../shared/workspacePanels");
  const descs = PANELS.filter((x) => /^models-(?:today|month|quarter)-[a-z]+$/.test(x.key)).map((x) => ({ id: x.key, d: x.blurb }));
  assert.equal(descs.length, 21);
  assert.equal(new Set(descs.map((x) => x.d)).size, 21, "no two horizon cards share a description");
  for (const x of descs) assert.ok(x.d.length <= 62, `${x.id}: ${x.d}`);
  assert.ok(descs.find((x) => x.id === "models-today-strip")!.d.includes("VIX1D") && !descs.find((x) => x.id === "models-quarter-strip")!.d.includes("VIX1D"));
  assert.match(descs.find((x) => x.id === "models-month-periods")!.d, /each week/);
});

test("Month rolls to the next monthly expiry when this month's is under a week away, and says so (review of #382)", async () => {
  const { monthlyTarget } = await import("../../shared/monthlyRoll");
  const { horizonTargetIso } = await import("../../server/impliedScenario");
  const { buildHorizonDates } = await import("../../server/horizonDates");
  const { rollLine } = await import("../../shared/horizonBoard");
  assert.deepEqual(monthlyTarget("2026-12-11"), { iso: "2026-12-18", rolledFrom: null }, "seven days away: kept");
  assert.deepEqual(monthlyTarget("2026-12-14"), { iso: "2027-01-15", rolledFrom: "2026-12-18" }, "four days away: rolled");
  assert.deepEqual(monthlyTarget("2026-12-18"), { iso: "2027-01-15", rolledFrom: "2026-12-18" }, "expiry day: rolled");
  assert.deepEqual(monthlyTarget("2026-12-21"), { iso: "2027-01-15", rolledFrom: null }, "after it: the next month's");
  // One rule for the chain pricing and the chart's dates.
  const mon = Date.parse("2026-12-14T15:00:00Z");
  assert.equal(horizonTargetIso("monthly", new Date(mon)), "2027-01-15");
  assert.equal(buildHorizonDates("monthly", mon).targetIso, "2027-01-15");
  const { etWallToEpochMs } = await import("../../shared/exchangeCalendar");
  const { monthlyTargetAt } = await import("../../shared/monthlyRoll");
  assert.equal(rollLine(mon, "2027-01-15"), "Rolled to the Jan 15, 2027 expiry: this month's, Dec 18, 2026, is less than a week away");
  assert.equal(rollLine(etWallToEpochMs("2026-12-07", 600), "2026-12-18"), null);
  // Counted from the session the view projects: Friday Dec 11 before the close still holds the Dec 18 expiry (seven days
  // out); after the close the view projects Monday, in the expiry week, and rolls; a Saturday too.
  assert.equal(monthlyTargetAt(etWallToEpochMs("2026-12-11", 15 * 60)).iso, "2026-12-18");
  assert.deepEqual(monthlyTargetAt(etWallToEpochMs("2026-12-11", 16 * 60 + 1)), { iso: "2027-01-15", rolledFrom: "2026-12-18" });
  assert.equal(monthlyTargetAt(etWallToEpochMs("2026-12-12", 10 * 60)).iso, "2027-01-15");
  assert.equal(horizonTargetIso("monthly", new Date(etWallToEpochMs("2026-12-11", 16 * 60 + 1))), "2027-01-15");
  assert.equal(buildHorizonDates("monthly", etWallToEpochMs("2026-12-11", 16 * 60 + 1)).targetIso, "2027-01-15");
});

test("the Game plan's level tiles carry the share card's colours, sit beside the 0DTE levels on the longer views, and name their set and read time (owner review R-M11, R-S2, R-M8)", async () => {
  const { buildGamePlan, gamePlanFace, gamePlanDetails, levelSetWord } = await import("../../shared/gamePlan");
  const { fixtureInputs } = await import("../../shared/gamePlanFixture");
  const { etWallToEpochMs } = await import("../../shared/exchangeCalendar");
  const now = etWallToEpochMs("2026-12-14", 10 * 60 + 30);
  const wi = fixtureInputs("weekly", now);
  wi.model = { ...wi.model!, today: { ceiling: 7350, floor: 7321, hold: 7318, asOfMs: now - 60_000, from: "the Signals map of today's expiry" } };
  const w = buildGamePlan(wi);
  const f = gamePlanFace(w);
  assert.deepEqual(f.tiles.map((t) => t.tone), ["hold", "call", "put"]);
  assert.equal(f.tiles[1].note, "0DTE 7,350");
  assert.equal(f.tiles[2].note, "0DTE 7,321");
  assert.ok(f.expiryParts && f.expiryParts.map((x) => x.t).join("") === f.expiry, "the coloured parts read the same words");
  assert.ok(gamePlanDetails(w).some((l) => /^The 0DTE view's own levels beside these .*ceiling 7,350, floor 7,321, turning point 7,318/.test(l)));
  assert.ok(gamePlanDetails(w).some((l) => /^Levels from .*Another tab's level of the same name may be another read time/.test(l)));
  // The 0DTE view has no tie to itself.
  const di = fixtureInputs("daily", now);
  di.model = { ...di.model!, today: { ceiling: 1, floor: 1, hold: 1, asOfMs: now } };
  assert.ok(gamePlanFace(buildGamePlan(di)).tiles.every((t) => !/0DTE/.test(t.note ?? "")));
  assert.equal(levelSetWord("the 0DTE opening re-read (locked at 10:00 AM ET)"), "re-read");
  assert.equal(levelSetWord("the Signals map of today's expiry"), null, "the set chip beside the tiles says it");
  // The server reads the 0DTE levels for the longer views (server/gamePlan.ts todayLevels).
  const src = (await import("node:fs")).readFileSync(new URL("../../server/gamePlan.ts", import.meta.url), "utf8");
  assert.match(src, /today: view === "daily" \? null : await todayLevels\(mr\.data\?\.horizons\?\.daily \?\? null, opening\)/);
});
