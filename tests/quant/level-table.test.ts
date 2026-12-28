// The table test (owner review, December 20, 2026, R-X1): one sample chain, one instant, every tab. Each place in
// shared/levelFaces.ts that prints a named option level is read here through the functions its tab runs, and the
// levels are laid side by side as name, set and number. Where the name and the set are the same, so is the number;
// where two numbers under one name differ, the set on the card's chip differs too.
//
// The chain is the sample edition's (server/demoMarket.ts): $SPX, SPY and NVDA at 11:00 AM ET on Tuesday, October 13,
// 2026. It is made-up data: this proves that the tabs agree, not that any level is right. Set LEVEL_TABLE=1 to print it.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { demoChain, demoPriceHistory } from "../../server/demoMarket";
import { addDays, etDate, etWallToEpochMs } from "../../server/exchangeCalendar";
import { killboxRead } from "../../server/killboxRead";
import { pivotLevelsFromChain } from "../../server/pivotLevels";
import { buildOdteForward } from "../../server/odteForward";
import { levelSourceOf, ownWallPick, sharedLevels, sharedTurningPointFor, wallBucket, type SharedLevels } from "../../server/sharedLevels";
import { buildHeatseeker } from "../../server/heatseeker";
import { buildThermalHeatmap } from "../../server/thermalHeatmap";
import { gexByStrikeFromChain } from "../../server/gammaProfile";
import { buildGammaStructure } from "../../server/sources";
import { expiryFromChain, horizonFromChain, pickableExpiries } from "../../server/levelHorizonMath";
import { buildChainAudit } from "../../server/chainAudit";
import { bucketByStrike, buildExposureProfile } from "../../server/exposureProfile";
import { exposureRowsFromSchwabChain } from "../../server/schwabChainRows";
import { buildDailyPlaybook, setSnapshotProvider } from "../../server/dailyPlaybook";
import { buildLevels as briefingLevels } from "../../server/edgeBriefing";
import { PRICING_RATE, SP500_YIELD } from "../../shared/pricingInputs";
import { WALL_BAND_PCT } from "../../shared/modelLevelRules";
import { buildAlphaMarket } from "../../shared/alphaMarket";
import { MODEL_DTE_MAX } from "../../shared/levelScope";
import { levelsFromWords } from "../../server/gamePlan";
import { composeOdteMap } from "../../shared/odteMap";
import { composeLevelBook, bookShown, levelConflicts, levelSetChip, type ShownLevel } from "../../shared/levelBook";
import { buildGamePlan, EXPIRY_NAMES, planSetGroups, planWallNames } from "../../shared/gamePlan";
import { planReadLevels } from "../../shared/weekBoard";
import { deskBoxSets, modelLevelName, modelLevelSet, modelLevelTag, modelSetGroups, modelWallCalc, type LevelSourceLike } from "../../shared/modelLevelWords";
import { openingFace } from "../../shared/openingRead";
import { intoClose } from "../../shared/intoClose";
import { maxPainStrike } from "../../shared/outlook";
import { pivotName } from "../../shared/pivotNames";
import { CHART_LEVEL_WORDS } from "../../shared/chartBannerWords";
import { EXPOSURE_MAP_DTE, keyLevel, MAP_LEVEL_WORDS } from "../../shared/tickerHeatmap";
import { LEVEL_FACES, faceName } from "../../shared/levelFaces";
import { LEVEL_SETS, levelCalcName, levelCalcShort, type LevelCalcId, type LevelSetId } from "../../shared/levelPlainName";
import { planBoard } from "../../shared/planBoard";
import { bookLines, sessionBanner } from "../../shared/bookLines";

const DAY = "2026-10-13";
const T = etWallToEpochMs(DAY, 11 * 60);

/** The S&P 500 chain's open interest as a case bends it; the sample's own when null. */
type Bend = (side: "call" | "put", strike: number, spot: number, oi: number) => number;
let bend: Bend | null = null;
const CASES: Record<string, Bend | null> = {
  "the sample chain": null,
  // The review's case: nothing calming above the price, so the map names no ceiling and the model's own call wall stands in.
  "heavy calls below the price": (side, k, spot, oi) => (side === "call" ? (k < spot ? oi * 60 : 0) : k > spot ? oi * 4 : 0),
  "no floor": (side, k, spot, oi) => (side === "call" && k <= spot ? 0 : oi),
  "short gamma": (side, _k, _spot, oi) => (side === "put" ? oi * 8 : Math.round(oi / 4)),
};

/** One chain per ticker: every tab's window is a cut of the same sample chain at the same instant. */
const chainOf = (symbol: string, dte: number): any => {
  const ch = demoChain({ symbol, contractType: "ALL", strikeCount: 120, includeUnderlyingQuote: "true", fromDate: DAY, toDate: addDays(DAY, Math.max(dte, 1)) }, T);
  assert.ok(ch, `${symbol}: the sample market has a chain`);
  if (bend && symbol === "$SPX") for (const [side, map] of [["call", ch.callExpDateMap], ["put", ch.putExpDateMap]] as const)
    for (const strikes of Object.values(map) as any[]) for (const [k, cs] of Object.entries(strikes) as Array<[string, any[]]>)
      strikes[k] = cs.map((c) => ({ ...c, openInterest: bend!(side, Number(k), ch.underlying?.last ?? ch.underlyingPrice, Number(c.openInterest) || 0), totalVolume: 0 }));
  return { ...ch, underlying: { ...(ch.underlying ?? {}), symbol }, source: "demo", asOfMs: T, ageMs: 0, servedFromCache: false, stale: false };
};
const spotOf = (ch: any): number => ch.underlying?.last ?? ch.underlyingPrice;
const deps: any = {
  getOptionChain: async (s: string, dte: number) => chainOf(s, dte),
  getPriceHistory: async (symbol: string, periodType: string, period: number, frequencyType: string, frequency: number) => demoPriceHistory({ symbol, periodType, period, frequencyType, frequency, endDate: T }, T),
};

const KIND_CALC: Record<string, LevelCalcId> = { zeroGamma: "net-zero", dominantMag: "model-strongest-pin" };

interface Cell extends ShownLevel { card: string; from: string }
type Values = Partial<Record<LevelCalcId, number | null | undefined>>;

/** Places whose number is not read here, each with the reason. A place in neither list fails. */
const NOT_READ: Record<string, string> = {
  "Trade Desk · Weekly levels": "The Models week view's own levels under the Models names; no other card but Models prints them, from the same reply.",
  "Models · 13-week trajectory": "SPY's 45-day read converted to index points by its route; the read itself is compared under the Chart banner.",
  "Models · Pivot projection, stacked tier": "How many readings share a price, not a level of its own.",
  "Chart · Pivots and stacked levels, tier": "How many readings share a price, not a level of its own.",
  "Trade Desk · Gamma fields when the week view was not read": "The stand-in for a week view that was not read; the numbers are SPY's 45-day read, compared under Gamma map.",
  "Workspace · 0DTE plan board, off-exchange": "The sample edition has no off-exchange trades; the board lists the book's own numbers (tests/quant/heat-workspace.test.ts).",
  "Workspace · 0DTE Greek map, saved levels": "Kept prices, not read from a chain.",
  "Alerts · Level alerts": "Names only; no number is printed.",
};

async function readEveryTab(): Promise<{ cells: Cell[]; book: ReturnType<typeof composeLevelBook> }> {
  const cells: Cell[] = [];
  /** One card's levels. `symbol` is whose prices; a one-expiry set adds its expiry, a converted read says from what. */
  const add = (tab: string, card: string, symbol: string, v: Values, names: Partial<Record<LevelCalcId, string>> = {}, o: { set?: LevelSetId; from?: string } = {}) => {
    for (const [calc, value] of Object.entries(v) as Array<[LevelCalcId, number | null | undefined]>) {
      const row = LEVEL_FACES.find((f) => f.tab === tab && f.card === card && f.calc === calc);
      assert.ok(row, `${tab} · ${card} · ${calc}: not in shared/levelFaces.ts`);
      if (o.set) assert.equal(o.set, row!.set, `${tab} · ${card}: the set its own code picks is the one listed`);
      const name = names[calc] ?? faceName(row!);
      cells.push({ where: `${tab} · ${card}`, card: `${tab} · ${card}`, symbol, set: row!.set, calc, name, value: value ?? null, from: o.from ?? "" });
    }
  };

  // ── The S&P 500's nearest-expiry map: Signals, Models 0DTE, Trade Desk's map, the Wiener map ──
  const forwardFor = async (pick: "nearest" | "week") => { const f = await buildOdteForward("$SPX", T, deps, pick); assert.equal(f.status, 200); return f; };
  const near = await forwardFor("nearest"), wk = await forwardFor("week");
  const fwd = near.body, map = composeOdteMap(fwd, { edition: "demo" as any }), lm = map.landmarks;
  const shared = (view: "today" | "week") => sharedLevels("$SPX", view, T, { forward: async (_s, _n, p) => (p === "week" ? wk : near) }) as Promise<SharedLevels>;
  const today = await shared("today"), week = await shared("week");
  assert.ok(today && week);
  const session: Values = { "net-calming-above": lm.wallAbove, "net-zero": lm.flip, "net-calming-below": lm.magnetBelow };
  add("Signals", "Today", "$SPX", { ...session, "pin-near-price": lm.pin });
  const ic = intoClose({ nowMs: etWallToEpochMs(DAY, 15 * 60 + 40), price: map.spot, pin: lm.pin, move: map.range?.straddle ?? 40, current: true });
  assert.equal(ic.number, lm.pin == null ? "" : lm.pin.toLocaleString("en-US"), "Into the close prints the map's own pin level");
  add("Signals", "Into the close", "$SPX", { "pin-near-price": lm.pin }, lm.pin != null && /^No /.test(ic.headline) === false ? { "pin-near-price": ic.headline } : {});
  add("Trade Desk", "0DTE map", "$SPX", { ...session, "pin-near-price": lm.pin });
  for (const card of ["0DTE Wiener map, level odds", "Level odds"]) add("Heatseeker", card, "$SPX", { "strongest-calming": fwd.levels.callWall, "strongest-swing": fwd.levels.putWall, "net-zero": fwd.levels.gammaFlip, "pin-near-price": fwd.levels.pin });

  // ── Models: the 0DTE and Week views read the shared map; Month and 3 Months are the model's own count on S&P 500 options ──
  const spx = chainOf("$SPX", 45), S = spotOf(spx);
  const spy45 = chainOf("SPY", 45), P = spotOf(spy45), ratio = S / P;
  const viewLevels = (dte: number, scale: number, sh: SharedLevels | null, sym: "SPY" | "$SPX" = "SPY") => {
    const P = sym === "SPY" ? spotOf(spy45) : S;
    const { rows } = exposureRowsFromSchwabChain(chainOf(sym, dte), { maxDte: dte, spot: P, r: PRICING_RATE, q: SP500_YIELD });
    const buckets = bucketByStrike(rows, P, PRICING_RATE, SP500_YIELD).map((b) => ({ ...b, strike: b.strike * scale }));
    const spot = P * scale, band = buckets.filter((b) => Math.abs(b.strike - spot) / spot < WALL_BAND_PCT), own = ownWallPick(band, spot);
    const flip = buildExposureProfile("SPY", rows, P, { r: PRICING_RATE, q: SP500_YIELD }).zeroGammaSpot;
    const pinned = [...band].filter((b) => b.netGex > 0).sort((a, b) => b.netGex - a.netGex)[0];
    return { callWall: wallBucket(band, own.call, sh?.ceiling)?.strike ?? null, putWall: wallBucket(band, own.put, sh?.floor)?.strike ?? null, zeroGamma: sh?.turningPoint ?? (flip != null ? flip * scale : null),
      strongest: pinned?.strike ?? null, maxPain: maxPainStrike(rows.map((r) => ({ side: r.type === "C" ? "call" as const : "put" as const, strike: r.strike * scale, oi: r.oi }))) };
  };
  const daily = viewLevels(MODEL_DTE_MAX.daily, ratio, today), weekly = viewLevels(MODEL_DTE_MAX.weekly, ratio, week);
  const tags = (src: LevelSourceLike | null) => {
    const out: Partial<Record<LevelCalcId, string>> = {};
    for (const k of ["callWall", "putWall"]) out[modelWallCalc(k, src)!] = modelLevelTag(k, src);
    return { ...out, "net-zero": modelLevelTag("zeroGamma", src), "model-strongest-pin": modelLevelTag("dominantMag", src), "max-pain": modelLevelTag("mopexMaxPain", src) };
  };
  const view = (key: string, src: LevelSourceLike | null, v: typeof daily): Values => ({ [modelWallCalc("callWall", src)!]: v.callWall, [modelWallCalc("putWall", src)!]: v.putWall, "net-zero": v.zeroGamma });
  const dSrc = levelSourceOf(today), wSrc = levelSourceOf(week);
  if (!bend) assert.deepEqual([dSrc.own, wSrc.own], [[], []], "the sample map names all three levels on both expiries");
  /** One level of a view goes under the row of its own set: the map's card row, or the row of the model's own count. */
  const addView = (tab: string, mapCard: string, ownCard: string, key: string, src: LevelSourceLike | null, kinds: Array<[string, number | null]>) => {
    for (const [kind, value] of kinds) {
      if (value == null) continue;
      const set = modelLevelSet(key, kind, src), own = set === "viewOwn", calc = modelWallCalc(kind, src) ?? KIND_CALC[kind];
      add(tab, own ? ownCard : mapCard, own ? `$SPX, ${key} view` : "$SPX", { [calc]: value }, { [calc]: modelLevelTag(kind, src) }, { set });
    }
  };
  const kindsOf = (v: typeof daily): Array<[string, number | null]> => [["callWall", v.callWall], ["putWall", v.putWall], ["zeroGamma", v.zeroGamma], ["dominantMag", v.strongest]];
  const OWN = "0DTE and Week views when the map names none";
  addView("Models", "0DTE view, S&P 500", OWN, "daily", dSrc, kindsOf(daily));
  addView("Models", "Week view, S&P 500", OWN, "weekly", wSrc, kindsOf(weekly));
  addView("Trade Desk", "Gamma fields", "Gamma fields, the model's own count", "weekly", wSrc, kindsOf(weekly));
  const month = viewLevels(MODEL_DTE_MAX.monthly, 1, null, "$SPX"), quarter = viewLevels(MODEL_DTE_MAX.quarterly, 1, null, "$SPX");
  for (const v of [month, quarter]) for (const x of [v.callWall, v.putWall, v.strongest, v.maxPain]) assert.ok(x == null || x % 5 === 0, `${x} is a listed S&P 500 strike, not a converted one`);
  for (const [card, key, v] of [["Month view", "monthly", month], ["3 Months view", "quarterly", quarter]] as const)
    add("Models", card, "$SPX", { ...view(key, null, v), "model-strongest-pin": v.strongest, "max-pain": v.maxPain }, tags(null), { set: modelLevelSet(key, "callWall", null) });
  if (dSrc.shared.includes("ceiling")) add("Models", "Nearest level", "$SPX", { "net-calming-above": daily.callWall }, tags(dSrc) as any);
  if (dSrc.shared.includes("floor")) add("Models", "Nearest level", "$SPX", { "net-calming-below": daily.putWall }, tags(dSrc) as any);
  // The chips themselves: each set's own time, and never the map's on a level the model counted.
  const MAP_AT = T - 60_000, OWN_AT = T - 1_800_000;
  for (const [key, src] of [["daily", dSrc], ["weekly", wSrc]] as const) {
    const groups = modelSetGroups(key, ["callWall", "putWall", "zeroGamma"], src, { sharedAtMs: MAP_AT, ownAtMs: OWN_AT }, true);
    for (const g of groups) assert.equal(g.takenAtMs, g.set === "viewOwn" ? OWN_AT : MAP_AT, `${key}: ${g.names.join(", ")} carry their own read time`);
    for (const g of groups) for (const n of g.names) assert.equal(g.set !== "viewOwn", ["ceiling", "floor"].includes(n) || (n === "turning point" && src.shared.includes("turning point")), `${key}: "${n}" is under ${g.set}`);
    const box = deskBoxSets({ horizon: key, levels: ["callWall", "putWall", "zeroGamma", "dominantMag"].map((kind) => ({ kind, price: 1 })), levelSource: { ...src, readAtMs: MAP_AT }, chainAsOfMs: OWN_AT }, null);
    for (const g of box.positioning) assert.equal(g.takenAtMs, g.set === "viewOwn" ? OWN_AT : MAP_AT);
    assert.deepEqual([box.up, box.down], [modelLevelName("callWall", src), modelLevelName("putWall", src)]);
  }
  // The opening re-read before 9:35 AM ET and after the close: the map as read now, under the same four names.
  const levels: any = { spot: map.spot, expiry: map.expiry, ceiling: today.ceiling, floor: today.floor, turningPoint: today.turningPoint, magnet: today.pin, chainAsOfMs: T, chainStale: false, strikeStep: 5 };
  const of = openingFace({ state: "before", premarket: null, shown: null, lock: null, moved: null, missed: [], attempts: [], record: null, recordNote: null, nextSession: null, mapNow: { levels, readAtMs: T, reason: null } } as any);
  const printed = (calc: LevelCalcId) => { const r = of.levels.find((l) => l.name === levelCalcName(calc)); assert.ok(r, `the re-read names the ${calc}`); return r!.value === "none" ? null : Number(r!.value.replace(/,/g, "")); };
  add("Models", "Opening re-read", "$SPX", { "net-calming-above": printed("net-calming-above"), "net-calming-below": printed("net-calming-below"), "net-zero": printed("net-zero"), "pin-near-price": printed("pin-near-price") });

  // ── The one-expiry map: Heatseeker, the Workspace bands, the Game plan's expiry line, the boards, Outlook ──
  const heat = buildHeatseeker(spx, "$SPX", S, null, T), one = (iso: string | null | undefined) => `$SPX ${iso}`;
  const legs = (sym: any, iso: string) => (["call", "put"] as const).flatMap((side) => Object.entries((side === "call" ? sym.callExpDateMap : sym.putExpDateMap) as Record<string, any>).filter(([k]) => k.startsWith(iso)).flatMap(([, m]) => Object.entries(m).flatMap(([k, cs]: any) => cs.map((c: any) => ({ side, strike: Number(k), oi: Number(c.openInterest) || 0 })))));
  const pain = maxPainStrike(legs(spx, heat.expiry));
  assert.equal(heat.expiry, map.expiry);
  // The route's rule: on an expiry the shared map covers, the header shows the shared turning point.
  const heatFlip = (await sharedTurningPointFor(heat.expiry, async (v) => (v === "today" ? today : week)))?.value ?? heat.totals.zeroGamma;
  for (const card of ["Map header", "Greek heatmap, strike rows"]) add("Heatseeker", card, one(heat.expiry), { "map-calming-above": heat.totals.callWall, "map-swing-below": heat.totals.putWall, "net-zero": heatFlip });
  const plan = buildGamePlan({
    view: "daily", nowMs: T, modelReason: null, priorClose: null, fractal: { levels: [], notes: [], reason: null }, record: { state: "none", reason: null, turningPoint: null }, timing: null,
    model: { spot: S, asOfMs: T, targetIso: DAY, session: "live", stale: false, chainStale: false, chainLastSession: false, chainAsOfMs: T, vix: 18, pricedMove: null, cdf: null, oddsSource: null, levelsFrom: levelsFromWords(dSrc, null), levelsAtMs: T,
      levels: kindsOf(daily).filter(([, p]) => p != null).map(([kind, price]) => ({ kind, price: price! })) },
    heat: { state: "ok", reason: null, expiry: heat.expiry, callWall: heat.totals.callWall, putWall: heat.totals.putWall, sign: 1, readAtMs: T, stale: false, lastSession: false },
    maxPain: { state: "ok", reason: null, expiry: heat.expiry, value: pain, readAtMs: T },
  });
  const W = planWallNames(plan), read = planReadLevels(plan), at = (name: string) => read.find((r) => r.name === name)?.price;
  for (const [calc, name, a, b] of [["net-calming-above", W.up, plan.ceiling?.price, at(W.up)], ["net-calming-below", W.down, plan.floor?.price, at(W.down)]] as const) {
    if (name !== levelCalcName(calc)) continue;
    add("Models", "Game plan tiles and ladder", "$SPX", { [calc]: a }, { [calc]: name });
    add("Models", "Board, levels and odds", "$SPX", { [calc]: b }, { [calc]: name });
  }
  for (const g of planSetGroups(plan)) for (const n of g.names) if (["call wall", "put wall"].includes(n)) assert.equal(g.set, "viewOwn", `the plan's ${n} is the model's own count`);
  const ex = { "map-calming-above": plan.expiry.callWall, "map-swing-below": plan.expiry.putWall }, exNames = { "map-calming-above": EXPIRY_NAMES.above, "map-swing-below": EXPIRY_NAMES.below, "max-pain-expiry": EXPIRY_NAMES.pain };
  add("Models", "Game plan expiry line", one(plan.expiry.iso), { ...ex, "max-pain-expiry": plan.expiry.maxPain }, exNames);
  add("Models", "Board, expiries", one(plan.expiry.iso), { ...ex, "max-pain-expiry": plan.expiry.maxPain }, exNames);
  add("Outlook", "Expiries", one(heat.expiry), { "max-pain-expiry": pain });
  const heatRead: any = { ...heat, chainAsOfMs: T, sharedTurningPoint: { value: heatFlip! } };

  // ── The 12-expiry map: the GEX heatmap, the Chart gamma map and read, Regime. One request (45 days), one build ──
  for (const sym of ["$SPX", "NVDA"]) {
    const ch = chainOf(sym, EXPOSURE_MAP_DTE), h = buildThermalHeatmap(ch, sym, spotOf(ch), "gex", { nowMs: T });
    const v: Values = { "map-calming-above": h.levels.callWall, "map-swing-below": h.levels.putWall, "net-zero": h.levels.gammaFlip };
    const words = { "map-calming-above": MAP_LEVEL_WORDS.up, "map-swing-below": MAP_LEVEL_WORDS.down, "net-zero": MAP_LEVEL_WORDS.turn };
    for (const [tab, card] of [["Chart", "Gamma map"], ["Chart", "The read for one ticker"], ["Chart", "Priced range"], ["Workspace", "GEX heatmap"], ["Regime", "Exposure map"]] as const) add(tab, card, sym, v, words);
    const k = keyLevel({ spot: spotOf(ch), levels: h.levels });
    assert.ok(!k ? Object.values(h.levels).every((x) => x == null || typeof x !== "number" || x === 0) || h.levels.callWall == null :Object.entries(words).some(([c, w]) => w === k.name && v[c as LevelCalcId] === k.price), `${sym}: the gamma map's nearest level is one of its three, by the same name`);
    const audit = buildChainAudit(ch, spotOf(ch), T).gexDecay;
    for (const col of ["zerodte", "short", "weekly", "monthly", "combined"] as const) add("Models", "Chain audit, by days to expiry", `${sym}, ${col} column`, { "call-side-above": audit[col].callWall, "put-side-below": audit[col].putWall, "net-zero": audit[col].zeroGamma });
  }

  // ── The 45-day read: each ticker's own chain ──
  const g = buildGammaStructure(spy45, T);
  const spyDay: Values = { "call-side-above": g.callWall, "put-side-below": g.putWall, "net-zero": g.zeroGamma };
  const nv = chainOf("NVDA", 45), n = gexByStrikeFromChain(nv, T), nvDay: Values = { "call-side-above": n.callWall, "put-side-below": n.putWall, "net-zero": n.zeroGamma };
  const chartNames = { "call-side-above": CHART_LEVEL_WORDS.callWall.label, "put-side-below": CHART_LEVEL_WORDS.putWall.label, "net-zero": CHART_LEVEL_WORDS.zeroGamma.label };
  const pivots = { "call-side-above": pivotName("callWall"), "put-side-below": pivotName("putWall"), "net-zero": pivotName("gammaFlip") };
  for (const [sym, v] of [["SPY", spyDay], ["NVDA", nvDay]] as const) {
    add("Chart", "Level banner", sym, sym === "SPY" ? { ...v, "max-pain-expiry": g.maxPain } : v, chartNames);
    add("Chart", "Lines on the chart", sym, v, chartNames);
    add("Workspace", "Price chart lines", sym, v, chartNames);
    add("Chart", "Pivots and stacked levels", sym, v, pivots);
    add("Signals", "Look up a ticker", sym, v);
    const h = horizonFromChain(sym === "SPY" ? spy45 : nv, "month", T);
    add("Chart", "Option levels by horizon", `${sym}, month picked`, { "call-side-above": h.ceiling, "put-side-below": h.floor, "net-zero": h.turningPoint });
    // One expiry the reader picked: the nearest one, counted alone (R-C23).
    const chain = sym === "SPY" ? spy45 : nv, one = expiryFromChain(chain, pickableExpiries(chain, T)[0], T);
    add("Chart", "Option levels for a picked expiry", `${sym}, nearest expiry picked`, { "call-side-above": one.ceiling, "put-side-below": one.floor, "net-zero": one.turningPoint });
  }
  // Outlook's option levels: the same control on the index, a week picked and one expiry picked (R-O7).
  const wkSet = horizonFromChain(spx, "week", T), oneSpx = expiryFromChain(spx, pickableExpiries(spx, T)[0], T);
  add("Outlook", "Option levels by horizon", "$SPX, week picked", { "call-side-above": wkSet.ceiling, "put-side-below": wkSet.floor, "net-zero": wkSet.turningPoint });
  add("Outlook", "Option levels for a picked expiry", "$SPX, nearest expiry picked", { "call-side-above": oneSpx.ceiling, "put-side-below": oneSpx.floor, "net-zero": oneSpx.turningPoint });
  add("Signals", "Dealer gamma structure", "SPY", { ...spyDay, "max-pain-expiry": g.maxPain });
  add("Trade Desk", "Gamma map", "SPY", spyDay);
  add("Models", "Pivot projection", "SPY", spyDay, pivots);
  const pv = pivotLevelsFromChain({ ...spx, source: "schwab" } as any, T);
  add("Models", "Pivot projection", "$SPX", { "call-side-above": pv.callWall, "put-side-below": pv.putWall, "net-zero": pv.gammaFlip }, pivots);
  // The Killbox: the only card on the 30-day set, on open interest alone.
  const kb = killboxRead(chainOf("$SPX", 30), "$SPX", T);
  add("Heatseeker", "Killbox", "$SPX", { "map-calming-above": kb.levels.callWall, "map-swing-below": kb.levels.putWall, "net-zero": kb.levels.gammaFlip });

  // Edge Lab's Today and Week sets, as the shared builder prints them from the two maps (master list E2).
  const wkMap = composeOdteMap(wk.body, { edition: "demo" as any }), noRead = { ok: false as const, why: "not in this test" };
  const alpha = buildAlphaMarket({ state: noRead, today: { ok: true, body: map as any }, week: { ok: true, body: wkMap as any }, record: noRead }).sets;
  const num = (v: string) => (v === "none" ? null : Number(v.replace(/,/g, "")));
  const alphaValues = (s: (typeof alpha)[number]): Values => Object.fromEntries(s.levels.map((l) => [(["net-calming-above", "net-zero", "net-calming-below", "pin-near-price"] as const).find((c) => levelCalcName(c) === l.name)!, num(l.value)]));
  assert.deepEqual(alpha.map((s) => s.state), ["ok", "ok"]);
  add("Edge Lab", "S&P 500 levels, today", "$SPX", alphaValues(alpha[0]));
  add("Edge Lab", "S&P 500 levels, this week", "$SPX", alphaValues(alpha[1]));

  // ── Trade Desk's playbook and Edge Lab ──
  setSnapshotProvider(async () => ({ capturedAt: T / 1000, gammaAsOf: T / 1000, spy: { price: P }, spxSpot: S, spxOverSpy: ratio, gamma: { spot: P, totalGex: g.totalGex, callWall: g.callWall, putWall: g.putWall, zeroGamma: g.zeroGamma, maxPain: g.maxPain }, vol: { vix: { value: 18 } } }) as any);
  for (const sym of ["SPY", "SPX"] as const) {
    const pb = await buildDailyPlaybook(sym), mag = (k: string) => pb.magnets.find((m) => m.kind === k)?.level;
    // The playbook's chart is drawn on no tab; its reply still feeds the briefing below, from the same read.
    if (sym === "SPY") assert.deepEqual([mag("callWall"), mag("putWall"), mag("gammaFlip")], [g.callWall, g.putWall, g.zeroGamma]);
    const ownFlip = gexByStrikeFromChain(sym === "SPY" ? spy45 : spx, T).zeroGamma, b = briefingLevels(sym, null, pb, { symbol: sym, zeroGamma: ownFlip }, T);
    if (sym === "SPY") add("Edge Lab", "Key levels", "SPY", { "call-side-above": b.callWall, "put-side-below": b.putWall, "net-zero": b.zeroGamma });
    else {
      add("Edge Lab", "Key levels", "$SPX", { "call-side-above": b.callWall, "put-side-below": b.putWall }, {}, { from: "SPY" });
      add("Edge Lab", "Key levels", "$SPX", { "net-zero": b.zeroGamma });
    }
    add("Edge Lab", "Gamma curve", sym === "SPY" ? "SPY" : "$SPX", { "net-zero": ownFlip });
  }

  // The bands, from the same heat reply, under the book's own numbering.
  const book = composeLevelBook({
    symbol: "$SPX", nowMs: T, session: { data: today, reason: null }, week: { data: week, reason: null }, chart: { data: null, reason: null }, heat: { data: heatRead, reason: null }, offExchange: { data: null, reason: "none in the sample" },
    exposure: { data: (() => { const h = buildThermalHeatmap(spx, "$SPX", S, "gex", { nowMs: T }); return { spot: h.spot, levels: h.levels, chain: { asOfMs: T } }; })(), reason: null },
    viewMonth: { data: { spot: S, chainAsOfMs: T, levels: [["callWall", month.callWall], ["putWall", month.putWall], ["zeroGamma", month.zeroGamma], ["dominantMag", month.strongest], ["mopexMaxPain", month.maxPain]].map(([kind, price]) => ({ kind: kind as string, price: price as number })) }, reason: null },
    viewQuarter: { data: { spot: S, chainAsOfMs: T, levels: [["callWall", quarter.callWall], ["putWall", quarter.putWall], ["zeroGamma", quarter.zeroGamma], ["dominantMag", quarter.strongest], ["mopexMaxPain", quarter.maxPain]].map(([kind, price]) => ({ kind: kind as string, price: price as number })) }, reason: null },
    vix: { data: null, reason: "not in this test" },
  });
  // The plan board's rungs and the S&P 500 chart's lines, from the same book (within 3% of the price, as they draw).
  const PLAN: Partial<Record<LevelSetId, string>> = { session: "0DTE plan board", week: "0DTE plan board, the week", expiryMap: "0DTE plan board, one expiry and its bands" };
  const board = planBoard(book), calcOf = (set: LevelSetId, value: number, name: string) => book.sets.find((s) => s.set === set)!.levels.find((l) => l.value === value && l.name === name)!.calc;
  for (const r of [...board.above, ...board.below]) for (const l of r.levels) add("Workspace", PLAN[l.set]!, l.set === "expiryMap" ? one(heat.expiry) : "$SPX", { [calcOf(l.set, r.value, l.name)]: r.value }, { [calcOf(l.set, r.value, l.name)]: l.name });
  for (const l of bookLines(book, "$SPX", { bands: true })) for (const x of l.levels) {
    const calc = calcOf(x.set, l.price, x.name);
    add("Workspace", x.set === "expiryMap" ? "Price chart, level bands" : "Price chart, S&P 500 lines", x.set === "expiryMap" ? one(heat.expiry) : "$SPX", { [calc]: l.price }, { [calc]: x.name });
  }
  // The Chart tab on the S&P 500: its strip and its lines, from the same book.
  for (const p of sessionBanner(book, "^GSPC", S).pills) add("Chart", "Level banner and lines, S&P 500", "$SPX", { [p.id]: p.value }, { [p.id]: p.name });
  for (const l of bookLines(book, "^GSPC", { bands: false })) for (const x of l.levels) add("Chart", "Level banner and lines, S&P 500", "$SPX", { [calcOf(x.set, l.price, x.name)]: l.price }, { [calcOf(x.set, l.price, x.name)]: x.name });
  for (const l of book.sets.find((s) => s.set === "expiryMap")!.levels.filter((x) => x.calc.startsWith("band-")))
    cells.push({ where: "Workspace · Level bands", card: "Workspace · Level bands", symbol: one(heat.expiry), set: "expiryMap", calc: l.calc, name: l.name, value: l.value, from: "" });
  return { cells, book };
}

const plain = (s: string) => s.trim().toLowerCase().replace(/ \d+$/, "");
const chipOf = (c: Cell) => levelSetChip(c.set, T, "ok", c.from || null);

for (const [caseName, how] of Object.entries(CASES)) test(`${caseName}, every tab: where the name and the set are equal the number is equal, and every other difference is named on the chip`, async () => {
  bend = how;
  mock.timers.enable({ apis: ["Date"], now: T });
  let out: Awaited<ReturnType<typeof readEveryTab>>;
  try { out = await readEveryTab(); } finally { bend = null; mock.timers.reset(); setSnapshotProvider(async () => { throw new Error("no snapshot"); }); }
  const { cells, book } = out;

  // Every place in the list of faces is read, or says why not.
  const seen = new Set(cells.map((c) => c.card)), listed = new Set(LEVEL_FACES.map((f) => `${f.tab} · ${f.card}`));
  // A bent chain leaves some places without a level, so only the sample's own chain has to fill them all.
  if (!how) assert.deepEqual([...listed].filter((k) => !seen.has(k) && !(k in NOT_READ)), [], "a place with levels is neither read here nor explained");
  for (const [k, why] of Object.entries(NOT_READ)) { assert.ok(listed.has(k), `${k} is a listed place`); assert.ok(!seen.has(k), `${k} is read here: take it off the list`); assert.ok(why.length > 20); }
  assert.ok(seen.size >= 30, `${seen.size} cards read`);

  // The bent chains do bend the map: each leaves a level unnamed, and the model's own count is on the page beside the map's.
  if (how) assert.ok(cells.some((c) => c.set === "viewOwn" && c.calc !== "model-strongest-pin"), `${caseName}: the model's own count stands in for a level the map does not name`);
  // Every name is the one table's name for its calculation, whatever case the card draws it in.
  for (const c of cells) assert.ok([levelCalcName(c.calc), levelCalcShort(c.calc)].some((n) => plain(n) === plain(c.name)), `${c.where}: ${c.name}`);

  // The same name, the same set, the same ticker (and expiry): one number.
  const key = (c: Cell) => `${plain(levelCalcName(c.calc))}|${chipOf(c)}|${c.symbol}`;
  const groups = new Map<string, Cell[]>();
  for (const c of cells.filter((x) => !x.calc.startsWith("band-"))) groups.set(key(c), [...(groups.get(key(c)) ?? []), c]);
  const same = (a: number | null, b: number | null) => a === b || (a != null && b != null && Math.abs(a - b) < 0.5);
  let pairs = 0;
  const wrong: string[] = [];
  for (const [k, g] of groups) for (const c of g.slice(1)) {
    if (c.where !== g[0].where) pairs++;
    if (!same(g[0].value, c.value)) wrong.push(`${k}: ${g[0].value} on ${g[0].where}, ${c.value} on ${c.where}`);
  }
  assert.deepEqual(wrong, []);
  assert.ok(pairs >= 60, `${pairs} pairs of cards compared`);
  if (!how) assert.ok(cells.filter((c) => c.value == null).length <= cells.length / 10, `most levels carry a number: ${cells.filter((c) => c.value == null).map((c) => `${c.where} ${c.name}`).join("; ")}`);
  // The book, asked by the Workspace and the audit, holds the same names and numbers (a one-expiry set is keyed by its expiry).
  const flat = cells.map((c) => ({ ...c, symbol: c.symbol.replace(/ 20\d\d-\d\d-\d\d$/, "") + (c.from ? ` from ${c.from}` : ""), name: levelCalcName(c.calc) + (/ \d+$/.exec(c.name)?.[0] ?? "") })).filter((c) => !c.symbol.includes("from"));
  const bk = bookShown(book).filter((b) => !(b.set === "expiryMap" && b.calc === "net-zero"));
  const rounded = (l: ShownLevel): ShownLevel => ({ ...l, value: l.value == null ? null : Math.round(l.value) });
  const own = new Set(bk.map((b) => `${b.set}|${b.calc}`));
  assert.deepEqual(levelConflicts([...bk.map(rounded), ...flat.filter((c) => c.symbol === "$SPX" && own.has(`${c.set}|${c.calc}`)).map(rounded)]), []);

  // The other direction: for one ticker, two numbers under one name always stand under two different chips.
  const root = (c: Cell) => c.symbol.replace(/[ ,].*$/, "");
  let apart = 0;
  for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) {
    const a = cells[i], b = cells[j];
    if (root(a) !== root(b) || a.name.toLowerCase() !== b.name.toLowerCase() || same(a.value, b.value)) continue;
    apart++;
    assert.notEqual(`${chipOf(a)}|${a.symbol}`, `${chipOf(b)}|${b.symbol}`, `${a.where} ${a.name} ${a.value} and ${b.where} ${b.value}`);
  }
  assert.ok(apart > 0, "the sample chain does hold sets that disagree, so the check has something to find");

  if (process.env.LEVEL_TABLE) {
    const f = (x: number | null) => (x == null ? "none" : x.toLocaleString("en-US", { maximumFractionDigits: 2 }));
    for (const [k, g] of groups) console.log(`@@ ${g[0].symbol} | ${levelCalcName(g[0].calc)} | ${g[0].from ? `${g[0].from} ` : ""}${LEVEL_SETS[g[0].set].label} | ${f(g[0].value)} | ${[...new Set(g.map((c) => c.where))].join("; ")}`);
    console.log(`@@ ${cells.length} levels, ${seen.size} cards, ${pairs} pairs, ${apart} named differences`);
  }
});
