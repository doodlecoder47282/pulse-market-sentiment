// shared/levelBook.ts
//
// The level book: every named level the desk serves, once (owner review, December 20, 2026, R-X1: "one level, one
// name, one number on every tab, or the basis named beside it").
//
// A level's number is decided by two things: the calculation (which strike the rule picks) and the set (which expiries
// are counted, and when they were read). The book keeps both beside every number:
//   - the plain name, from the one table (shared/levelPlainName.ts LEVEL_CALCS): one name per calculation;
//   - the basis in a few words;
//   - the set it belongs to (LEVEL_SETS) and the time that set was taken, Eastern with the full date.
// Pure: this file computes no level. It lays the replies the tabs already read (the option map, the 45-day read, the
// one-expiry map and its bands, the off-exchange sample, the VIX) into one shape, so a tab that shows a level can read
// it from one place and the tests can hold every face to the same book. server/levelBook.ts gathers the replies.
import { etTimeLabel } from "./etTime";
import { etDate, sessionCloseMs } from "./exchangeCalendar";
import { fullDate } from "./fullDate";
import { LEVEL_CALCS, LEVEL_SETS, type LevelCalcId, type LevelSetId } from "./levelPlainName";
import { vixLine } from "./vixLine";
import { vixShortLine } from "./signalsCompact";

export type LevelSetState = "ok" | "last_session" | "stale" | "not_read";

export interface BookLevel {
  /** Which rule produced the number (shared/levelPlainName.ts). */
  calc: LevelCalcId;
  /** The plain name, from LEVEL_CALCS; a number follows where a set holds several of one kind ("EXHAUST band 2"). */
  name: string;
  value: number;
  /** The rule in a few words. */
  basis: string;
  /** Percent from the set's own price to the level; null when the set carries no price. */
  awayPct: number | null;
}

export interface LevelBookSet {
  set: LevelSetId;
  /** "Session set". */
  label: string;
  /** The ticker whose prices these are. An index's off-exchange sample is its fund's, in the fund's prices. */
  symbol: string;
  /** Which expiries (or trades) are counted. */
  rule: string;
  /** The expiry read, for a one-expiry set. */
  expiry: string | null;
  /** The price the distances are measured from, in this set's own prices. */
  spot: number | null;
  /** When the data behind the set was read (epoch ms): the chain's own time, never the reply's. */
  takenAtMs: number | null;
  /** The 12-expiry map only: the instant its options were priced at, which names the one chain behind the numbers. */
  pricedAtMs?: number | null;
  state: LevelSetState;
  /** Why the set was not read, or what to know about it (a fund's prices, a last-session copy). */
  reason: string | null;
  /** False when the set is not built for this ticker at all (the 45-day read for an index, the nearest-expiry map for a
   *  stock): a list for that ticker leaves the group out, since "not read" would read as a fault. */
  applies: boolean;
  /** How often the set is worked out again. */
  recalc: string;
  /** The module that computes it, for the Details and Copy for AI. */
  source: string;
  levels: BookLevel[];
}

export interface BookVix {
  state: "ok" | "no_range" | "not_read";
  vix: number | null;
  low: number | null;
  high: number | null;
  /** One plain sentence (shared/vixLine.ts), or the reason it was not read. */
  sentence: string;
  takenAtMs: number | null;
}

export interface LevelBook {
  symbol: string;
  nowMs: number;
  sets: LevelBookSet[];
  vix: BookVix;
}

// ── The set chip ──────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The chip beside a group of levels: which set, and when it was taken, Eastern with the full date.
 * "Session set · 9:35 AM ET, Dec 21, 2026". A set that was not read says so and carries no time.
 * At most 8 words in every state (tested), so a card's face can afford it.
 */
export function levelSetChip(set: LevelSetId, takenAtMs: number | null | undefined, state: LevelSetState = "ok", from?: string | null): string {
  const label = `${from ? `${from} ` : ""}${LEVEL_SETS[set].label}`;
  const ms = typeof takenAtMs === "number" && Number.isFinite(takenAtMs) && takenAtMs > 0 ? (takenAtMs < 1e12 ? takenAtMs * 1000 : takenAtMs) : null;
  const t = ms != null ? etTimeLabel(ms) : "";
  if (state === "not_read" || ms == null || !t) return `${label} · not read`;
  return `${label} · ${t}, ${fullDate(etDate(ms))}`;
}

/**
 * A read's state as the clock makes it: a read marked current whose data is from an earlier Eastern day, or from a
 * session that has since closed, is the last session's and is not drawn in the "current" tone.
 */
export function setStateAt(state: LevelSetState, takenAtMs: number | null | undefined, nowMs: number): LevelSetState {
  if (state !== "ok" || takenAtMs == null || !Number.isFinite(takenAtMs)) return state;
  const at = takenAtMs < 1e12 ? takenAtMs * 1000 : takenAtMs, day = etDate(nowMs), close = sessionCloseMs(day);
  return etDate(at) !== day || close == null || nowMs >= close ? "last_session" : "ok";
}

/** A chip in a pure face: which set and when it was read. The face draws the set's name; the tap has the time. */
export interface SetRef { set: LevelSetId; takenAtMs: number | null }

/** What the chip opens (the definition sheet): the set, when it was read, what it counts and how often it is redone. */
export interface LevelSetSheet { title: string; when: string; counts: string; state: string | null; recalc: string }
export function levelSetSheet(set: LevelSetId, takenAtMs: number | null | undefined, state: LevelSetState = "ok", reason?: string | null, expiry?: string | null, from?: string | null, more: { replied?: boolean; note?: string | null } = {}): LevelSetSheet {
  const w = LEVEL_SETS[set];
  const chip = levelSetChip(set, takenAtMs, state);
  const when = chip.slice(w.label.length + 3);
  return {
    title: w.label,
    when: when === "not read" ? "Not read" : more.replied ? `Answered ${when}. The option data came with no time of its own, so this is the desk's reply time.` : `Read ${when}`,
    counts: `These levels count ${w.rule}${expiry ? ` (expiry ${fullDate(expiry)})` : ""}${from ? `, read from ${from} options` : ""}. A level with the same name under another set counts other expiries, so its number can differ.${more.note ? ` ${more.note}` : ""}`,
    state: state === "last_session" ? "This is the last session's read." : state === "stale" ? "This read is not current: the last refresh failed." : state === "not_read" || when === "not read" ? `Not read${reason ? `: ${reason}` : ""}.` : null,
    recalc: w.recalc,
  };
}

/** The chip's tap text: what the set counts, its state and how often it is worked out again. */
export function levelSetChipTitle(set: LevelSetId, state: LevelSetState = "ok", reason?: string | null, expiry?: string | null): string {
  const w = LEVEL_SETS[set];
  const st = state === "last_session" ? " This is the last session's read." : state === "stale" ? " This read is not current." : state === "not_read" ? ` Not read${reason ? `: ${reason}` : ""}.` : "";
  return `${w.label}: ${w.rule}${expiry ? ` (expiry ${fullDate(expiry)})` : ""}.${st} ${w.recalc}`;
}

/** The level bands card (owner review, December 20, 2026, R-W13: "when was the pin set, how often are bands recalculated"). */
export const BANDS_RECALC = `The bands are not saved levels. ${LEVEL_SETS.expiryMap.recalc} The time on the chip is when the option data behind this read was produced.`;
export const BANDS_PIN_NOTE = `No band is set as the pin and kept. A band is called PIN only while the price is within 0.05% of its centre; when the price moves off it, the same band is named EXHAUST again. It is not the ${LEVEL_CALCS["pin-near-price"].name.toLowerCase()} on the Signals card, which is one strike of the Session set.`;

// ── Composing the book from the replies the tabs read ─────────────────────────────────────────────────────────────

export interface Read<T> { data: T | null; reason: string | null }

/** server/sharedLevels.ts SharedLevels: the one source for the nearest-expiry and the week's levels. */
export interface SharedLevelsLike {
  expiry: string | null;
  ceiling: number | null;
  floor: number | null;
  turningPoint: number | null;
  pin?: number | null;
  spot?: number | null;
  readAtMs: number | null;
  stale?: boolean;
  lastSession?: boolean;
}

/** GET /api/gamma-levels as served (the Chart banner's read). */
export interface ChartLevelsLike {
  symbol: string;
  supported: boolean;
  spot: number | null;
  levels: { callWall: number | null; putWall: number | null; zeroGamma: number | null; maxPain?: number | null; maxPainScope?: "nearest" | "pooled" } | null;
  reason?: string | null;
  /** Epoch seconds (older replies: ms or an ISO string). */
  asOf?: number | string | null;
}

export interface BandLike { center: number; role: "pin" | "exhaust-high" | "exhaust-low" | "accelerant" | "flip" }

/** GET /api/heatseeker as served (the one-expiry map and its level bands). */
export interface HeatLike {
  dataState?: string;
  reason?: string | null;
  symbol?: string;
  expiry?: string | null;
  spot?: number | null;
  totals?: { callWall: number | null; putWall: number | null; zeroGamma: number | null } | null;
  pivotBands?: BandLike[];
  chainAsOfMs?: number | null;
  asOf?: number | string | null;
  chainStale?: boolean;
  chainLastSession?: boolean;
  /** Set when the expiry is the Session or Week set's: the map then shows that set's turning point, not a second one. */
  sharedTurningPoint?: { value: number } | null;
}

/** GET /api/offexchange/levels as served. */
export interface OffExchangeLike {
  state: "ok" | "unavailable";
  reason: string | null;
  symbol: string;
  levels: Array<{ price: number }>;
  sample: { lastMs: number | null; offExchangePrints: number };
}

/** GET /api/heatmap/thermal as served: the map the GEX heatmap, the Chart gamma map and Regime all draw. */
export interface ExposureLike {
  spot?: number | null;
  levels?: { callWall: number | null; putWall: number | null; gammaFlip: number | null } | null;
  dataState?: string;
  reason?: string | null;
  asOf?: number | null;
  pricedAtMs?: number | null;
  chain?: { asOfMs: number | null; stale?: boolean; lastSession?: boolean } | null;
}

/** One view of GET /api/models as served: the Month and 3 Months levels, the model's own count. */
export interface ViewLike {
  spot?: number | null;
  levels?: Array<{ kind: string; price: number }>;
  chainAsOfMs?: number | null;
  chainStale?: boolean;
  chainLastSession?: boolean;
}

export interface VixLike { vix: number | null; vvix: number | null; stale?: boolean; sessionOpen?: boolean; readAtMs: number | null }

export interface LevelBookInputs {
  symbol: string;
  nowMs: number;
  /** The nearest-expiry map and the week's last expiry (index only). */
  session: Read<SharedLevelsLike>;
  week: Read<SharedLevelsLike>;
  chart: Read<ChartLevelsLike>;
  heat: Read<HeatLike>;
  offExchange: Read<OffExchangeLike>;
  /** The 12-expiry map; the Models Month and 3 Months views (index only). Left out by an older caller: "not read". */
  exposure?: Read<ExposureLike>;
  viewMonth?: Read<ViewLike>;
  viewQuarter?: Read<ViewLike>;
  vix: Read<VixLike>;
}

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const ms = (at: number | string | null | undefined): number | null => {
  const n = typeof at === "string" ? Date.parse(at) : at;
  return fin(n) && n > 0 ? (n < 1e12 ? n * 1000 : n) : null;
};
const away = (value: number, spot: number | null): number | null => (fin(spot) && spot > 0 ? Math.round((value / spot - 1) * 10000) / 100 : null);

function level(calc: LevelCalcId, value: number | null | undefined, spot: number | null, n = 0): BookLevel[] {
  if (!fin(value) || value <= 0) return [];
  const w = LEVEL_CALCS[calc];
  return [{ calc, name: n > 0 ? `${w.name} ${n}` : w.name, value, basis: w.basis, awayPct: away(value, spot) }];
}

function emptySet(set: LevelSetId, symbol: string, source: string, reason: string, applies = true): LevelBookSet {
  const w = LEVEL_SETS[set];
  return { set, label: w.label, symbol, rule: w.rule, expiry: null, spot: null, takenAtMs: null, state: "not_read", reason, applies, recalc: w.recalc, source, levels: [] };
}

/**
 * The set for one expiry the reader picked on the Chart tab (R-C23), from the count of that expiry alone
 * (server/levelHorizonMath.ts): the same three calculations as the 45-day set, over other contracts, so they keep their
 * names and carry their own chip.
 */
export function pickedExpirySet(i: { symbol: string; expiry: string; levels: { state: "ok" | "not_read"; reason: string | null; ceiling: number | null; floor: number | null; turningPoint: number | null }; spot: number | null; readAtMs: number | null; state?: LevelSetState; nowMs: number }): LevelBookSet {
  const source = "server/levelHorizonMath.ts (server/gammaProfile.ts)", l = i.levels;
  if (l.state !== "ok") return { ...emptySet("pickedExpiry", i.symbol, source, l.reason ?? "the option chain was not read"), expiry: i.expiry };
  const w = LEVEL_SETS.pickedExpiry;
  return {
    set: "pickedExpiry", label: w.label, symbol: i.symbol, rule: w.rule, expiry: i.expiry, spot: i.spot, takenAtMs: ms(i.readAtMs), state: setStateAt(i.state ?? "ok", i.readAtMs, i.nowMs), reason: null, applies: true, recalc: w.recalc, source,
    levels: [...level("call-side-above", l.ceiling, i.spot), ...level("net-zero", l.turningPoint, i.spot), ...level("put-side-below", l.floor, i.spot)],
  };
}

const isIndex = (symbol: string) => symbol === "$SPX";

function sharedSet(set: "session" | "week", symbol: string, r: Read<SharedLevelsLike>, nowMs: number): LevelBookSet {
  const source = "server/sharedLevels.ts (shared/odteMap.ts)";
  const s = r.data;
  if (!isIndex(symbol)) return emptySet(set, symbol, source, "the nearest-expiry map is built for the S&P 500 index only", false);
  if (!s) return emptySet(set, symbol, source, r.reason ?? "the option map was not read");
  const spot = fin(s.spot) ? s.spot : null;
  const w = LEVEL_SETS[set];
  const levels = [
    ...level("net-calming-above", s.ceiling, spot),
    ...level("net-zero", s.turningPoint, spot),
    ...(set === "session" ? level("pin-near-price", s.pin, spot) : []),
    ...level("net-calming-below", s.floor, spot),
  ];
  return {
    set, label: w.label, symbol, rule: w.rule, expiry: s.expiry, spot, takenAtMs: ms(s.readAtMs),
    state: setStateAt(s.lastSession ? "last_session" : s.stale ? "stale" : "ok", ms(s.readAtMs), nowMs),
    reason: levels.length ? null : "the map names no level on this expiry right now", applies: true, recalc: w.recalc, source, levels,
  };
}

function chartSet(symbol: string, r: Read<ChartLevelsLike>, nowMs: number): LevelBookSet {
  const source = "server/gammaProfile.ts (GET /api/gamma-levels)";
  const c = r.data;
  // The 45-day read is the ticker's own chain; it is not built for the index (shared/chartLevels.ts), whose 45-day
  // levels are SPY's, in SPY prices, on SPY's own book.
  if (isIndex(symbol)) return emptySet("month45", symbol, source, "not built for the index: the 45-day read is SPY's, in SPY prices", false);
  if (!c || !c.supported || !c.levels) return emptySet("month45", c?.symbol ?? symbol, source, c?.reason ?? r.reason ?? "no option-chain levels were returned for this ticker");
  const w = LEVEL_SETS.month45;
  const spot = fin(c.spot) ? c.spot : null;
  return {
    set: "month45", label: w.label, symbol: c.symbol, rule: w.rule, expiry: null, spot, takenAtMs: ms(c.asOf ?? null), state: setStateAt("ok", ms(c.asOf ?? null), nowMs), reason: null, applies: true, recalc: w.recalc, source,
    levels: [
      ...level("call-side-above", c.levels.callWall, spot),
      ...level("net-zero", c.levels.zeroGamma, spot),
      // SPY's max pain counts its nearest expiry alone; every other ticker's pools 0 to 45 days (shared/chartBannerWords.ts).
      ...level(c.levels.maxPainScope === "nearest" ? "max-pain-expiry" : "max-pain", c.levels.maxPain, spot),
      ...level("put-side-below", c.levels.putWall, spot),
    ],
  };
}

const BAND_CALC: Record<BandLike["role"], LevelCalcId> = { pin: "band-pin", "exhaust-high": "band-exhaust", "exhaust-low": "band-exhaust", accelerant: "band-accel", flip: "band-flip" };

function heatSet(symbol: string, r: Read<HeatLike>, nowMs: number): LevelBookSet {
  const source = "server/heatseeker.ts (GET /api/heatseeker)";
  const h = r.data;
  if (!h || h.dataState === "unavailable" || !fin(h.spot)) return emptySet("expiryMap", symbol, source, h?.reason ?? r.reason ?? "the one-expiry map was not read");
  const w = LEVEL_SETS.expiryMap;
  const spot = h.spot;
  // Bands of one kind are numbered from the nearest the price, as the Greek map's saved levels are (plainLevelNames).
  const bands = [...(h.pivotBands ?? [])].filter((b) => fin(b.center)).sort((a, b) => Math.abs(a.center - spot) - Math.abs(b.center - spot));
  const count = new Map<LevelCalcId, number>(), seen = new Map<LevelCalcId, number>();
  for (const b of bands) count.set(BAND_CALC[b.role], (count.get(BAND_CALC[b.role]) ?? 0) + 1);
  const bandLevels = bands.flatMap((b) => {
    const calc = BAND_CALC[b.role], k = (seen.get(calc) ?? 0) + 1;
    seen.set(calc, k);
    return level(calc, b.center, spot, (count.get(calc) ?? 0) > 1 ? k : 0);
  });
  return {
    set: "expiryMap", label: w.label, symbol: h.symbol ?? symbol, rule: w.rule, expiry: h.expiry || null, spot, takenAtMs: ms(h.chainAsOfMs ?? null) ?? ms(h.asOf ?? null),
    state: setStateAt(h.chainLastSession ? "last_session" : h.chainStale ? "stale" : "ok", ms(h.chainAsOfMs ?? null) ?? ms(h.asOf ?? null), nowMs), reason: null, applies: true, recalc: w.recalc, source,
    levels: [
      ...level("map-calming-above", h.totals?.callWall, spot),
      // On the Session or Week set's own expiry the map shows that set's turning point (server/sharedLevels.ts), so
      // the book does not list a second one under this set.
      ...(h.sharedTurningPoint ? [] : level("net-zero", h.totals?.zeroGamma, spot)),
      ...level("map-swing-below", h.totals?.putWall, spot),
      ...bandLevels,
    ],
  };
}

function exposureSet(symbol: string, r: Read<ExposureLike> | undefined, nowMs: number): LevelBookSet {
  const source = "server/thermalHeatmap.ts (GET /api/heatmap/thermal)";
  const h = r?.data;
  if (!h || !h.levels || !fin(h.spot)) return emptySet("exposureMap", symbol, source, h?.reason ?? r?.reason ?? "the 12-expiry map was not read");
  const w = LEVEL_SETS.exposureMap, at = ms(h.chain?.asOfMs ?? h.asOf ?? null), spot = h.spot;
  const levels = [...level("map-calming-above", h.levels.callWall, spot), ...level("net-zero", h.levels.gammaFlip, spot), ...level("map-swing-below", h.levels.putWall, spot)];
  return {
    set: "exposureMap", label: w.label, symbol, rule: w.rule, expiry: null, spot, takenAtMs: at, pricedAtMs: h.pricedAtMs ?? null,
    state: setStateAt(h.chain?.lastSession ? "last_session" : h.chain?.stale ? "stale" : "ok", at, nowMs), reason: levels.length ? null : h.reason ?? "the map names no level right now", applies: true, recalc: w.recalc, source, levels,
  };
}

/** A Models view's own levels, under the names the view prints (shared/modelLevelWords.ts): never "ceiling" or "floor". */
const VIEW_KINDS: ReadonlyArray<[string, LevelCalcId]> = [["callWall", "call-side-above"], ["zeroGamma", "net-zero"], ["dominantMag", "model-strongest-pin"], ["mopexMaxPain", "max-pain"], ["putWall", "put-side-below"]];
function viewSet(set: "viewMonth" | "viewQuarter", symbol: string, r: Read<ViewLike> | undefined, nowMs: number): LevelBookSet {
  const source = "server/models.ts (GET /api/models)";
  if (!isIndex(symbol)) return emptySet(set, symbol, source, "the Models views in the book are the S&P 500's", false);
  const v = r?.data;
  if (!v || !Array.isArray(v.levels)) return emptySet(set, symbol, source, r?.reason ?? "the view was not built");
  const w = LEVEL_SETS[set], at = ms(v.chainAsOfMs ?? null), spot = fin(v.spot) ? v.spot : null;
  const levels = VIEW_KINDS.flatMap(([kind, calc]) => level(calc, v.levels!.find((l) => l.kind === kind)?.price, spot));
  return {
    set, label: w.label, symbol, rule: w.rule, expiry: null, spot, takenAtMs: at, state: setStateAt(v.chainLastSession ? "last_session" : v.chainStale ? "stale" : "ok", at, nowMs),
    reason: levels.length ? null : "the view names no level right now", applies: true, recalc: w.recalc, source, levels,
  };
}

function offExchangeSet(symbol: string, r: Read<OffExchangeLike>): LevelBookSet {
  const source = "server/offExchangeStore.ts (GET /api/offexchange/levels)";
  const o = r.data;
  if (!o || o.state !== "ok" || !o.levels.length) return emptySet("offExchange", o?.symbol ?? symbol, source, o?.reason ?? r.reason ?? "no off-exchange trades are in the sample for this ticker");
  const w = LEVEL_SETS.offExchange;
  const sameTicker = o.symbol.replace(/^\$/, "") === symbol.replace(/^\$/, "");
  return {
    set: "offExchange", label: w.label, symbol: o.symbol, rule: w.rule, expiry: null, spot: null, takenAtMs: ms(o.sample.lastMs), state: "ok",
    reason: sameTicker ? null : `${o.symbol} prices: an index has no off-exchange trades of its own, so these are its fund's and are not converted.`,
    applies: true, recalc: w.recalc, source,
    levels: o.levels.flatMap((l, i) => level("off-exchange", l.price, null, o.levels.length > 1 ? i + 1 : 0)),
  };
}

function bookVix(r: Read<VixLike>): BookVix {
  const v = r.data;
  if (!v || !fin(v.vix)) return { state: "not_read", vix: null, low: null, high: null, sentence: `VIX not read${r.reason ? `: ${r.reason}` : ""}.`, takenAtMs: null };
  const line = vixLine({ vix: v.vix, vvix: v.vvix, stale: v.stale, sessionOpen: v.sessionOpen });
  return { state: line.state === "ok" ? "ok" : line.state === "no_range" ? "no_range" : "not_read", vix: line.vix, low: line.low, high: line.high, sentence: line.sentence, takenAtMs: ms(v.readAtMs) };
}

/** The book for one ticker, from the replies the tabs read. Every set is present; one that was not read says why. */
export function composeLevelBook(i: LevelBookInputs): LevelBook {
  return {
    symbol: i.symbol, nowMs: i.nowMs,
    sets: [sharedSet("session", i.symbol, i.session, i.nowMs), sharedSet("week", i.symbol, i.week, i.nowMs), chartSet(i.symbol, i.chart, i.nowMs), heatSet(i.symbol, i.heat, i.nowMs), offExchangeSet(i.symbol, i.offExchange),
      exposureSet(i.symbol, i.exposure, i.nowMs), viewSet("viewMonth", i.symbol, i.viewMonth, i.nowMs), viewSet("viewQuarter", i.symbol, i.viewQuarter, i.nowMs)],
    vix: bookVix(i.vix),
  };
}

export const bookSet = (b: LevelBook | null | undefined, set: LevelSetId): LevelBookSet | null => b?.sets.find((s) => s.set === set) ?? null;

// ── All levels near the price (R-W15) ─────────────────────────────────────────────────────────────────────────────

export interface NearRow { set: LevelSetId; name: string; value: number; awayPct: number | null; basis: string }
export interface NearGroup { set: LevelSetId; chip: string; chipTitle: string; takenAtMs: number | null; expiry: string | null; symbol: string; state: LevelSetState; reason: string | null; rows: NearRow[] }

/** Levels further than this from their set's price are left to their own tab. */
export const NEAR_PRICE_PCT = 3;
/** The sets the near-price list shows. The 12-expiry map and the two longer Models views are on their own cards: with them the list ran past its panel and its 40 words. */
export const NEAR_SETS: readonly LevelSetId[] = ["session", "week", "month45", "expiryMap", "offExchange"];
const inNear = (s: LevelBookSet) => s.applies && NEAR_SETS.includes(s.set);

/**
 * Every set's levels within NEAR_PRICE_PCT of that set's own price, highest first, each group under its set chip.
 * A set with no price of its own (the off-exchange sample) lists all its levels. Read-only: nothing is merged,
 * averaged or converted between sets or tickers.
 */
export function levelsNearPrice(b: LevelBook, maxPct: number = NEAR_PRICE_PCT): NearGroup[] {
  return b.sets.filter(inNear).map((s) => ({
    set: s.set, chip: levelSetChip(s.set, s.takenAtMs, s.state), chipTitle: levelSetChipTitle(s.set, s.state, s.reason, s.expiry), takenAtMs: s.takenAtMs, expiry: s.expiry, symbol: s.symbol, state: s.state, reason: s.reason,
    rows: s.levels.filter((l) => l.awayPct == null || Math.abs(l.awayPct) <= maxPct).sort((x, y) => y.value - x.value).map((l) => ({ set: s.set, name: l.name, value: l.value, awayPct: l.awayPct, basis: l.basis })),
  }));
}

/** The sets the near-price list leaves to their own cards, in one line for its Details. */
export const NEAR_LEFT_OUT = `Not in this list: the ${LEVEL_SETS.exposureMap.label} (the GEX heatmap, the Chart gamma map and Regime), and the ${LEVEL_SETS.viewMonth.label} and ${LEVEL_SETS.viewQuarter.label} (Models). Each is on its own card under its own chip.`;

/** The VIX condition in one short line for a card's face, in the Signals VIX line's own words (shared/signalsCompact.ts). */
export function vixFace(v: BookVix): string {
  if (v.state === "not_read" || v.vix == null) return "VIX not read";
  return vixShortLine({ state: v.state, vix: v.vix, move: null, low: v.low, high: v.high, sentence: v.sentence });
}

export const NEAR_TITLE = "All levels near price";
/** Every word on the list's face outside its number rows, for the 40-word budget (tested over every state). */
export function levelsNearFaceText(b: LevelBook): string {
  const index = b.symbol === "$SPX";
  return [NEAR_TITLE, `${index ? "S&P 500" : b.symbol} · read-only`, ...b.sets.filter(inNear).map((s) => levelSetChip(s.set, s.takenAtMs, s.state)), vixFace(b.vix)].join(" ");
}

// ── Agreement: one name, one number ───────────────────────────────────────────────────────────────────────────────

/** One level as a card shows it: where, under which set, by which name, from which calculation, and its number. */
export interface ShownLevel { where: string; symbol: string; set: LevelSetId; calc: LevelCalcId; name: string; value: number | null; takenAtMs?: number | null }

const baseName = (name: string) => name.replace(/ \d+$/, "").trim().toLowerCase();

/**
 * What disagrees between the places that show levels at one instant. Three rules:
 *   1. the same name, set and ticker with two different numbers (one level, one number);
 *   2. the same calculation under two names (one level, one name);
 *   3. one name on two different calculations (different measures get different names).
 * Empty when every place agrees. `tolerance` is in price units: the tabs round to the cent.
 */
/** The full name behind a shown one: a level's short form ("Magnet") is its own name, not a second one. */
const fullName = (s: ShownLevel): string => { const w = LEVEL_CALCS[s.calc]; return w.short && s.name.trim().toLowerCase() === w.short.toLowerCase() ? w.name : s.name; };
const canon = (s: ShownLevel): string => baseName(fullName(s));
export function levelConflicts(shown: readonly ShownLevel[], tolerance = 0.005): string[] {
  const out: string[] = [];
  const byKey = new Map<string, ShownLevel>(), nameOfCalc = new Map<LevelCalcId, ShownLevel>(), calcOfName = new Map<string, ShownLevel>();
  for (const s of shown) {
    const own = fullName(s), nm = canon(s);
    const k = `${s.symbol}|${s.set}|${own.trim().toLowerCase()}`;
    const first = byKey.get(k);
    if (!first) byKey.set(k, s);
    else if (first.value != null && s.value != null && Math.abs(first.value - s.value) > tolerance) out.push(`"${s.name}" (${LEVEL_SETS[s.set].label}, ${s.symbol}) is ${first.value} on ${first.where} and ${s.value} on ${s.where}`);
    else if ((first.value == null) !== (s.value == null)) out.push(`"${s.name}" (${LEVEL_SETS[s.set].label}, ${s.symbol}) is ${first.value ?? "not shown"} on ${first.where} and ${s.value ?? "not shown"} on ${s.where}`);
    const n = nameOfCalc.get(s.calc);
    if (!n) nameOfCalc.set(s.calc, s);
    else if (canon(n) !== nm) out.push(`one calculation (${s.calc}) is called "${n.name}" on ${n.where} and "${s.name}" on ${s.where}`);
    const short = (Object.entries(LEVEL_CALCS) as Array<[LevelCalcId, { name: string; short?: string }]>).find(([id, w]) => id !== s.calc && w.short?.toLowerCase() === nm);
    if (short) out.push(`the name "${s.name}" on ${s.where} is ${s.calc}, and it is the short form of "${short[1].name}"`);
    const c = calcOfName.get(nm);
    if (!c) calcOfName.set(nm, s);
    else if (c.calc !== s.calc) out.push(`the name "${s.name}" is ${c.calc} on ${c.where} and ${s.calc} on ${s.where}`);
  }
  return [...new Set(out)];
}

/** Every level in the book as a shown level, for the agreement check. */
export function bookShown(b: LevelBook, where = "the level book"): ShownLevel[] {
  return b.sets.flatMap((s) => s.levels.map((l) => ({ where, symbol: s.symbol, set: s.set, calc: l.calc, name: l.name, value: l.value, takenAtMs: s.takenAtMs })));
}

// ── A tab's own level against the book ────────────────────────────────────────────────────────────────────────────

/** One level as a tab's own reply carries it, with that reply's read time. */
export interface TabLevel extends ShownLevel { takenAtMs: number | null }
export type TabVerdict = "same" | "other_read" | "not_in_book" | "not_on_tab" | "differs";

/**
 * A tab's level held to the book's level of the same set and calculation.
 *   same: one number. differs: one set, one read time, two numbers (a fault).
 *   other_read: two numbers from two read times of one calculation, each time named (the Models view's 10:00 AM ET
 *   lock against the map Signals keeps reading is this, and is said, not passed over).
 *   not_in_book / not_on_tab: one side names the level and the other does not, at one read time a fault too.
 */
export function compareToBook(b: LevelBook, t: TabLevel, tolerance = 0.005): { verdict: TabVerdict; fault: boolean; line: string } {
  const s = b.sets.find((x) => x.set === t.set && x.symbol.replace(/^\$/, "") === t.symbol.replace(/^\$/, ""));
  const l = s?.levels.find((x) => x.calc === t.calc) ?? null;
  const when = (ms: number | null | undefined) => levelSetChip(t.set, ms ?? null).slice(LEVEL_SETS[t.set].label.length + 3);
  const sameRead = s?.takenAtMs != null && t.takenAtMs != null && Math.abs(s.takenAtMs - t.takenAtMs) < 1000;
  const head = `${t.where}: ${t.name} (${LEVEL_SETS[t.set].label}, ${t.symbol})`;
  if (l && t.value != null && Math.abs(l.value - t.value) <= tolerance) return { verdict: "same", fault: false, line: `${head} ${t.value}, as the book` };
  const times = `the tab read ${when(t.takenAtMs)}, the book ${when(s?.takenAtMs)}`;
  if (!l && t.value == null) return { verdict: "same", fault: false, line: `${head} named by neither` };
  if (t.value != null && (!s || s.state === "not_read")) return { verdict: "not_in_book", fault: true, line: `${head} is ${t.value} on the tab and the book did not read that set${s?.reason ? ` (${s.reason})` : ""}` };
  if (l && t.value != null) return sameRead
    ? { verdict: "differs", fault: true, line: `${head} is ${t.value} on the tab and ${l.value} in the book at one read time (${when(t.takenAtMs)})` }
    : { verdict: "other_read", fault: false, line: `${head} is ${t.value} on the tab and ${l.value} in the book: two reads (${times})` };
  const v: TabVerdict = l ? "not_on_tab" : "not_in_book";
  return { verdict: sameRead ? v : "other_read", fault: sameRead, line: `${head} is ${t.value ?? "not named"} on the tab and ${l?.value ?? "not named"} in the book${sameRead ? ` at one read time (${when(t.takenAtMs)})` : `: two reads (${times})`}` };
}
