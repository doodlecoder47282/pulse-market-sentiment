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
//   - VIX: the desk snapshot's VIX and VVIX (the Signals VIX line's read).
// A set that cannot be read is in the book as "not read" with the reason; the others still answer.
import { composeLevelBook, type LevelBook, type LevelBookInputs, type Read, type SharedLevelsLike, type ChartLevelsLike, type HeatLike, type OffExchangeLike, type VixLike } from "../shared/levelBook";
import { etDate, sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";

export interface LevelBookDeps {
  shared: (view: "today" | "week") => Promise<SharedLevelsLike | null>;
  chart: (symbol: string) => Promise<Read<ChartLevelsLike>>;
  heat: (symbol: string) => Promise<Read<HeatLike>>;
  offExchange: (symbol: string) => Promise<Read<OffExchangeLike>>;
  vix: () => Promise<Read<Omit<VixLike, "sessionOpen">>>;
}

/** The index symbols the nearest-expiry map is built for. */
const INDEX = new Set(["$SPX", "SPX", "^GSPC"]);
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
    vix: async () => ({ data: null, reason: "the desk snapshot was not given to the level book" }),
  };
}

const CACHE_MS = 15_000;
const cache = new Map<string, { at: number; book: LevelBook }>();
export function _clearLevelBook(): void { cache.clear(); }

/** The book for one ticker. Never throws: a set that fails is "not read" with the reason. */
export async function buildLevelBook(symbolIn: string, nowMs: number = Date.now(), depsIn: Partial<LevelBookDeps> = {}): Promise<LevelBook> {
  const symbol = (symbolIn || "$SPX").trim().toUpperCase() || "$SPX";
  // The route passes the snapshot's VIX read and nothing else; a test that swaps any other read is never cached.
  const cacheable = Object.keys(depsIn).every((k) => k === "vix");
  const hit = cache.get(symbol);
  if (hit && cacheable && nowMs - hit.at >= 0 && nowMs - hit.at < CACHE_MS) return hit.book;
  const deps: LevelBookDeps = { ...(await defaultLevelBookDeps()), ...depsIn };
  const index = INDEX.has(symbol);
  const safe = async <T>(p: () => Promise<Read<T>>, what: string): Promise<Read<T>> => {
    try { return await within(p(), 25_000, what); } catch (e) { return { data: null, reason: why(e) }; }
  };
  const sharedRead = (view: "today" | "week"): Promise<Read<SharedLevelsLike>> => index
    ? safe(async () => { const s = await deps.shared(view); return { data: s, reason: s ? null : "the option map was not read, or it names no dealer-gamma level" }; }, "the option map")
    : Promise.resolve({ data: null, reason: "the nearest-expiry map is built for the S&P 500 index only" });
  const day = etDate(nowMs), o = sessionOpenMs(day), c = sessionCloseMs(day);
  const [session, week, chart, heat, offExchange, vixRead] = await Promise.all([
    sharedRead("today"), sharedRead("week"),
    safe(() => deps.chart(index ? "$SPX" : symbol), "the 45-day read"),
    safe(() => deps.heat(index ? "$SPX" : symbol), "the one-expiry map"),
    safe(() => deps.offExchange(index ? "SPY" : symbol), "the off-exchange sample"),
    safe(() => deps.vix(), "the desk snapshot"),
  ]);
  const vix: Read<VixLike> = vixRead.data ? { data: { ...vixRead.data, sessionOpen: o != null && c != null && nowMs >= o && nowMs < c }, reason: null } : { data: null, reason: vixRead.reason };
  const inputs: LevelBookInputs = { symbol: index ? "$SPX" : symbol, nowMs, session, week, chart, heat, offExchange, vix };
  const book = composeLevelBook(inputs);
  if (cacheable) cache.set(symbol, { at: nowMs, book });
  return book;
}
