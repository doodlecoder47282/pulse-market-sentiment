// server/sector-web.ts
// Reactive sector web — pulls 11 GICS sector ETFs + their top 5-8 leader components,
// computes returns + relative strength vs SPY across 1D/1W/1M, and pairwise
// correlation between sectors (on daily returns, 60-day window). The shape is
// designed to feed both a D3 force-graph (nodes + edges) and a deep heatmap
// grid (sector header rows + leader cells).
//
// Why its own file: the existing regime.ts focuses on ETF rotation axes — we
// don't want to bloat that with 80+ single-name tickers. This module runs on
// its own schedule (10-min cache) and its own Schwab batch fetcher.

import { commonSessions } from "../shared/sessionAlign";
import { etDate } from "../shared/exchangeCalendar";
import type { SectorWebResponse, SectorNode, LeaderNode, SectorEdge, SectorGridRow } from "@shared/schema";


// ----- Universe -----
// 11 GICS sectors (SPDR ETFs) + 5-8 top components each. Chosen by 2025 weight
// in each sector ETF — the "leaders everyone watches."

export interface SectorDef {
  /** SPDR sector ETF */
  etf: string;
  /** Human label */
  name: string;
  /** Tailwind-friendly HSL hue for the sector (used for node color + halo) */
  hue: number;
  /** Short identifier for CSS class names */
  id: string;
  /** Top components by weight — the "leaders" satellites around the sector node */
  leaders: string[];
}

export const SECTORS: SectorDef[] = [
  { id: "tech",   etf: "XLK",  name: "Technology",             hue: 210, leaders: ["AAPL","MSFT","NVDA","AVGO","ORCL","CRM","ADBE","AMD","MU","SMCI","ARM","PLTR","NOW","INTC","QCOM"] },
  { id: "comm",   etf: "XLC",  name: "Communication Services", hue: 270, leaders: ["META","GOOGL","NFLX","TMUS","DIS","CMCSA","WBD","CHTR","T","VZ","EA","TTWO"] },
  { id: "disc",   etf: "XLY",  name: "Consumer Discretionary", hue: 330, leaders: ["AMZN","TSLA","HD","MCD","LOW","NKE","SBUX","BKNG","CMG","ABNB","MAR","F","GM"] },
  { id: "stap",   etf: "XLP",  name: "Consumer Staples",       hue: 140, leaders: ["COST","WMT","PG","KO","PEP","PM","MDLZ","MO","CL","KMB","TGT","KR"] },
  { id: "fin",    etf: "XLF",  name: "Financials",             hue: 200, leaders: ["JPM","BRK-B","V","MA","BAC","WFC","GS","MS","C","AXP","SCHW","BLK","COIN","HOOD"] },
  { id: "hlth",   etf: "XLV",  name: "Health Care",            hue: 160, leaders: ["LLY","UNH","JNJ","ABBV","MRK","TMO","ABT","PFE","DHR","BMY","AMGN","GILD","VRTX"] },
  { id: "ind",    etf: "XLI",  name: "Industrials",            hue: 30,  leaders: ["GE","CAT","RTX","HON","UBER","UNP","ETN","BA","LMT","DE","UPS","FDX","NOC"] },
  { id: "enrg",   etf: "XLE",  name: "Energy",                 hue: 15,  leaders: ["XOM","CVX","COP","SLB","EOG","PSX","MPC","OXY","VLO","HES","FANG","PXD"] },
  { id: "util",   etf: "XLU",  name: "Utilities",              hue: 55,  leaders: ["NEE","SO","DUK","CEG","VST","AEP","D","EXC","SRE","XEL","PCG","ED"] },
  { id: "mat",    etf: "XLB",  name: "Materials",              hue: 85,  leaders: ["LIN","SHW","APD","ECL","FCX","NEM","DOW","DD","NUE","CTVA","MLM","VMC"] },
  { id: "reit",   etf: "XLRE", name: "Real Estate",            hue: 300, leaders: ["PLD","AMT","EQIX","WELL","SPG","O","PSA","CCI","DLR","VICI","EXR","AVB"] },
];

/** High-beta names people trade, beside the sectors: not a sector, so never in breadth, correlation or the sector count. */
export const THEME_BASKET: SectorDef = { id: "theme", etf: "QQQ", name: "High-beta names (not a sector)", hue: 290, leaders: ["COIN","PLTR","SMCI","MSTR","HOOD","AFRM","SOFI","RIVN","LCID","DKNG","RBLX","SNOW","NET","CRWD","ZS"] };
/** The sectors, then the names beside them: the ticker lists and the heatmap's rows. */
export const SECTOR_ROWS: SectorDef[] = [...SECTORS, THEME_BASKET];

/** Flat list of every ticker we need to fetch (ETFs + leaders + SPY benchmark). */
export function allSectorTickers(): string[] {
  const set = new Set<string>(["SPY"]);
  for (const s of SECTOR_ROWS) {
    set.add(s.etf);
    for (const t of s.leaders) set.add(t);
  }
  return Array.from(set);
}

type DailyBar = { t: number; close: number; volume?: number };

/** Pull ~90 days of daily closes for one symbol via Schwab. Logs failures (don't silent-swallow). */
async function fetchDaily(symbol: string): Promise<DailyBar[]> {
  try {
    const { getPriceHistory } = await import("./schwab");
    // Schwab uses dotted suffix for share classes (e.g. BRK.B not BRK-B)
    const schwabSym = symbol.replace("-", ".");
    const resp = await getPriceHistory(schwabSym, "month", 3, "daily", 1);
    const bars = resp.candles
      .filter((c) => c.close != null && isFinite(c.close))
      .map((c) => ({ t: Math.floor(c.datetime / 1000), close: c.close, volume: typeof c.volume === "number" && isFinite(c.volume) ? c.volume : undefined }));
    if (bars.length === 0) {
      console.warn(`[sector-web] no bars for ${symbol} (schwab returned empty candles)`);
    }
    return bars;
  } catch (e: any) {
    console.warn(`[sector-web] fetch failed for ${symbol}: ${e?.message ?? e}`);
    return [];
  }
}

/** Fetch everything in parallel batches of 8. */
async function fetchAllDaily(symbols: string[]): Promise<Map<string, DailyBar[]>> {
  const out = new Map<string, DailyBar[]>();
  const BATCH = 8;
  for (let i = 0; i < symbols.length; i += BATCH) {
    const slice = symbols.slice(i, i + BATCH);
    await Promise.all(slice.map(async (s) => {
      const bars = await fetchDaily(s);
      if (bars.length) out.set(s, bars);
    }));
  }
  return out;
}

// ----- Math helpers -----

function pct(a: number, b: number): number {
  if (!b || !isFinite(b)) return 0;
  return ((a - b) / b) * 100;
}

const dayCloses = (bars: DailyBar[] | undefined) => (bars ?? []).map((b) => ({ date: etDate(b.t * 1000), close: b.close }));
type Returns = { r1d: number | null; r1w: number | null; r1m: number | null; rs1d: number | null; rs1w: number | null; rs1m: number | null; last: number | null };
const BACK = { d: 1, w: 5, m: 21 } as const;

/** Returns over 1, 5 and 21 sessions and the same against SPY, both on the sessions the two share. Too few closes, or a fund that lacks SPY's last session, is null: not read, never 0%. */
export function returnsAgainst(bars: DailyBar[] | undefined, spy: DailyBar[] | undefined): Returns {
  const { dates, closes: [own = [], mkt = []] } = commonSessions([dayCloses(bars), dayCloses(spy)]);
  const n = dates.length - 1, current = n >= 0 && dates[n] === dayCloses(spy).at(-1)?.date;
  const over = (c: number[], k: number) => (current && n >= k ? pct(c[n], c[n - k]) : null);
  const minus = (a: number | null, b: number | null) => (a == null || b == null ? null : a - b);
  const r = { d: over(own, BACK.d), w: over(own, BACK.w), m: over(own, BACK.m) };
  return { r1d: r.d, r1w: r.w, r1m: r.m, rs1d: minus(r.d, over(mkt, BACK.d)), rs1w: minus(r.w, over(mkt, BACK.w)), rs1m: minus(r.m, over(mkt, BACK.m)), last: bars?.length ? bars[bars.length - 1].close : null };
}

/** Fewer shared sessions than this give no correlation. */
const MIN_CORR_SESSIONS = 20;
/** Correlation of two funds' daily log returns over their last 60 shared sessions; null when too few. */
export function pairCorrelation(a: DailyBar[] | undefined, b: DailyBar[] | undefined, n = 60): number | null {
  const { closes: [x = [], y = []] } = commonSessions([dayCloses(a), dayCloses(b)]);
  const logs = (c: number[]) => c.slice(-n - 1).map((v, i, all) => (i ? Math.log(v / all[i - 1]) : 0)).slice(1);
  if (x.length - 1 < MIN_CORR_SESSIONS) return null;
  const c = pearson(logs(x), logs(y));
  return Number.isFinite(c) ? c : null;
}

function pearson(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 5) return 0;
  const aa = a.slice(-n), bb = b.slice(-n);
  let sA = 0, sB = 0;
  for (let i = 0; i < n; i++) { sA += aa[i]; sB += bb[i]; }
  const mA = sA / n, mB = sB / n;
  let num = 0, dA = 0, dB = 0;
  for (let i = 0; i < n; i++) {
    const da = aa[i] - mA, db = bb[i] - mB;
    num += da * db; dA += da * da; dB += db * db;
  }
  const denom = Math.sqrt(dA * dB);
  return denom ? num / denom : 0;
}

// ----- Public builder -----

let _cache: { t: number; data: SectorWebResponse } | null = null;
let _dailyCache: { t: number; data: Map<string, DailyBar[]> } | null = null;
const TTL_MS = 10 * 60_000; // 10 minutes

/** Returns the raw daily-bar map used to compute the sector web. Caches in lockstep with buildSectorWeb. */
export async function getCachedDaily(): Promise<Map<string, DailyBar[]>> {
  if (_dailyCache && Date.now() - _dailyCache.t < TTL_MS) return _dailyCache.data;
  await buildSectorWeb();
  return _dailyCache?.data ?? new Map();
}

export async function buildSectorWeb(): Promise<SectorWebResponse> {
  if (_cache && Date.now() - _cache.t < TTL_MS) return _cache.data;

  const tickers = allSectorTickers();
  const daily = await fetchAllDaily(tickers);
  _dailyCache = { t: Date.now(), data: daily };

  const data = sectorWebFrom(daily, new Date().toISOString());
  _cache = { t: Date.now(), data };
  return data;
}

/** The sector map from the daily bars. Pure. */
export function sectorWebFrom(daily: ReadonlyMap<string, DailyBar[]>, asOf: string): SectorWebResponse {
  const spyBars = daily.get("SPY"), spy = returnsAgainst(spyBars, spyBars);
  const sectorNodes: SectorNode[] = [], leaderNodes: LeaderNode[] = [], grid: SectorGridRow[] = [];

  for (const sec of SECTOR_ROWS) {
    const isSector = sec !== THEME_BASKET;
    const { last, ...ret } = returnsAgainst(daily.get(sec.etf), spyBars);
    // Simple "heat" = weighted blend emphasizing recent
    const heat = ret.rs1d == null || ret.rs1w == null || ret.rs1m == null ? null : 0.5 * ret.rs1d + 0.3 * ret.rs1w + 0.2 * ret.rs1m;
    if (isSector) sectorNodes.push({ id: sec.id, kind: "sector", symbol: sec.etf, name: sec.name, hue: sec.hue, ...ret, heat, last });

    const leaders: LeaderNode[] = [];
    for (const t of sec.leaders) {
      const bars = daily.get(t);
      if (!bars || bars.length < 10) continue;
      const ln: LeaderNode = { id: t, kind: "leader", symbol: t, sectorId: sec.id, name: t, hue: sec.hue, ...returnsAgainst(bars, spyBars) };
      leaders.push(ln);
      if (isSector) leaderNodes.push(ln);
    }
    grid.push({ sectorId: sec.id, sectorName: sec.name, etf: sec.etf, hue: sec.hue, ...ret, heat, isSector, leaders: leaders.sort((a, b) => (b.rs1w ?? -Infinity) - (a.rs1w ?? -Infinity)) });
  }

  // Every pair of the 11 sectors. The map draws only the clear links (0.30 or more either way), SPY's among them; averages
  // read all the pairs, since leaving out the small ones pushed the average up (+0.61 against +0.47 on the sample).
  const pairs: SectorEdge[] = [], edges: SectorEdge[] = [];
  for (let i = 0; i < SECTORS.length; i++) for (let j = i + 1; j < SECTORS.length; j++) {
    const corr = pairCorrelation(daily.get(SECTORS[i].etf), daily.get(SECTORS[j].etf));
    if (corr != null) pairs.push({ source: SECTORS[i].id, target: SECTORS[j].id, corr });
  }
  edges.push(...pairs.filter((p) => Math.abs(p.corr) >= 0.3));
  for (const sec of SECTORS) {
    const corr = pairCorrelation(spyBars, daily.get(sec.etf));
    if (corr != null && Math.abs(corr) >= 0.3) edges.push({ source: "spy", target: sec.id, corr });
  }

  const read1w = sectorNodes.filter((n) => n.rs1w != null), read1m = sectorNodes.filter((n) => n.rs1m != null);
  return {
    asOf,
    spy: { id: "spy", kind: "market", symbol: "SPY", name: "S&P 500", hue: 0, r1d: spy.r1d, r1w: spy.r1w, r1m: spy.r1m, rs1d: 0, rs1w: 0, rs1m: 0, heat: 0, last: spy.last },
    sectors: sectorNodes, leaders: leaderNodes, edges, pairs, grid,
    breadth: { w1: read1w.filter((n) => n.rs1w! > 0).length, m1: read1m.filter((n) => n.rs1m! > 0).length, total: read1w.length, totalM1: read1m.length, of: SECTORS.length },
  };
}
