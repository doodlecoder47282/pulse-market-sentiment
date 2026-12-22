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
import { etDate } from "./exchangeCalendar";
import { fullDate } from "./fullDate";
import { LEVEL_CALCS, LEVEL_SETS, type LevelCalcId, type LevelSetId } from "./levelPlainName";
import { vixLine } from "./vixLine";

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
  state: LevelSetState;
  /** Why the set was not read, or what to know about it (a fund's prices, a last-session copy). */
  reason: string | null;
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
export function levelSetChip(set: LevelSetId, takenAtMs: number | null | undefined, state: LevelSetState = "ok"): string {
  const label = LEVEL_SETS[set].label;
  const ms = typeof takenAtMs === "number" && Number.isFinite(takenAtMs) && takenAtMs > 0 ? (takenAtMs < 1e12 ? takenAtMs * 1000 : takenAtMs) : null;
  const t = ms != null ? etTimeLabel(ms) : "";
  if (state === "not_read" || ms == null || !t) return `${label} · not read`;
  return `${label} · ${t}, ${fullDate(etDate(ms))}`;
}

/** The chip's tap text: what the set counts, its state and how often it is worked out again. */
export function levelSetChipTitle(set: LevelSetId, state: LevelSetState = "ok", reason?: string | null, expiry?: string | null): string {
  const w = LEVEL_SETS[set];
  const st = state === "last_session" ? " This is the last session's read." : state === "stale" ? " This read is not current." : state === "not_read" ? ` Not read${reason ? `: ${reason}` : ""}.` : "";
  return `${w.label}: ${w.rule}${expiry ? ` (expiry ${fullDate(expiry)})` : ""}.${st} ${w.recalc}`;
}

/** The level bands card (owner review, December 20, 2026, R-W13: "when was the pin set, how often are bands recalculated"). */
export const BANDS_RECALC = `The bands are not saved levels. ${LEVEL_SETS.expiryMap.recalc} The time on the chip is when the option data behind this read was produced.`;
export const BANDS_PIN_NOTE = "The PIN band is never set once and kept: on each read it is whichever band's centre sits within 0.05% of the price, so it moves with the price. It is not the pin level on the Signals card, which is one strike of the Session set.";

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
  levels: { callWall: number | null; putWall: number | null; zeroGamma: number | null; maxPain?: number | null } | null;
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

function emptySet(set: LevelSetId, symbol: string, source: string, reason: string): LevelBookSet {
  const w = LEVEL_SETS[set];
  return { set, label: w.label, symbol, rule: w.rule, expiry: null, spot: null, takenAtMs: null, state: "not_read", reason, recalc: w.recalc, source, levels: [] };
}

function sharedSet(set: "session" | "week", symbol: string, r: Read<SharedLevelsLike>): LevelBookSet {
  const source = "server/sharedLevels.ts (shared/odteMap.ts)";
  const s = r.data;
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
    state: s.lastSession ? "last_session" : s.stale ? "stale" : "ok",
    reason: levels.length ? null : "the map names no level on this expiry right now", recalc: w.recalc, source, levels,
  };
}

function chartSet(symbol: string, r: Read<ChartLevelsLike>): LevelBookSet {
  const source = "server/gammaProfile.ts (GET /api/gamma-levels)";
  const c = r.data;
  if (!c || !c.supported || !c.levels) return emptySet("month45", c?.symbol ?? symbol, source, c?.reason ?? r.reason ?? "no option-chain levels were returned for this ticker");
  const w = LEVEL_SETS.month45;
  const spot = fin(c.spot) ? c.spot : null;
  return {
    set: "month45", label: w.label, symbol: c.symbol, rule: w.rule, expiry: null, spot, takenAtMs: ms(c.asOf ?? null), state: "ok", reason: null, recalc: w.recalc, source,
    levels: [
      ...level("call-side-above", c.levels.callWall, spot),
      ...level("net-zero", c.levels.zeroGamma, spot),
      ...level("max-pain", c.levels.maxPain, spot),
      ...level("put-side-below", c.levels.putWall, spot),
    ],
  };
}

const BAND_CALC: Record<BandLike["role"], LevelCalcId> = { pin: "band-pin", "exhaust-high": "band-exhaust", "exhaust-low": "band-exhaust", accelerant: "band-accel", flip: "band-flip" };

function heatSet(symbol: string, r: Read<HeatLike>): LevelBookSet {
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
    state: h.chainLastSession ? "last_session" : h.chainStale ? "stale" : "ok", reason: null, recalc: w.recalc, source,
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

function offExchangeSet(symbol: string, r: Read<OffExchangeLike>): LevelBookSet {
  const source = "server/offExchangeStore.ts (GET /api/offexchange/levels)";
  const o = r.data;
  if (!o || o.state !== "ok" || !o.levels.length) return emptySet("offExchange", o?.symbol ?? symbol, source, o?.reason ?? r.reason ?? "no off-exchange trades are in the sample for this ticker");
  const w = LEVEL_SETS.offExchange;
  const sameTicker = o.symbol.replace(/^\$/, "") === symbol.replace(/^\$/, "");
  return {
    set: "offExchange", label: w.label, symbol: o.symbol, rule: w.rule, expiry: null, spot: null, takenAtMs: ms(o.sample.lastMs), state: "ok",
    reason: sameTicker ? null : `${o.symbol} prices: an index has no off-exchange trades of its own, so these are its fund's and are not converted.`,
    recalc: w.recalc, source,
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
    sets: [sharedSet("session", i.symbol, i.session), sharedSet("week", i.symbol, i.week), chartSet(i.symbol, i.chart), heatSet(i.symbol, i.heat), offExchangeSet(i.symbol, i.offExchange)],
    vix: bookVix(i.vix),
  };
}

export const bookSet = (b: LevelBook | null | undefined, set: LevelSetId): LevelBookSet | null => b?.sets.find((s) => s.set === set) ?? null;

// ── All levels near the price (R-W15) ─────────────────────────────────────────────────────────────────────────────

export interface NearRow { set: LevelSetId; name: string; value: number; awayPct: number | null; basis: string }
export interface NearGroup { set: LevelSetId; chip: string; chipTitle: string; takenAtMs: number | null; expiry: string | null; symbol: string; state: LevelSetState; reason: string | null; rows: NearRow[] }

/** Levels further than this from their set's price are left to their own tab. */
export const NEAR_PRICE_PCT = 3;

/**
 * Every set's levels within NEAR_PRICE_PCT of that set's own price, highest first, each group under its set chip.
 * A set with no price of its own (the off-exchange sample) lists all its levels. Read-only: nothing is merged,
 * averaged or converted between sets or tickers.
 */
export function levelsNearPrice(b: LevelBook, maxPct: number = NEAR_PRICE_PCT): NearGroup[] {
  return b.sets.map((s) => ({
    set: s.set, chip: levelSetChip(s.set, s.takenAtMs, s.state), chipTitle: levelSetChipTitle(s.set, s.state, s.reason, s.expiry), takenAtMs: s.takenAtMs, expiry: s.expiry, symbol: s.symbol, state: s.state, reason: s.reason,
    rows: s.levels.filter((l) => l.awayPct == null || Math.abs(l.awayPct) <= maxPct).sort((x, y) => y.value - x.value).map((l) => ({ set: s.set, name: l.name, value: l.value, awayPct: l.awayPct, basis: l.basis })),
  }));
}

/** The VIX condition in one short line for a card's face; the whole sentence is BookVix.sentence, in the Details. */
export function vixFace(v: BookVix): string {
  const f = (n: number) => n.toFixed(2);
  if (v.state === "not_read" || v.vix == null) return "VIX not read";
  if (v.state === "ok" && v.low != null && v.high != null) return `VIX ${f(v.vix)} · one-day range ${f(v.low)} to ${f(v.high)}`;
  return `VIX ${f(v.vix)} · range not read`;
}

export const NEAR_TITLE = "All levels near price";
/** Every word on the list's face outside its number rows, for the 40-word budget (tested over every state). */
export function levelsNearFaceText(b: LevelBook): string {
  const index = b.symbol === "$SPX";
  return [NEAR_TITLE, `${index ? "S&P 500" : b.symbol} · read-only`, ...b.sets.map((s) => levelSetChip(s.set, s.takenAtMs, s.state)), vixFace(b.vix)].join(" ");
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
export function levelConflicts(shown: readonly ShownLevel[], tolerance = 0.005): string[] {
  const out: string[] = [];
  const byKey = new Map<string, ShownLevel>(), nameOfCalc = new Map<LevelCalcId, ShownLevel>(), calcOfName = new Map<string, ShownLevel>();
  for (const s of shown) {
    const nm = baseName(s.name);
    const k = `${s.symbol}|${s.set}|${s.name.trim().toLowerCase()}`;
    const first = byKey.get(k);
    if (!first) byKey.set(k, s);
    else if (first.value != null && s.value != null && Math.abs(first.value - s.value) > tolerance) out.push(`"${s.name}" (${LEVEL_SETS[s.set].label}, ${s.symbol}) is ${first.value} on ${first.where} and ${s.value} on ${s.where}`);
    else if ((first.value == null) !== (s.value == null)) out.push(`"${s.name}" (${LEVEL_SETS[s.set].label}, ${s.symbol}) is ${first.value ?? "not shown"} on ${first.where} and ${s.value ?? "not shown"} on ${s.where}`);
    const n = nameOfCalc.get(s.calc);
    if (!n) nameOfCalc.set(s.calc, s);
    else if (baseName(n.name) !== nm) out.push(`one calculation (${s.calc}) is called "${n.name}" on ${n.where} and "${s.name}" on ${s.where}`);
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
