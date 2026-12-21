// Big orders: a read of unusual option activity on every expiry, separate from the whale rule. Pure.
//
// Owner direction (Dec 14, 2026, 2:14 AM ET): "make sure we can see all strike dates and scan them for UOA ... how in
// the hell are we not seeing whales big orders and spreads", and "should be for every ticker". The whale rule
// (server/flowAlertEngine.ts, 1 to 3 days, at or above the ask, $2.5M) and its Discord alerts stay as they are. This
// read flags any contract, any expiry, either side, when one chain read shows one of five things (BIG_RULES). The
// server (server/bigOrders.ts) runs it on every fresh chain the terminal reads, and a scanner reads the chains of a
// wide list on a request budget; the coverage line says plainly how often each ticker was read.
//
// Inputs are one chain read's added volume per contract (shared/contractBuild.ts applyRead): the running day volume
// minus the volume at the previous read. One order is counted once: a read adds only what traded since the last read,
// and the first read of a contract today is a baseline (its timing unknown), never a premium or size flag.

import { printSide, type PrintSide } from "./printSide";
import { daysTo, strikeText, SIDE_LABEL } from "./flowRead";
import { fullDate } from "./fullDate";
import { LEG_MIN_CONTRACTS, stepMultiple, usualStep, type LegPrint, type OiRecord, type Structure } from "./structures";
import { etTime } from "./etTime";

// ── Rules ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Premium in one read, single names and index products. */
export const PREMIUM_SINGLE = 250_000;
export const PREMIUM_INDEX = 1_000_000;
/** Day volume against open interest. */
export const VOL_OI_MULTIPLE = 5;
/** Size a contract needs before volume-over-open-interest or a new strike counts. */
export const SIZE_MIN = 250;
/** One read's size against the contract's own usual read today (median of its other reads with volume, at least 3). */
export const SIZE_MULTIPLE = 10;
export const BURST_MULTIPLE = 5;
/** Reads of a contract kept for its usual read. */
export const HISTORY_KEEP = 200;

/** Index products: the premium floor is $1M. */
export const INDEX_PRODUCTS = new Set(["SPX", "SPXW", "NDX", "NDXP", "RUT", "RUTW", "VIX", "VIXW", "XSP", "DJX", "SPY", "QQQ", "IWM", "DIA"]);
export const premiumFloorFor = (symbol: string) => (INDEX_PRODUCTS.has(bare(symbol)) ? PREMIUM_INDEX : PREMIUM_SINGLE);
export const bare = (s: string) => String(s ?? "").replace(/^[$^]/, "").toUpperCase();

export type BigRule = "premium" | "vol_oi" | "new_strike" | "size" | "burst";
export const BIG_RULES: Array<{ id: BigRule; name: string; text: string }> = [
  { id: "premium", name: "Premium", text: `premium in one chain read of $${PREMIUM_SINGLE / 1000}K or more on a single name, $${PREMIUM_INDEX / 1_000_000}M or more on an index product (SPX, NDX, RUT, VIX, XSP, SPY, QQQ, IWM, DIA); premium is contracts x last price x 100` },
  { id: "vol_oi", name: "Volume over OI", text: `day volume ${VOL_OI_MULTIPLE} times the open interest or more, with at least ${SIZE_MIN} contracts; flagged once a day` },
  { id: "new_strike", name: "New strike", text: `open interest 0 at the start of the day and at least ${SIZE_MIN} contracts traded; flagged once a day` },
  { id: "size", name: "Size", text: `one read ${SIZE_MULTIPLE} times the contract's usual read today or more (the median of its other reads with volume, at least 3 of them), and at least ${SIZE_MIN} contracts` },
  { id: "burst", name: "Burst", text: `one read ${BURST_MULTIPLE} to ${SIZE_MULTIPLE} times the contract's usual read today, and at least ${SIZE_MIN} contracts` },
];
const ONCE_A_DAY: ReadonlySet<BigRule> = new Set(["vol_oi", "new_strike"]);

// ── DTE buckets ────────────────────────────────────────────────────────────────────────────────────────────────

export type DteBucket = "0" | "1-7" | "8-30" | "31-90" | "90+";
export const DTE_BUCKETS: DteBucket[] = ["0", "1-7", "8-30", "31-90", "90+"];
export const BUCKET_LABEL: Record<DteBucket, string> = { "0": "0DTE", "1-7": "1–7d", "8-30": "8–30d", "31-90": "31–90d", "90+": "90d+" };
/** Calendar days from the Eastern date to the expiry (the DTE every contract chip shows). */
export function bucketOf(dte: number): DteBucket {
  if (dte <= 0) return "0";
  if (dte <= 7) return "1-7";
  if (dte <= 30) return "8-30";
  if (dte <= 90) return "31-90";
  return "90+";
}

// ── One read ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface BigRow {
  occ: string; type: "C" | "P"; strike: number; expiry: string;
  /** Contracts traded since the previous read (0 on the first read of the day). */
  added: number;
  /** Running day volume at this read. */
  cum: number;
  /** True on the contract's first read today: `cum` is a baseline whose timing is unknown. */
  first: boolean;
  /** Open interest at the start of the day as the chain carried it (null: not carried). */
  oi: number | null;
  last: number | null; bid: number | null; ask: number | null;
  tradeMs: number | null; delta: number | null;
}

export interface RuleHit { id: BigRule; text: string }

export interface BigOrder {
  /** `${occ}|${readMs}`: one row per contract per read. */
  id: string;
  day: string;
  symbol: string;
  occ: string; type: "C" | "P"; strike: number; expiry: string;
  dte: number; bucket: DteBucket;
  readMs: number; tradeMs: number | null;
  /** Contracts in this read (the day's volume on a volume-over-OI or new-strike flag made on the first read). */
  size: number;
  cum: number;
  oi: number | null;
  price: number | null;
  bid: number | null;
  ask: number | null;
  premium: number;
  side: PrintSide;
  rules: RuleHit[];
  /** This read against the contract's usual read today; null when fewer than 3 other reads. */
  multiple: number | null;
  delta: number | null;
  spot: number | null;
  /** Flags on this contract today up to this one. */
  hits: number;
  /** The next session's posted open interest, when read. */
  oiNext: { day: string; oi: number; change: number | null } | null;
}

/** What one ticker's flags remember across reads in a day. */
export interface BigMemory {
  /** Each contract's earlier reads with volume today (the usual read). */
  adds: Map<string, number[]>;
  /** `${occ}|${rule}` for the once-a-day rules. */
  fired: Set<string>;
  /** Flags per contract today. */
  hits: Map<string, number>;
}
export const newMemory = (): BigMemory => ({ adds: new Map(), fired: new Set(), hits: new Map() });

const fmtK = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : `$${Math.round(n / 1000)}K`);
export const premiumText = (n: number) => (n >= 1000 ? fmtK(n) : `$${Math.round(n)}`);
const count = (n: number) => Math.round(n).toLocaleString("en-US");

/** Premium of `size` contracts at `price`: size x price x 100. */
export const premiumOf = (size: number, price: number | null) => (price != null && price > 0 && size > 0 ? size * price * 100 : 0);

/**
 * Flag the contracts of one chain read. `mem` is updated in place (usual reads, once-a-day rules, hit counts), so a
 * second call with the same read must not be made: the caller passes each fresh read once.
 */
export function flagRead(x: {
  symbol: string; day: string; readMs: number; spot: number | null; rows: readonly BigRow[]; mem: BigMemory;
  /** Filled with this read's legs for the structures reader: every contract with LEG_MIN_CONTRACTS or more in the read. */
  legs?: LegPrint[];
  /** Filled with each contract's open interest for the day (the structures reader's "before"). */
  posted?: Map<string, OiRecord[]>;
}): BigOrder[] {
  const out: BigOrder[] = [];
  const floor = premiumFloorFor(x.symbol);
  for (const r of x.rows) {
    if (!r.occ || !(r.cum >= 0)) continue;
    const dte = daysTo(r.expiry, x.day);
    if (dte == null || dte < 0) continue;
    const prior = x.mem.adds.get(r.occ) ?? [];
    const hits: RuleHit[] = [];
    const price = r.last;
    const premium = premiumOf(r.added, price);
    let multiple: number | null = null;
    if (!r.first && r.added > 0) {
      if (premium >= floor) hits.push({ id: "premium", text: `premium ${premiumText(premium)} in one read` });
      // The median is only worked out for a read big enough to be flagged or paired (most reads are small).
      multiple = prior.length >= 3 && r.added >= SIZE_MIN ? stepMultiple(r.added, prior) : null;
      if (multiple != null) {
        if (multiple >= SIZE_MULTIPLE) hits.push({ id: "size", text: `${multiple.toFixed(0)}× its usual read (${count(usualStep(prior) ?? 0)})` });
        else if (multiple >= BURST_MULTIPLE) hits.push({ id: "burst", text: `burst ${multiple.toFixed(1)}× its usual read` });
      }
    }
    const once = (id: BigRule) => !x.mem.fired.has(`${r.occ}|${id}`);
    if (r.oi != null && r.oi > 0 && r.cum >= SIZE_MIN && r.cum >= VOL_OI_MULTIPLE * r.oi && once("vol_oi")) {
      hits.push({ id: "vol_oi", text: `volume ${(r.cum / r.oi).toFixed(1)}× open interest (${count(r.cum)} on ${count(r.oi)})` });
    }
    if (r.oi === 0 && r.cum >= SIZE_MIN && once("new_strike")) hits.push({ id: "new_strike", text: `new strike: open interest 0, ${count(r.cum)} traded` });
    if (x.posted && r.oi != null) {
      const k = r.occ.replace(/\s+/g, ""), recs = x.posted.get(k) ?? [];
      if (!recs.some((q) => q.day === x.day)) { recs.push({ day: x.day, oi: r.oi }); x.posted.set(k, recs); }
    }
    if (x.legs && !r.first && r.added >= LEG_MIN_CONTRACTS && r.tradeMs != null) {
      x.legs.push({ occ: r.occ.replace(/\s+/g, ""), symbol: bare(x.symbol), expiry: r.expiry, type: r.type, strike: r.strike, basis: "read", at: x.readMs,
        step: Math.floor(x.readMs / 300_000) * 300_000, tradeMs: r.tradeMs, contracts: r.added, price: r.last, bid: r.bid, ask: r.ask,
        multiple, delta: r.delta, spot: x.spot });
    }
    if (r.added > 0 && !r.first) {
      prior.push(r.added);
      if (prior.length > HISTORY_KEEP) prior.shift();
      x.mem.adds.set(r.occ, prior);
    }
    if (!hits.length) continue;
    for (const h of hits) if (ONCE_A_DAY.has(h.id)) x.mem.fired.add(`${r.occ}|${h.id}`);
    const n = (x.mem.hits.get(r.occ) ?? 0) + 1;
    x.mem.hits.set(r.occ, n);
    // A flag made on the day's totals alone (first read) carries the day's volume as its size.
    const dayOnly = hits.every((h) => ONCE_A_DAY.has(h.id)) && (r.first || r.added === 0);
    const size = dayOnly ? r.cum : r.added;
    out.push({
      id: `${r.occ}|${x.readMs}`, day: x.day, symbol: bare(x.symbol), occ: r.occ, type: r.type, strike: r.strike, expiry: r.expiry,
      dte, bucket: bucketOf(dte), readMs: x.readMs, tradeMs: r.tradeMs, size, cum: r.cum, oi: r.oi, price, bid: r.bid, ask: r.ask,
      premium: dayOnly ? premiumOf(r.cum, price) : premium, side: printSide({ bid: r.bid, ask: r.ask, last: r.last }),
      rules: hits, multiple, delta: r.delta, spot: x.spot, hits: n, oiNext: null,
    });
  }
  return out;
}

/** Rank: premium, largest first; then the newest read. */
export const rankOrders = (a: BigOrder, b: BigOrder) => b.premium - a.premium || b.readMs - a.readMs;

// ── Coverage ───────────────────────────────────────────────────────────────────────────────────────────────────

export interface BigCoverage {
  /** Tickers in the rotation (a fixed list in code) plus on-screen ones. */
  tickers: number;
  /** Tickers read at least once today. */
  readToday: number;
  onScreen: string[];
  /** Minutes between two reads of one rotation ticker at the budget now; null when not measured. */
  rotationEveryMin: number | null;
  onScreenEveryMin: number;
  /** End of the last full pass over the rotation (epoch ms), null before the first. */
  lastFullPassMs: number | null;
  /** Rotation tickers read in the pass under way. */
  passDone: number;
  /** Contracts and expiries in the latest read of every ticker read today. */
  contracts: number;
  expiries: number;
  /** Chain requests the scanner made in the last minute, the scanner's budget, every Schwab request in the last minute, and the
   *  rate the scanner can use now (its budget, or what the rest of the desk leaves under the background cap). */
  requestsLastMin: number;
  budgetPerMin: number;
  appRequestsLastMin: number | null;
  rateNow: number;
  /** The strike band each read asks for, in words. */
  strikes: string;
}

export function coverageLine(c: BigCoverage, sample = false): string {
  const pass = c.lastFullPassMs != null ? `last full pass ${etTime(c.lastFullPassMs)} ET` : `first full pass under way (${c.passDone} of ${c.tickers})`;
  const every = c.rotationEveryMin != null ? `each ticker read every ${Math.max(1, Math.round(c.rotationEveryMin))} min` : "each ticker read in turn";
  return `${sample ? "Sample data. " : ""}Scanned ${c.readToday} of ${c.tickers} tickers, every expiry; ${every}; on-screen tickers every ${c.onScreenEveryMin} min; ${pass}.`;
}

// ── The response ───────────────────────────────────────────────────────────────────────────────────────────────

export interface BigOrdersResponse {
  state: "ok" | "none" | "not_read";
  reason: string | null;
  sample?: boolean;
  asOfMs: number;
  day: string;
  /** Set when the request named one ticker. */
  symbol: string | null;
  /** Today's flags, ranked by premium. */
  rows: BigOrder[];
  /** The last session's flags (shown when today has none) with their next-day open interest. */
  last: { day: string; rows: BigOrder[] } | null;
  /** Inferred two-leg structures among the flags, every expiry (calendars, diagonals and rolls included). */
  structures: Structure[];
  coverage: BigCoverage;
}

// ── Words ──────────────────────────────────────────────────────────────────────────────────────────────────────

export const sideLabel = (s: PrintSide) => SIDE_LABEL[s];
export const rulesText = (o: BigOrder) => o.rules.map((h) => h.text).join("; ");
export const ruleNames = (o: BigOrder) => o.rules.map((h) => BIG_RULES.find((r) => r.id === h.id)?.name ?? h.id).join(" · ");
export function oiNextText(o: BigOrder): string {
  if (!o.oiNext) return "OI next day: not posted yet";
  const ch = o.oiNext.change;
  return `OI next day ${count(o.oiNext.oi)}${ch != null ? ` (${ch >= 0 ? "+" : "−"}${count(Math.abs(ch))})` : ""}`;
}
/** One line per flag for Copy for AI and Details. */
export function orderLine(o: BigOrder): string {
  return `${etTime(o.readMs)} ET ${fullDate(o.day)}: ${o.symbol} ${strikeText(o.strike)}${o.type} ${fullDate(o.expiry)} (${o.dte}DTE), ${count(o.size)} contracts ${sideLabel(o.side)}${o.price != null ? ` @ ${o.price.toFixed(2)}` : ""}, premium ${premiumText(o.premium)}; ${rulesText(o)}${o.hits > 1 ? `; ×${o.hits} today` : ""}; ${oiNextText(o)}`;
}
export function bigDetailLines(r: BigOrdersResponse): string[] {
  return [
    coverageLine(r.coverage, r.sample),
    `Read ${count(r.coverage.contracts)} contracts on ${count(r.coverage.expiries)} expiries in the latest read of each ticker; strikes: ${r.coverage.strikes}. Read time ${etTime(r.asOfMs)} ET.`,
    `Scanner requests in the last minute: ${r.coverage.requestsLastMin} of a budget of ${r.coverage.budgetPerMin} (${r.coverage.rateNow} a minute usable now)${r.coverage.appRequestsLastMin != null ? `; all Schwab requests in the last minute: ${r.coverage.appRequestsLastMin} of 100, background requests stop at ${APP_YIELD_AT}` : ""}. The pass time is worked out at the usable rate. On-screen tickers: ${r.coverage.onScreen.length ? r.coverage.onScreen.join(", ") : "none"}.`,
    "Flags (each row names the rule it met):",
    ...BIG_RULES.map((x) => `${x.name}: ${x.text}.`),
    "Side: the last trade at the read against the quote at that read (at ask, at bid or between); one trade standing for the read, never a count of orders, and never a lean.",
    "One order counts once: a read adds only what traded since the previous read, and the first read of a contract today is a baseline whose timing is unknown.",
    "Structures here are inferred from flagged contracts traded within two seconds of each other in one read, across every expiry; the next day's open interest is the only open or close signal.",
    "The whale rule (1 to 3 days, at or above the ask, $2.5M and more) and its alerts are separate and unchanged.",
    "Schwab is the only source for these chains. The desk never places orders.",
  ];
}

// ── The scan: who is read, and how often ───────────────────────────────────────────────────────────────────────

/**
 * The rotation: indexes and ETFs, the Mag 7, then the most active optionable names. A fixed list in code (no outside
 * source); on-screen tickers are read first and more often whatever this list holds.
 */
export const BIG_UNIVERSE: readonly string[] = [
  // Indexes and ETFs
  "SPX", "SPY", "QQQ", "IWM", "DIA", "NDX", "RUT", "XSP", "VIX", "SMH", "SOXX", "XLF", "XLE", "XLK", "XLV", "XLY", "XLI", "XLP", "XLU", "XLB",
  "XLC", "XLRE", "KRE", "XBI", "XOP", "XHB", "XRT", "GLD", "SLV", "GDX", "GDXJ", "TLT", "IEF", "HYG", "LQD", "EEM", "EFA", "FXI", "KWEB", "EWZ",
  "ARKK", "USO", "UNG", "UVXY", "VXX", "TQQQ", "SQQQ", "SOXL", "SOXS", "SPXL", "TNA", "IBIT", "ETHA", "BITO", "MSTU",
  // The Mag 7
  "AAPL", "MSFT", "NVDA", "GOOGL", "AMZN", "META", "TSLA",
  // Most active optionable names
  "GOOG", "AMD", "AVGO", "PLTR", "COIN", "MSTR", "NFLX", "INTC", "MU", "SMCI", "ARM", "TSM", "QCOM", "ORCL", "CRM", "ADBE", "UBER", "SHOP",
  "SNOW", "PANW", "CRWD", "NET", "DDOG", "ZS", "MDB", "NOW", "INTU", "IBM", "CSCO", "TXN", "AMAT", "LRCX", "KLAC", "MRVL", "ON", "ADI",
  "DELL", "HPQ", "ANET", "VRT", "SOUN", "AI", "PATH", "U", "RBLX", "SNAP", "PINS", "SPOT", "ROKU", "DIS", "WBD", "PARA", "CMCSA", "T", "VZ",
  "TMUS", "BABA", "JD", "PDD", "BIDU", "NIO", "XPEV", "LI", "RIVN", "LCID", "F", "GM", "TM", "HOOD", "SOFI", "AFRM", "UPST", "PYPL", "SQ",
  "V", "MA", "AXP", "JPM", "BAC", "C", "WFC", "GS", "MS", "SCHW", "BRK.B", "UNH", "LLY", "NVO", "PFE", "MRK", "JNJ", "ABBV", "BMY", "MRNA",
  "CVS", "WMT", "COST", "TGT", "HD", "LOW", "NKE", "SBUX", "MCD", "CMG", "KO", "PEP", "PG", "XOM", "CVX", "OXY", "SLB", "COP", "HAL", "DVN",
  "BA", "LMT", "RTX", "GE", "CAT", "DE", "UPS", "FDX", "DAL", "UAL", "AAL", "CCL", "RCL", "NCLH", "ABNB", "BKNG", "EXPE", "MARA", "RIOT",
  "CLSK", "IONQ", "RGTI", "QBTS", "OKLO", "SMR", "CEG", "VST", "NEE", "FSLR", "ENPH", "CHWY", "GME", "AMC", "DKNG", "LULU", "ULTA", "ETSY",
  "EBAY", "ZM", "DOCU", "TTD", "APP", "CVNA", "ASTS", "RKLB", "ACHR", "JOBY", "TEM", "HIMS", "CELH", "ELF", "ONON", "DUOL", "NBIS", "CRWV",
];

/** The strike band each read asks for, in words (server/schwabDataPolicy.ts chainStrikePlan). */
export const STRIKES_TEXT = "the band each chain asks for around the price (10% to 35% either side, by expiry and volatility), at most 300 strikes";
/** The scanner's share of the desk's 100 Schwab requests a minute: no more than about a third. */
export const SCAN_BUDGET_PER_MIN = 30;
/**
 * The desk's cap for background requests (server/schwab.ts BACKGROUND_REQ_PER_MIN): the last 15 of the 100 are kept for
 * screens. The scanner does not send a request that would take all requests in the last minute past it.
 */
export const APP_YIELD_AT = 85;
/** Requests a minute the scanner can use now: its budget, or less when the rest of the desk leaves less under the cap. */
export function scanRateNow(appLastMin: number | null, ownLastMin: number, budget = SCAN_BUDGET_PER_MIN): number {
  if (appLastMin == null) return budget;
  return Math.max(0, Math.min(budget, APP_YIELD_AT - (appLastMin - ownLastMin)));
}
/** A ticker counts as on screen this long after a screen asked for it. */
export const ON_SCREEN_TTL_MS = 3 * 60_000;
/** On-screen tickers read at full frequency, at most. */
export const ON_SCREEN_MAX = 10;
export const ON_SCREEN_EVERY_MS = 60_000;
/** Index products with long chains: the near window (0 to NEAR_DTE days) every read, the far window every FAR_EVERY-th read. */
export const NEAR_DTE = 30;
export const FAR_EVERY = 5;
export const SPLIT_ROOTS = new Set(["SPX", "NDX", "RUT", "XSP", "SPY", "QQQ", "IWM", "DIA", "VIX"]);
/** Read in full every five minutes by the flow collector (shared/flowCollect.ts): their far window is not read again here. */
export const COLLECTED = new Set(["SPY", "SPX", "QQQ"]);

export interface ReadPlan { symbol: string; windows: Array<{ fromDte: number; toDte: number | null }> }

/**
 * At most this many contracts in one chain request. Measured (Dec 20, 2026, scratch/flow/quant/cost.mjs, Schwab's field
 * set): parsing a 4,000-contract chain (4.5 MB) takes 9 to 21 ms and fingerprinting it 14 to 31 ms; 18,000 contracts
 * (20 MB) take 62 to 109 ms and 67 to 73 ms. Each stage runs in its own turn of the event loop (server/schwab.ts), so a
 * request of this size keeps every block under about 50 ms.
 */
export const MAX_CONTRACTS_PER_REQUEST = 4000;
/** A ticker's chain as its last reads saw it: contracts per expiry, by days to expiry, soonest first. */
export type ChainShape = ReadonlyArray<{ dte: number; contracts: number }>;

/**
 * Expiries `fromDte` to `toDte` (null: the last) cut into windows of at most `max` contracts each, by the known shape.
 * An expiry larger than `max` alone is one window. The first window starts at `fromDte` and the last ends at `toDte`,
 * so an expiry listed since the last read is still read.
 */
export function packWindows(shape: ChainShape, fromDte: number, toDte: number | null, max = MAX_CONTRACTS_PER_REQUEST): ReadPlan["windows"] {
  const exp = shape.filter((x) => x.dte >= fromDte && (toDte == null || x.dte <= toDte)).slice().sort((a, b) => a.dte - b.dte);
  const out: ReadPlan["windows"] = [];
  let start = fromDte, n = 0, lastDte: number | null = null;
  for (const x of exp) {
    if (n > 0 && n + x.contracts > max && lastDte != null) {
      out.push({ fromDte: start, toDte: lastDte });
      start = lastDte + 1; n = 0;
    }
    n += x.contracts; lastDte = x.dte;
  }
  out.push({ fromDte: start, toDte });
  return out;
}

/**
 * The chain requests one read of `symbol` makes; `n` counts this ticker's reads today from 0. With the ticker's shape
 * from an earlier read, each request holds at most MAX_CONTRACTS_PER_REQUEST contracts; without one (the first read
 * after a restart) a single name is one request and an index product its near window in the chain ladder's steps.
 */
export function readPlan(symbol: string, n: number, shape?: ChainShape | null): ReadPlan {
  const s = bare(symbol);
  const sized = shape && shape.length ? shape : null;
  if (!SPLIT_ROOTS.has(s)) return { symbol: s, windows: sized ? packWindows(sized, 0, null) : [{ fromDte: 0, toDte: null }] };
  const w: ReadPlan["windows"] = sized ? packWindows(sized, 0, NEAR_DTE) : [{ fromDte: 0, toDte: NEAR_DTE }];
  if (!COLLECTED.has(s) && n % FAR_EVERY === 0) w.push(...(sized ? packWindows(sized, NEAR_DTE + 1, null) : [{ fromDte: NEAR_DTE + 1, toDte: null }]));
  return { symbol: s, windows: w };
}

/** Average requests per read of a ticker (far window every FAR_EVERY-th read), by its shape when known. */
export function requestsPerRead(symbol: string, shape?: ChainShape | null): number {
  const s = bare(symbol);
  if (!SPLIT_ROOTS.has(s)) return readPlan(s, 1, shape).windows.length;
  const near = readPlan(s, 1, shape).windows.length;
  if (COLLECTED.has(s)) return near;
  return near + (readPlan(s, 0, shape).windows.length - near) / FAR_EVERY;
}

/** Minutes between two reads of one rotation ticker: what the budget leaves after the on-screen tickers. */
export function rotationEveryMin(universe: readonly string[], onScreen: readonly string[], budget = SCAN_BUDGET_PER_MIN, shapeOf?: (s: string) => ChainShape | null): number | null {
  const per = (s: string) => requestsPerRead(s, shapeOf?.(bare(s)) ?? null);
  const screen = onScreen.slice(0, ON_SCREEN_MAX).reduce((a, s) => a + per(s), 0);
  const left = budget - screen;
  if (left <= 0) return null;
  const rest = universe.filter((s) => !onScreen.includes(bare(s)));
  const cost = rest.reduce((a, s) => a + per(s), 0);
  return cost / left;
}

export interface ScanState {
  /** Requests the scanner made, epoch ms, newest last. */
  sent: number[];
  /** Each ticker's last read start. */
  lastRead: Map<string, number>;
  /** Next rotation index. */
  cursor: number;
}

/**
 * The next ticker to read now, or null: on-screen tickers due (a minute since their last read) first, then the
 * rotation in order. Nothing while the scanner's requests in the last minute plus this read's would pass the budget,
 * or while it would take all Schwab requests in the last minute past APP_YIELD_AT.
 */
export function nextRead(st: ScanState, x: { nowMs: number; universe: readonly string[]; onScreen: readonly string[]; appLastMin: number | null; readsToday: (s: string) => number; budget?: number; shapeOf?: (s: string) => ChainShape | null }): ReadPlan | null {
  const budget = x.budget ?? SCAN_BUDGET_PER_MIN;
  const used = st.sent.filter((t) => x.nowMs - t < 60_000).length;
  const fits = (p: ReadPlan) => used + p.windows.length <= budget && (x.appLastMin == null || x.appLastMin + p.windows.length <= APP_YIELD_AT);
  for (const s of x.onScreen.slice(0, ON_SCREEN_MAX)) {
    const last = st.lastRead.get(bare(s));
    if (last == null || x.nowMs - last >= ON_SCREEN_EVERY_MS - 2_000) {
      const p = readPlan(s, x.readsToday(bare(s)), x.shapeOf?.(bare(s)));
      return fits(p) ? p : null;
    }
  }
  if (!x.universe.length) return null;
  for (let k = 0; k < x.universe.length; k++) {
    const s = bare(x.universe[(st.cursor + k) % x.universe.length]);
    if (x.onScreen.includes(s)) continue;
    const p = readPlan(s, x.readsToday(s), x.shapeOf?.(s));
    if (!fits(p)) return null;
    st.cursor = (st.cursor + k + 1) % x.universe.length;
    return p;
  }
  return null;
}

// ── Horizons (owner review, Dec 20, 2026, R-S6, R-C8, R-W5) ──────────────────────────────────────────────────────
// "The biggest structures and big orders per horizon: this week, this month, this year, beyond." Days to expiry from
// the session the order was flagged, so a group never mixes a 2-day order with a 2-year one.

export type Horizon = "week" | "month" | "year" | "beyond";
export const HORIZONS: ReadonlyArray<{ id: Horizon; label: string; fromDte: number; toDte: number | null }> = [
  { id: "week", label: "This week", fromDte: 0, toDte: 7 },
  { id: "month", label: "This month", fromDte: 8, toDte: 31 },
  { id: "year", label: "This year", fromDte: 32, toDte: 365 },
  { id: "beyond", label: "Beyond a year", fromDte: 366, toDte: null },
];
export function horizonOf(dte: number): Horizon {
  for (const h of HORIZONS) if (dte >= h.fromDte && (h.toDte == null || dte <= h.toDte)) return h.id;
  return "week";
}
const addDaysIso = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** The horizon's expiries from the session day: "Dec 20, 2026 – Dec 27, 2026"; the last one "after Dec 20, 2027". */
export function horizonSpan(h: Horizon, day: string): string {
  const x = HORIZONS.find((y) => y.id === h)!;
  if (x.toDte == null) return `after ${fullDate(addDaysIso(day, x.fromDte - 1))}`;
  return `${fullDate(addDaysIso(day, x.fromDte))} – ${fullDate(addDaysIso(day, x.toDte))}`;
}

export interface HorizonGroup<S> { id: Horizon; label: string; span: string; orders: BigOrder[]; structures: S[]; count: number; premium: number }

/**
 * The orders and structures in each horizon, biggest first, `per` of each kept per horizon; empty horizons are kept
 * (with count 0) so the card can say "none". A structure goes by its latest leg's expiry.
 */
export function byHorizon<S extends { legs: ReadonlyArray<{ expiry: string }>; dollars: number | null }>(orders: readonly BigOrder[], structures: readonly S[], day: string, per = 3): Array<HorizonGroup<S>> {
  const t = Date.parse(`${day}T12:00:00Z`);
  const dteOf = (e: string) => Math.round((Date.parse(`${e}T12:00:00Z`) - t) / 86_400_000);
  return HORIZONS.map((h) => {
    const os = orders.filter((o) => horizonOf(o.dte) === h.id).slice().sort(rankOrders);
    // One row per contract on the face: its largest read (its other reads count in ×N today and in the totals).
    const seen = new Set<string>();
    const face = os.filter((o) => { const k = o.occ ?? o.id; if (seen.has(k)) return false; seen.add(k); return true; });
    const ss = structures.filter((s) => horizonOf(Math.max(...s.legs.map((l) => dteOf(l.expiry)))) === h.id).slice().sort((a, b) => (b.dollars ?? 0) - (a.dollars ?? 0));
    return { id: h.id, label: h.label, span: horizonSpan(h.id, day), orders: face.slice(0, per), structures: ss.slice(0, per), count: os.length, premium: os.reduce((a, o) => a + o.premium, 0) };
  });
}
