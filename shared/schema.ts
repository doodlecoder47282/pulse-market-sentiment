import { sqliteTable, text, integer, real, primaryKey } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Minimal cache table — we store the last snapshot so the UI has something
// even if live fetches transiently fail.
export const snapshots = sqliteTable("snapshots", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  capturedAt: integer("captured_at").notNull(), // epoch seconds
  payload: text("payload").notNull(), // JSON string of the full snapshot
});

export const insertSnapshotSchema = createInsertSchema(snapshots).omit({ id: true });
export type InsertSnapshot = z.infer<typeof insertSnapshotSchema>;
export type Snapshot = typeof snapshots.$inferSelect;

// Cache table for X user-id lookups so we never waste reads re-resolving handles.
export const xUsers = sqliteTable("x_users", {
  handle: text("handle").primaryKey(),
  userId: text("user_id").notNull(),
  resolvedAt: integer("resolved_at").notNull(),
});
export type XUser = typeof xUsers.$inferSelect;

// Cache table for tweets. Persisted so a refresh that failed still has data.
export const xTweets = sqliteTable("x_tweets", {
  id: text("id").primaryKey(),
  handle: text("handle").notNull(),
  createdAt: integer("created_at").notNull(), // epoch seconds
  text: text("text").notNull(),
  payload: text("payload").notNull(), // full JSON of tweet object
});
export type XTweet = typeof xTweets.$inferSelect;

// Daily snapshot history for historical-analog matching. One row per (symbol, tradeDate).
// Stores the key fields we match on (composite, VIX, gamma regime) + close price for
// forward-return computation.
export const snapshotHistory = sqliteTable("snapshot_history", {
  date: text("date").primaryKey(),       // YYYY-MM-DD (America/New_York trade date)
  capturedAt: integer("captured_at").notNull(),
  spyClose: integer("spy_close").notNull(),         // close * 100 (to keep as int) — actually store as float via text to preserve precision
  composite: integer("composite").notNull(),        // 0-100 integer
  vix: integer("vix").notNull(),                    // VIX * 100
  gammaRegime: text("gamma_regime").notNull(),      // "positive" | "negative" | "neutral"
  netGex: integer("net_gex").notNull(),             // in $M (GEX / 1e6, rounded) — int is fine
  pcrOi: integer("pcr_oi").notNull(),               // PCR * 100
});
export type SnapshotHistory = typeof snapshotHistory.$inferSelect;

// ---- Backtest cache: one row per (horizon, level_kind) summarizing hit-rates across all dates ----
export const backtestLevels = sqliteTable("backtest_levels", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  horizon: text("horizon").notNull(),              // "daily" | "weekly" | "monthly" | "quarterly"
  levelKind: text("level_kind").notNull(),         // callWall | putWall | zeroGamma | dominantMag | upsidePivot | downsidePivot | mopexMaxPain | extremeVac | vommaPocket
  sampleSize: integer("sample_size").notNull(),    // number of historical observations
  touchRate: real("touch_rate").notNull(),         // fraction (0..1): price touched within tolerance before horizon end
  holdRate: real("hold_rate").notNull(),           // fraction (0..1): price touched AND reversed at least 50% back within horizon
  avgAbsDistBps: real("avg_abs_dist_bps").notNull(),  // avg |realized - predicted| at horizon end, basis points
  medianAbsDistBps: real("median_abs_dist_bps").notNull(),
  breachBeyondPct: real("breach_beyond_pct").notNull(), // fraction where realized went >1% past the level
  computedAt: integer("computed_at").notNull(),    // unix sec
  methodology: text("methodology").notNull(),      // "proxy-vol-regime-v1" etc
});
export type BacktestLevel = typeof backtestLevels.$inferSelect;

// ---- Backtest observations: one row per (date, horizon, level_kind) - raw data for the aggregates above ----
export const backtestObservations = sqliteTable("backtest_observations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull(),                    // YYYY-MM-DD trade date
  horizon: text("horizon").notNull(),
  levelKind: text("level_kind").notNull(),
  predictedPrice: real("predicted_price").notNull(),
  realizedClose: real("realized_close").notNull(),
  realizedHigh: real("realized_high").notNull(),   // max close over horizon
  realizedLow: real("realized_low").notNull(),     // min close over horizon
  touched: integer("touched").notNull(),           // 0/1
  held: integer("held").notNull(),                 // 0/1
  absDistBps: real("abs_dist_bps").notNull(),
  breachBeyondPct: integer("breach_beyond_pct").notNull(), // 0/1
});
export type BacktestObservation = typeof backtestObservations.$inferSelect;

// ---- Schwab OAuth token storage (single row, id=1) ----
export const schwabTokens = sqliteTable("schwab_tokens", {
  id: integer("id").primaryKey(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token").notNull(),
  expiresAt: integer("expires_at").notNull(),       // unix ms
  refreshExpiresAt: integer("refresh_expires_at").notNull(), // unix ms (7 days)
  updatedAt: integer("updated_at").notNull(),
});
export type SchwabToken = typeof schwabTokens.$inferSelect;

// ---- Client-facing types (the shape /api/snapshot returns) ----

export interface VolMetric {
  symbol: string;
  name: string;
  value: number | null;
  prev: number | null;
  changePct: number | null;
  /** Schwab quote stale flag: true = old during the session, null = age unknown. */
  stale?: boolean | null;
}

export interface TermStructure {
  vix9d: number | null;
  vix: number | null;
  vix3m: number | null;
  ratio9dOver30d: number | null; // <1 = contango (calm), >1 = backwardation (stress)
  ratio30dOver3m: number | null;
}

export interface GexStrikePoint {
  strike: number;
  gex: number;        // dollars per 1% move
  callOi: number;
  putOi: number;
}

export interface GammaStructure {
  spot: number;
  totalGex: number;             // net dealer gamma ($ per 1% move), calls +, puts -; Black-Scholes re-priced (gammaProfile.gexByStrikeFromChain)
  regime: "positive" | "negative" | "neutral";
  callWall: number;             // strike at/above spot with the largest re-priced call GEX
  callWallGex: number;          // that strike's call GEX ($ per 1%)
  putWall: number;              // strike below spot with the largest |re-priced put GEX|
  putWallGex: number;           // that strike's put GEX ($ per 1%, negative)
  zeroGamma: number | null;     // canonical zero-gamma spot level (Perfiliev-style) — where total γ flips as spot moves
  maxPain: number | null;       // nearest expiry max-pain strike; null when no strike carries open interest
  /** The one expiry behind maxPain, YYYY-MM-DD; null when there is none. */
  maxPainExpiry?: string | null;
  nearestDte: number;
  pcrOi: number;                // put/call open-interest ratio, 0-45 DTE
  pcrVol: number;               // put/call volume ratio, 0-45 DTE
  profile: GexStrikePoint[];    // strike-level GEX within ±$60 of spot
  topCallOi: { strike: number; oi: number; expiry: string; dte: number }[];
  topPutOi:  { strike: number; oi: number; expiry: string; dte: number }[];
  pcrByBucket: { label: string; dteMax: number; pcrOi: number | null; pcrVol: number | null; callOi: number; putOi: number }[];  // rolling DTE buckets for PCR selector
  gexCrossoverStrike: number | null;       // legacy metric — strike where cumulative per-strike GEX flips sign
  gammaProfile: { spot: number; gex: number }[];  // 60-pt Perfiliev curve, 0.9 · S → 1.1 · S
  /** Trading date whose end-of-day open interest these figures use (shared/gammaBasis.ts). */
  oiBasis?: import("./gammaBasis").OiBasis;
  /** What gamma is multiplied by on this tab: open interest only. */
  weighting?: import("./gammaBasis").GammaWeighting;
  /** totalGex split by calendar days to expiry (0DTE, 1-7, 8-45); the three sum to totalGex. An empty bucket is null, not 0. */
  gexByDte?: Array<{ label: string; dteMin: number; dteMax: number; netGex: number | null; contracts: number }>;
}

// ---- Whale alert history: every detection logged for auditability + /api/flow/history ----
export const whaleAlerts = sqliteTable("whale_alerts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  occ: text("occ").notNull(),
  symbol: text("symbol").notNull(),
  type: text("type").notNull(),                       // "C" | "P"
  strike: real("strike").notNull(),
  expiration: text("expiration").notNull(),
  dte: integer("dte").notNull(),
  premium: real("premium").notNull(),                  // notional dollars
  volOiRatio: real("vol_oi_ratio").notNull(),
  isNewStrike: integer("is_new_strike").notNull(),     // 0/1
  tag: text("tag").notNull(),                          // "ABOVE_ASK" etc
  sentiment: text("sentiment").notNull(),              // BULLISH | BEARISH | NEUTRAL
  delta: real("delta").notNull(),
  detectedAt: integer("detected_at").notNull(),        // epoch ms
  reason: text("reason").notNull(),                    // why it qualified (e.g. "premium=$1.2M, vol/oi=12x, new-strike")
  // MISSION FIX #5 — intent classification (heuristic, additive, nullable)
  openingProb: real("opening_prob"),                   // 0..1 P(opening positioning)
  spreadLegLikely: integer("spread_leg_likely"),       // 0/1
  directionalConfidence: real("directional_confidence"), // 0..1
});
export type WhaleAlert = typeof whaleAlerts.$inferSelect;

// ---- Whale follow-through state (one row per OCC, upserted on every tick) ----
export const whaleFollows = sqliteTable("whale_follows", {
  occ: text("occ").primaryKey(),
  symbol: text("symbol").notNull(),
  type: text("type").notNull(),                        // "C" | "P"
  strike: real("strike").notNull(),
  expiration: text("expiration").notNull(),
  side: text("side").notNull(),                        // BULLISH | BEARISH | NEUTRAL
  entryJson: text("entry_json").notNull(),             // FollowPosition.entry serialized
  currentLiveJson: text("current_live_json").notNull(),// FollowPosition.live serialized
  status: text("status").notNull(),                    // OPEN | TRIMMING | CLOSING | CLOSED | EXPIRED
  statusAt: integer("status_at").notNull(),            // epoch ms
  closingPrintJson: text("closing_print_json"),        // nullable
});
export type WhaleFollow = typeof whaleFollows.$inferSelect;

// ---- Prediction outcomes: closed-loop edge tracking ----
// Every whale alert + regime call writes here at fire time.
// Grader cron at 16:30 ET grades anything past grading_due_at.
export const predictionOutcomes = sqliteTable("prediction_outcomes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  predictionId: text("prediction_id").notNull().unique(),  // uuid
  kind: text("kind").notNull(),                            // 'whale_alert' | 'regime_call'
  symbol: text("symbol").notNull(),
  capturedAt: integer("captured_at").notNull(),            // epoch ms
  gradingDueAt: integer("grading_due_at").notNull(),       // when to grade (expiration / 1d ahead)
  inputsJson: text("inputs_json").notNull(),               // gates, thresholds, drivers at fire time
  predictionJson: text("prediction_json").notNull(),       // predicted regime / alert metadata
  outcomeJson: text("outcome_json"),                       // null until graded
  pctReturn: real("pct_return"),                           // null until graded
  hit30: integer("hit_30"),                                // 0/1, null until graded
  hit50: integer("hit_50"),                                // 0/1, null until graded
  hit100: integer("hit_100"),                              // 0/1, null until graded
  graded: integer("graded").notNull().default(0),          // 0/1
  gradedAt: integer("graded_at"),                          // null until graded
  gradeVersion: integer("grade_version").notNull().default(1),
});
export type PredictionOutcome = typeof predictionOutcomes.$inferSelect;

// ----- Sector Web (reactive force-graph + deep heatmap grid) -----

export interface SectorNode {
  id: string;
  kind: "sector" | "market";
  symbol: string;
  name: string;
  hue: number;
  // null = not read (no bars, or too few): never 0%
  r1d: number | null; r1w: number | null; r1m: number | null;    // raw returns (%)
  rs1d: number | null; rs1w: number | null; rs1m: number | null; // relative strength vs SPY (%)
  heat: number | null;                          // weighted RS blend (color driver)
  last: number | null;                          // last close
}

export interface LeaderNode {
  id: string;
  kind: "leader";
  symbol: string;
  sectorId: string;
  name: string;
  hue: number;
  r1d: number | null; r1w: number | null; r1m: number | null;
  rs1d: number | null; rs1w: number | null; rs1m: number | null;
  last: number | null;
}

export interface SectorEdge {
  source: string;                               // node id
  target: string;
  corr: number;                                 // 60-day daily-return Pearson
}

export interface SectorGridRow {
  sectorId: string;
  sectorName: string;
  etf: string;
  hue: number;
  r1d: number | null; r1w: number | null; r1m: number | null;
  rs1d: number | null; rs1w: number | null; rs1m: number | null;
  heat: number | null;
  /** false: a list of names beside the sectors (the high-beta names), never counted as a sector */
  isSector: boolean;
  leaders: LeaderNode[];                        // pre-sorted by rs1w desc
}

export interface SectorWebResponse {
  asOf: string;
  spy: SectorNode;
  sectors: SectorNode[];
  leaders: LeaderNode[];
  /** The links the map draws: correlations of 0.30 or more either way, SPY's included. Not for averaging. */
  edges: SectorEdge[];
  /** Every pair of the 11 sectors that was read, 55 when none is missing: the average and its spread come from these. */
  pairs: SectorEdge[];
  grid: SectorGridRow[];
  /** Sectors ahead of SPY over 1 week and 1 month, each out of the sectors read for it; `of` = the 11. */
  breadth: { w1: number; m1: number; total: number; totalM1: number; of: number };
}

// ----- WEF Theme Mapper -----

export interface WefTheme {
  /** Stable slug, e.g. "ai-governance" */
  id: string;
  /** Display label, e.g. "AI Governance" */
  label: string;
  /** Short paragraph describing the theme */
  blurb: string;
  /** How many WEF sources mentioned this theme (rough heat) */
  mentions: number;
  /** Representative source URLs */
  sources: { title: string; url: string }[];
  /** All tickers in the theme basket */
  basket: string[];
  /** RS-filtered leaders (tickers outperforming SPY over 1M) */
  leaders: { symbol: string; r1m: number; rs1m: number }[];
  /** Basket-average RS over 1M (in %) — drives the heat color */
  basketRs1m: number;
}

export interface WefThemeResponse {
  asOf: string;
  themes: WefTheme[];
  sourcesScanned: number;
  /** Tag surfacing on the page — e.g. "Based on 14 WEF agenda sessions + 3 flagship reports" */
  summary: string;
}

export interface SocialPost {
  source: "X" | "Reddit" | "News" | "StockTwits";
  author?: string;
  text: string;
  url: string;
  timestamp?: string;
  tone: "bullish" | "bearish" | "neutral";
}

export interface SocialSentiment {
  /** -100 (all bearish) ... +100 (all bullish); null when collection failed or the sample is too small. */
  score: number | null;
  bullish: number;                 // raw counts
  bearish: number;
  neutral: number;
  posts: SocialPost[];
  /** ok | partial (a source failed, was stale/undated, or posts of unknown age were dropped) | insufficient (too few tagged posts) | unavailable (no source collected). Absent on old snapshots. */
  status?: "ok" | "partial" | "insufficient" | "unavailable";
  /** Per-source collection state. */
  /** Per-source collection state; posts = posts scored (ok) or collected; dropped = posts left out (undated or older than the age window). */
  sources?: { name: string; state: "ok" | "empty" | "stale" | "undated" | "failed"; posts: number; newest?: string | null; dropped?: number }[];
  /** Collection time, epoch ms. */
  asOf?: number;
}

export interface Gauge {
  name: string;           // stable key (history, weights): never changes with display wording
  /** Display text for the UI when it should differ from the history key `name`. */
  label?: string;
  value: number;          // 0..100 where 50 = neutral
  weight: number;         // contribution weight to composite
  interpretation: string;
  block?: string;         // correlated-gauge block (implied-vol, options-positioning, crowd, fear-greed)
}

export interface Composite {
  score: number;                // 0..100 (0 fear, 50 neutral, 100 greed)
  label: string;                // "Extreme Fear"..."Extreme Greed"
  gauges: Gauge[];
  takeaway: string;             // short human summary
  tradingRegime: string;        // "positive gamma / mean reversion", etc.
  method?: string;              // how gauges are weighted (heuristic, block-first)
  /** "estimated" (HRP on gauge history, gate passed) or "heuristic" (hand-set) */
  weightSource?: "estimated" | "heuristic";
  /** effective number of independent gauges under the estimated weights; null when heuristic */
  effectiveGauges?: number | null;
  /** Implied-vol + options-positioning blocks only (no social/survey/F&G): the only score allowed into price/path calculations. */
  marketScore?: number | null;
}

// ----- CLV Tracker (trade log + closing-line value) -----
export const tradeLog = sqliteTable("trade_log", {
  id: text("id").primaryKey(),                            // uuid
  capturedAt: integer("captured_at").notNull(),           // epoch ms
  symbol: text("symbol").notNull(),
  side: text("side").notNull(),                           // 'BUY' | 'SELL'
  instrument: text("instrument").notNull(),               // 'EQUITY' | 'OPTION'
  occ: text("occ"),                                       // for OPTION instruments
  strike: real("strike"),
  optType: text("opt_type"),                              // 'C'|'P' for OPTION
  expiry: text("expiry"),                                 // ISO yyyy-mm-dd for OPTION
  qty: real("qty").notNull(),
  entryPrice: real("entry_price").notNull(),              // user fill
  midAtEntry: real("mid_at_entry"),                       // mid price at the time of entry
  signalSource: text("signal_source"),                    // free-text — which Batcave signal
  notes: text("notes"),
  // grading (closing-line value)
  graded: integer("graded").notNull().default(0),         // 0/1
  closingMid: real("closing_mid"),                        // EOD mid (or expiry intrinsic)
  closeTime: integer("close_time"),                       // epoch ms when graded
  clvBps: real("clv_bps"),                                // (closing - entry)/entry * 10000, sign-adjusted by side
  clvDollars: real("clv_dollars"),                        // (closing - entry) * qty * mult, sign by side
  exitPrice: real("exit_price"),                          // optional realized exit (separate from CLV grade)
  exitTime: integer("exit_time"),
  pnlDollars: real("pnl_dollars"),                        // realized P&L if exit was logged
});
export type TradeLog = typeof tradeLog.$inferSelect;

export const insertTradeLogSchema = createInsertSchema(tradeLog).omit({
  id: true,
  graded: true,
  closingMid: true,
  closeTime: true,
  clvBps: true,
  clvDollars: true,
  exitPrice: true,
  exitTime: true,
  pnlDollars: true,
});
export type InsertTradeLog = z.infer<typeof insertTradeLogSchema>;

// ----- Free macro/flow caches -----
export const fredSeries = sqliteTable("fred_series", {
  seriesId: text("series_id").notNull(),
  date: text("date").notNull(),                           // yyyy-mm-dd
  value: real("value"),
  refreshedAt: integer("refreshed_at").notNull(),
}, (t) => ({ pk: primaryKey({ columns: [t.seriesId, t.date] }) }));
export type FredSeriesRow = typeof fredSeries.$inferSelect;

export const cotReports = sqliteTable("cot_reports", {
  market: text("market").notNull(),                       // canonical market key
  reportDate: text("report_date").notNull(),              // yyyy-mm-dd Tuesday
  commercialNet: real("commercial_net"),
  nonCommercialNet: real("non_commercial_net"),
  smallSpecsNet: real("small_specs_net"),
  oi: real("oi"),
  payload: text("payload"),                                // JSON for raw
}, (t) => ({ pk: primaryKey({ columns: [t.market, t.reportDate] }) }));
export type CotReportRow = typeof cotReports.$inferSelect;

export const ivRvDaily = sqliteTable("iv_rv_daily", {
  symbol: text("symbol").notNull(),
  date: text("date").notNull(),                           // yyyy-mm-dd ET
  rv5: real("rv_5"),
  rv10: real("rv_10"),
  rv20: real("rv_20"),
  rv30: real("rv_30"),
  rv60: real("rv_60"),
  iv30: real("iv_30"),
  iv60: real("iv_60"),
  iv90: real("iv_90"),
  capturedAt: integer("captured_at").notNull(),
}, (t) => ({ pk: primaryKey({ columns: [t.symbol, t.date] }) }));
export type IvRvRow = typeof ivRvDaily.$inferSelect;

export interface Snapshot_Public {
  capturedAt: number;
  /** prevClose / changePct are null when no honest prior close is available (never 0). */
  spy: {
    price: number;
    prevClose: number | null;
    changePct: number | null;
    /** Schwab quote stale flag (quoteFreshness): true = old during the session, null = age unknown. */
    stale?: boolean | null;
    ageMs?: number | null;
    prevCloseSource?: string;
  };
  vol: { vix: VolMetric; vvix: VolMetric; vix9d: VolMetric; vix3m: VolMetric; skew: VolMetric };
  term: TermStructure;
  gamma: GammaStructure;
  social: SocialSentiment;
  fearGreed: { value: number; label: string; source: string; asOf?: string | null; stale?: boolean } | null;
  aaii: { bullish: number; bearish: number; neutral: number; asOf: string } | null;
  composite: Composite;
  headlines: { title: string; url: string; source: string; publishedAt?: string; tier?: string; tierLabel?: string }[];
  /** Headline feed state: "unavailable" when no RSS source answered (Schwab has no news API) */
  headlinesFeed?: {
    status: "ok" | "partial" | "empty" | "unavailable";
    sources: Array<{ name: string; state: "ok" | "empty" | "failed" | "stale"; items: number; newest: string | null; tier?: string }>;
    asOf: number;
    maxAgeHours: number;
    note: string;
  };
  warnings: string[];
  /** Provenance of `gamma`: Schwab SPY chain, its asOf (epoch s) and stale flag. */
  gammaSource?: "schwab";
  gammaAsOf?: number | null;
  gammaStale?: boolean;
  /** Set when this snapshot is a stored one served because a rebuild failed (within the max age). */
  stale?: boolean;
  staleReason?: string | null;
}
