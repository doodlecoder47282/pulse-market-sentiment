// server/levelBook.ts
//
// The level book's server side (owner review, December 20, 2026, R-X1): one place that serves every named level once,
// each with its plain name, its basis, the set it belongs to and the time that set was taken (shared/levelBook.ts).
//
// It computes no level. Each set is the reply a tab already reads, taken through the same function or the same
// registered route handler, so the book and the tab cannot hold two numbers for one level:
//   - Session and Week sets: sharedLevels() (server/sharedLevels.ts), the map /api/odte/map serves and the Models
//     daily and weekly SPX views read, held in the same slot.
//   - 45-day set: the /api/gamma-levels handler (the Chart banner's read).
//   - One-expiry map and its bands: the /api/heatseeker handler (the Workspace level bands' read).
//   - Off-exchange sample: getOffExchangeView (the off-exchange card's read). An index has no off-exchange trades of
//     its own, so the S&P 500's book carries SPY's, in SPY prices, and says so; nothing is converted.
//   - 12-expiry map: the /api/heatmap/thermal handler, asked as the GEX heatmap, the Chart gamma map and Regime ask it.
//   - Models Month and 3 Months: /api/models, the build already made (peek), as the tab draws it.
//   - VIX: the desk snapshot's VIX and VVIX (the Signals VIX line's read).
// A set that cannot be read is in the book as "not read" with the reason; the others still answer.
import { composeLevelBook, type LevelBook, type LevelBookInputs, type Read, type SharedLevelsLike, type ChartLevelsLike, type HeatLike, type OffExchangeLike, type ExposureLike, type ViewLike, type VixLike } from "../shared/levelBook";
import { EXPOSURE_MAP_DTE } from "../shared/tickerHeatmap";
import { etDate, sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";

export interface LevelBookDeps {
  shared: (view: "today" | "week") => Promise<SharedLevelsLike | null>;
  chart: (symbol: string) => Promise<Read<ChartLevelsLike>>;
  heat: (symbol: string) => Promise<Read<HeatLike>>;
  offExchange: (symbol: string) => Promise<Read<OffExchangeLike>>;
  /** The 12-expiry map, as every exposure map asks for it. */
  exposure: (symbol: string) => Promise<Read<ExposureLike>>;
  /** The Models build already made (never starts one), both longer views from one reply. */
  views: () => Promise<{ month: Read<ViewLike>; quarter: Read<ViewLike> }>;
  vix: () => Promise<Read<Omit<VixLike, "sessionOpen">>>;
}

/** The index symbols the nearest-expiry map is built for. */
const INDEX = new Set(["$SPX"]);
const why = (e: unknown) => String((e as any)?.message ?? e).slice(0, 140);
const within = <T>(p: Promise<T>, ms: number, what: string): Promise<T> =>
  Promise.race([p, new Promise<T>((_, no) => { const t = setTimeout(() => no(new Error(`${what} did not answer in ${Math.round(ms / 1000)} seconds`)), ms); (t as any).unref?.(); })]);

export async function defaultLevelBookDeps(): Promise<LevelBookDeps> {
  const { callInternal } = await import("./internalApi");
  const call = async <T>(path: string, timeoutMs: number): Promise<Read<T>> => {
    const r = await callInternal<T>(path, { timeoutMs });
    if (r.body && (r.ok || typeof (r.body as any).dataState === "string")) return { data: r.body, reason: r.ok ? null : String((r.body as any).reason ?? (r.body as any).message ?? `answered ${r.status}`).slice(0, 140) };
    return { data: null, reason: String((r.body as any)?.message ?? (r.body as any)?.reason ?? r.error ?? `answered ${r.status}`).slice(0, 140) };
  };
  return {
    shared: async (view) => (await import("./sharedLevels")).sharedLevels("$SPX", view),
    chart: (symbol) => call<ChartLevelsLike>(`/api/gamma-levels?symbol=${encodeURIComponent(symbol)}`, 20_000),
    heat: (symbol) => call<HeatLike>(`/api/heatseeker?symbol=${encodeURIComponent(symbol)}`, 20_000),
    offExchange: async (symbol) => {
      const v = (await import("./offExchangeStore")).getOffExchangeView(symbol, 30) as unknown as OffExchangeLike;
      return { data: v, reason: v.state === "ok" ? null : v.reason };
    },
    exposure: (symbol) => call<ExposureLike>(`/api/heatmap/thermal?symbol=${encodeURIComponent(symbol)}&greek=gex&dte=${EXPOSURE_MAP_DTE}`, 20_000),
    views: async () => {
      const r = await call<{ horizons?: Record<string, ViewLike | null> }>("/api/models?symbol=%5EGSPC&peek=1", 5_000);
      const of = (k: string): Read<ViewLike> => ({ data: r.data?.horizons?.[k] ?? null, reason: r.data?.horizons?.[k] ? null : r.reason ?? "the Models tab's build is not ready yet" });
      return { month: of("monthly"), quarter: of("quarterly") };
    },
    vix: async () => ({ data: null, reason: "the desk snapshot was not given to the level book" }),
  };
}

const CACHE_MS = 15_000;
/** The most tickers kept at once: the route is open on the public sample, so the map is bounded, oldest out. */
export const LEVEL_BOOK_CACHE_MAX = 32;
const cache = new Map<string, { at: number; book: LevelBook }>();
export function _clearLevelBook(): void { cache.clear(); }
export function _levelBookCacheSize(): number { return cache.size; }

/**
 * The ticker as the book keys it, or null when it is not one: 1 to 10 letters, digits, dots or dashes after an
 * optional "$" (the rule of server/tickerScan.ts validScanSymbol), with the S&P 500 index under one key.
 */
export function levelBookSymbol(raw: unknown): string | null {
  const s = String(raw ?? "").trim().toUpperCase();
  if (s === "^GSPC") return "$SPX";
  const bare = s.replace(/^\$/, "");
  if (!/^[A-Z0-9.\-]{1,10}$/.test(bare)) return null;
  return bare === "SPX" ? "$SPX" : bare;
}

/** The book for one ticker. Never throws: a set that fails is "not read" with the reason. An invalid ticker is asked for nothing. */
/** Why a set is empty in a book asked for its Session set alone. */
export const SESSION_ONLY_REASON = "not asked for: this read is the Session set alone";
/**
 * `only: "session"`: the Session set by itself, for a card that draws nothing else (the Chart tab on the S&P 500). It
 * makes the one read Signals makes, not the whole book's; a whole book made in the last seconds answers it too.
 */
export async function buildLevelBook(symbolIn: string, nowMs: number = Date.now(), depsIn: Partial<LevelBookDeps> = {}, only: "session" | null = null): Promise<LevelBook> {
  const symbol = levelBookSymbol(symbolIn || "$SPX");
  if (!symbol) {
    const no = { data: null, reason: "not a ticker: 1 to 10 letters, digits, dots or dashes" };
    return composeLevelBook({ symbol: "", nowMs, session: no, week: no, chart: no, heat: no, offExchange: no, vix: no });
  }
  // The route passes the snapshot's VIX read and nothing else; a test that swaps any other read is never cached.
  const cacheable = Object.keys(depsIn).every((k) => k === "vix");
  const slot = only ? `${symbol}|${only}` : symbol;
  for (const k of only ? [symbol, slot] : [slot]) {
    const hit = cache.get(k);
    if (hit && cacheable && nowMs - hit.at >= 0 && nowMs - hit.at < CACHE_MS) return hit.book;
  }
  const deps: LevelBookDeps = { ...(await defaultLevelBookDeps()), ...depsIn };
  const index = INDEX.has(symbol);
  const skipped = { data: null, reason: SESSION_ONLY_REASON };
  const rest = <T>(p: () => Promise<Read<T>>): Promise<Read<T>> => (only ? Promise.resolve(skipped) : p());
  const safe = async <T>(p: () => Promise<Read<T>>, what: string): Promise<Read<T>> => {
    try { return await within(p(), 25_000, what); } catch (e) { return { data: null, reason: why(e) }; }
  };
  const sharedRead = (view: "today" | "week"): Promise<Read<SharedLevelsLike>> => only && view !== "today" ? Promise.resolve(skipped) : index
    ? safe(async () => { const s = await deps.shared(view); return { data: s, reason: s ? null : "the option map was not read, or it names no dealer-gamma level" }; }, "the option map")
    : Promise.resolve({ data: null, reason: "the nearest-expiry map is built for the S&P 500 index only" });
  const day = etDate(nowMs), o = sessionOpenMs(day), c = sessionCloseMs(day);
  const noViews = (reason: string) => ({ month: { data: null, reason }, quarter: { data: null, reason } });
  const [session, week, chart, heat, offExchange, vixRead, exposure, views] = await Promise.all([
    sharedRead("today"), sharedRead("week"),
    // The 45-day read is not built for the index, so it is not asked for it (shared/levelBook.ts chartSet).
    index ? Promise.resolve({ data: null, reason: null } as Read<ChartLevelsLike>) : rest(() => safe(() => deps.chart(symbol), "the 45-day read")),
    rest(() => safe(() => deps.heat(index ? "$SPX" : symbol), "the one-expiry map")),
    rest(() => safe(() => deps.offExchange(index ? "SPY" : symbol), "the off-exchange sample")),
    rest(() => safe(() => deps.vix(), "the desk snapshot")),
    rest(() => safe(() => deps.exposure(index ? "$SPX" : symbol), "the 12-expiry map")),
    only ? Promise.resolve(noViews(SESSION_ONLY_REASON)) : index ? within(deps.views(), 25_000, "the Models build").catch((e) => noViews(why(e))) : Promise.resolve(noViews("the Models views in the book are the S&P 500's")),
  ]);
  const vix: Read<VixLike> = vixRead.data ? { data: { ...vixRead.data, sessionOpen: o != null && c != null && nowMs >= o && nowMs < c }, reason: null } : { data: null, reason: vixRead.reason };
  const inputs: LevelBookInputs = { symbol: index ? "$SPX" : symbol, nowMs, session, week, chart, heat, offExchange, exposure, viewMonth: views.month, viewQuarter: views.quarter, vix };
  const book = composeLevelBook(inputs);
  if (cacheable) {
    for (const [k, v] of cache) if (nowMs - v.at >= CACHE_MS) cache.delete(k);
    cache.delete(slot);
    while (cache.size >= LEVEL_BOOK_CACHE_MAX) cache.delete(cache.keys().next().value as string);
    cache.set(slot, { at: nowMs, book });
  }
  return book;
}
