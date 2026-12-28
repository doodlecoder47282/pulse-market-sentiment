// ─────────────────────────────────────────────────────────────────────────────
// uoaScanner.ts — Unusual Options Activity scanner (separate from whale engine)
//
// Purpose:
//   - Whale engine = surgical 1–3DTE / $2.5M+ / 15x / ABOVE_ASK only, watchlist
//   - UOA scanner  = any-ticker / any-DTE / thresholds by company size,
//                    requires CLUSTERING (N hits on same contract surface)
//                    before firing. Catches sustained accumulation that the
//                    single-print whale gate would miss.
//
// Company size: the thresholds step with company size, read from Schwab once a day a name (server/companySize.ts) and
// never typed in or assumed.
//   - Size read: the one rule for that size. Index products and funds are not companies: they use the largest thresholds.
//   - Size not read: a cluster that passes the mega-cap rule, whose dollar floors are the largest, still fires, labelled
//     "company size not read". One that passes only smaller sizes' rules is listed as "flag depends on size" and does
//     not fire.
//
// Rules (hand-set 2026-05-08, not fitted): one print's premium / volume over open interest / prints / total premium.
//   MEGA  ($500B and up)     $500K / 12x / 2 / $5M
//   LARGE ($50B to $500B)    $300K / 12x / 2 / $2M
//   MID   ($5B to $50B)      $150K / 15x / 3 / $750K
//   SMALL ($500M to $5B)     $50K  / 20x / 3 / $250K
//   MICRO (under $500M)      $25K  / 25x / 4 / $100K
// Common gates: last trade at or above the ask; 1 to 60 days to expiry; absolute delta 0.15 to 0.85. A cluster is one
// contract (symbol, side, strike, expiry) and is kept 4 hours. It runs on the whale scan's own chain reads.
// ─────────────────────────────────────────────────────────────────────────────

import type { SchwabFlowContract } from "./schwabFlow";
import type { SizeResult } from "./companySize";
import { etDate } from "../shared/exchangeCalendar";
import { fullDate } from "../shared/fullDate";

export type McapBucket = "MEGA" | "LARGE" | "MID" | "SMALL" | "MICRO";
export const SIZE_ORDER: readonly McapBucket[] = ["MEGA", "LARGE", "MID", "SMALL", "MICRO"];
export const SIZE_WORD: Readonly<Record<McapBucket, string>> = { MEGA: "mega", LARGE: "large", MID: "mid", SMALL: "small", MICRO: "micro" };

/** Index options and index funds: not companies, so no company size is asked for. */
const INDEX_PRODUCTS = new Set(["SPX", "SPY", "QQQ", "IWM", "NDX", "RUT", "DIA", "VIX"]);
/** An index ($SPX) or one of the index products above: no company size is ever asked for. */
export const isIndexName = (symbol: string): boolean => symbol.startsWith("$") || INDEX_PRODUCTS.has(symbol.toUpperCase());
export type SizeBasis = "index" | "read" | "not_read";
export interface SizeNow { basis: SizeBasis; bucket: McapBucket | null; cap: number | null; readAtMs: number | null; why: string | null }
let lookup: (symbol: string) => SizeResult = () => ({ ok: false, why: "not asked for yet" });
/** The live desk plugs in Schwab's sizes (server/companySizeLive.ts); without it every company's size is not read. */
export function setSizeLookup(f: (symbol: string) => SizeResult): void { lookup = f; }

export const bucketOf = (cap: number): McapBucket => (cap >= 500e9 ? "MEGA" : cap >= 50e9 ? "LARGE" : cap >= 5e9 ? "MID" : cap >= 500e6 ? "SMALL" : "MICRO");
export function sizeNow(symbol: string): SizeNow {
  const s = symbol.toUpperCase().replace(/^\$/, "");
  const index = (readAtMs: number | null): SizeNow => ({ basis: "index", bucket: "MEGA", cap: null, readAtMs, why: null });
  if (isIndexName(symbol)) return index(null);
  const r = lookup(s);
  if (!r.ok) return { basis: "not_read", bucket: null, cap: null, readAtMs: null, why: r.why };
  if (r.read.kind === "fund") return index(r.read.readAtMs);
  if (r.read.cap == null) return { basis: "not_read", bucket: null, cap: null, readAtMs: null, why: "no market value" };
  return { basis: "read", bucket: bucketOf(r.read.cap), cap: r.read.cap, readAtMs: r.read.readAtMs, why: null };
}
/** The size rules to test against: one when the size is known (or needs none), every one while it is not read. */
export const rulesFor = (z: SizeNow): readonly McapBucket[] => (z.bucket ? [z.bucket] : SIZE_ORDER);

// ─── Tier thresholds ─────────────────────────────────────────────────────────
export interface UoaTier {
  premiumFloor: number;   // $ notional minimum (per contract)
  volOiRatio: number;
  minHits: number;        // distinct prints needed to fire
  totalPremiumFloor: number; // cumulative $ across all hits
}

export const UOA_TIERS: Record<McapBucket, UoaTier> = {
  MEGA:  { premiumFloor:  500_000, volOiRatio: 12, minHits: 2, totalPremiumFloor:  5_000_000 },
  LARGE: { premiumFloor:  300_000, volOiRatio: 12, minHits: 2, totalPremiumFloor:  2_000_000 },
  MID:   { premiumFloor:  150_000, volOiRatio: 15, minHits: 3, totalPremiumFloor:    750_000 },
  SMALL: { premiumFloor:   50_000, volOiRatio: 20, minHits: 3, totalPremiumFloor:    250_000 },
  MICRO: { premiumFloor:   25_000, volOiRatio: 25, minHits: 4, totalPremiumFloor:    100_000 },
};

// ─── Common gates ────────────────────────────────────────────────────────────
const UOA_MIN_DTE = 1;
const UOA_MAX_DTE = 60;
const UOA_DELTA_MIN = 0.15;
const UOA_DELTA_MAX = 0.85;
const UOA_ALLOWED_TAGS = new Set(["ABOVE_ASK", "AT_ASK"]);

// ─── Cluster accumulator ─────────────────────────────────────────────────────
// Keyed by (symbol|type|strike|expiration) — same contract surface across the
// trading day, regardless of OCC variant. Hits expire after 4h.
export interface ClusterEntry {
  symbol: string;
  type: "C" | "P";
  strike: number;
  expiration: string;
  dte: number;
  hits: Array<{
    occ: string;
    notional: number;
    volume: number;
    volOiRatio: number;
    isNewStrike: boolean;
    /** A new strike with no open interest: the volume over open interest test does not apply. */
    noOpenInterest: boolean;
    delta: number;
    iv: number;
    bid: number;
    ask: number;
    mid: number;
    tag: string;
    sentiment: string;
    detectedAt: number;
  }>;
  firstSeenAt: number;
  lastSeenAt: number;
  fired: boolean;
  firedAt?: number;
  spot: number | null;   // underlying spot at last ingest (so public view works without a spot map)
}

const CLUSTER_TTL_MS = 4 * 60 * 60 * 1000;  // 4h
const clusters = new Map<string, ClusterEntry>();

// Last observation per OCC. Chain data is a cumulative-volume snapshot, not a print
// feed. The old 30-min `seenOcc` TTL re-ingested the same contract every 30 min and
// summed its CUMULATIVE notional again ($3M seen 3x -> "$9M MEGA cluster" with zero new
// volume). Now a new hit is counted only when volume actually increased since the last
// observation, and only the incremental notional (deltaVol x mark x 100) is added.
const lastObs = new Map<string, { volume: number; at: number }>();
const LAST_OBS_TTL_MS = CLUSTER_TTL_MS;

function clusterKey(c: SchwabFlowContract, symbol: string): string {
  return `${symbol}|${c.type}|${c.strike}|${c.expiration}`;
}

function pruneStale(now: number): void {
  for (const [k, v] of clusters) {
    if (now - v.lastSeenAt > CLUSTER_TTL_MS) clusters.delete(k);
  }
  for (const [k, o] of lastObs) {
    if (now - o.at > LAST_OBS_TTL_MS) lastObs.delete(k);
  }
}

type PrintSize = { notional: number; volOiRatio: number; noOpenInterest: boolean };
/** Whether one print passes one size's per-print test. */
const printPasses = (h: PrintSize, b: McapBucket): boolean =>
  h.notional >= UOA_TIERS[b].premiumFloor && (h.noOpenInterest || h.volOiRatio >= UOA_TIERS[b].volOiRatio);

export interface SizeCheck { bucket: McapBucket; hits: number; premium: number; flagged: boolean; progress: number }
/** The cluster against each size's rule, counting only the prints that pass that size's own per-print test. */
export function sizeChecks(cl: Pick<ClusterEntry, "hits">, z: SizeNow): SizeCheck[] {
  return rulesFor(z).map((bucket) => {
    const t = UOA_TIERS[bucket], mine = cl.hits.filter((h) => printPasses(h, bucket));
    const premium = mine.reduce((s, h) => s + h.notional, 0);
    return { bucket, hits: mine.length, premium, flagged: mine.length >= t.minHits && premium >= t.totalPremiumFloor, progress: Math.min(mine.length / t.minHits, premium / t.totalPremiumFloor) };
  });
}
export type FlagState = "flagged" | "flagged_size_not_read" | "depends_on_size" | "not_flagged";
/** One rule: its answer. Size not read: the mega-cap rule's answer flags, since its dollar floors are the largest. */
export function flagState(z: SizeNow, checks: readonly SizeCheck[]): FlagState {
  if (!checks.some((c) => c.flagged)) return "not_flagged";
  if (z.bucket) return "flagged";
  return checks.find((c) => c.bucket === "MEGA")?.flagged ? "flagged_size_not_read" : "depends_on_size";
}
export const fires = (f: FlagState): boolean => f === "flagged" || f === "flagged_size_not_read";
const listed = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`);
const money = (n: number) => (n >= 1e12 ? `$${(n / 1e12).toFixed(2)} trillion` : n >= 1e9 ? `$${(n / 1e9).toFixed(1)} billion` : `$${(n / 1e6).toFixed(0)} million`);
/** Where the size comes from and what it does to this cluster's flag, in a sentence or two. */
export function sizeNote(z: SizeNow, checks: readonly SizeCheck[]): string {
  if (z.basis === "index") return "Index product or fund: it uses the largest thresholds, so no company size is needed.";
  if (z.bucket) return `${SIZE_WORD[z.bucket][0].toUpperCase()}${SIZE_WORD[z.bucket].slice(1)} cap, ${money(z.cap!)} (Schwab, read ${fullDate(etDate(z.readAtMs!))}).`;
  const lead = `Company size not read${z.why ? `: ${z.why}` : ""}.`;
  const f = flagState(z, checks), yes = checks.filter((c) => c.flagged).map((c) => SIZE_WORD[c.bucket]), no = checks.filter((c) => !c.flagged).map((c) => SIZE_WORD[c.bucket]);
  if (f === "not_flagged") return `${lead} No size's rule is met yet.`;
  if (f === "flagged_size_not_read") return `${lead} It passes the mega-cap rule, which has the largest dollar floors.`;
  return `${lead} This would be flagged for a ${listed(yes)} size company, and not for a ${listed(no)} size one.`;
}

// ─── Single-contract qualifier: the common gates, then at least one size's per-print test ────────────────
export function qualifiesForUoa(c: SchwabFlowContract, symbol: string): { ok: boolean; reason: string; size: SizeNow; sizes: McapBucket[] } {
  const size = sizeNow(symbol);
  const no = (reason: string) => ({ ok: false, reason, size, sizes: [] as McapBucket[] });
  // Tag — ABOVE_ASK / AT_ASK only (UOA is broader than whale's strict ABOVE_ASK)
  if (!UOA_ALLOWED_TAGS.has(c.tag)) return no(`tag=${c.tag}`);
  if (c.dte < UOA_MIN_DTE) return no(`dte=${c.dte}<${UOA_MIN_DTE}`);
  if (c.dte > UOA_MAX_DTE) return no(`dte=${c.dte}>${UOA_MAX_DTE}`);
  const ad = Math.abs(c.delta ?? 0);
  if (ad > 0 && (ad < UOA_DELTA_MIN || ad > UOA_DELTA_MAX)) return no(`|Δ|=${ad.toFixed(2)} outside [${UOA_DELTA_MIN},${UOA_DELTA_MAX}]`);
  const print: PrintSize = { notional: c.notional, volOiRatio: c.volOiRatio, noOpenInterest: c.isNewStrike && c.openInterest === 0 };
  const sizes = rulesFor(size).filter((b) => printPasses(print, b));
  return sizes.length ? { ok: true, reason: "qualifies", size, sizes }
    : no(`prem $${(c.notional / 1000).toFixed(0)}K, volume ${c.volOiRatio.toFixed(1)}x open interest: under every size's rule`);
}

// ─── Ingest — call once per contract from the whale scan loop ────────────────
// Returns true if this contract caused the cluster to FIRE (first time it
// crossed both the hit-count and cumulative-premium thresholds).
export function ingestContract(c: SchwabFlowContract, symbol: string, spot: number | null): { fired: boolean; cluster: ClusterEntry | null } {
  try {
    const now = Date.now();
    pruneStale(now);

    const q = qualifiesForUoa(c, symbol);
    if (!q.ok) return { fired: false, cluster: null };

    const mid = (c as any).mid > 0 ? (c as any).mid : ((c.bid + c.ask) / 2);

    // Delta-volume gate: only count a hit when this OCC printed new volume since the
    // last observation. Same snapshot re-observed -> refresh the quote, no new hit.
    const prev = lastObs.get(c.occ);
    const deltaVol = prev ? c.volume - prev.volume : c.volume;
    lastObs.set(c.occ, { volume: Math.max(c.volume, prev?.volume ?? 0), at: now });
    const hitNotional = prev ? Math.max(0, deltaVol) * mid * 100 : c.notional;
    if (prev) {
      const existing = clusters.get(clusterKey(c, symbol));
      if (existing) {
        existing.spot = spot ?? existing.spot;
        const lastHit = existing.hits[existing.hits.length - 1];
        if (lastHit) { lastHit.bid = c.bid; lastHit.ask = c.ask; lastHit.mid = mid; }
      }
      // Follow-on print must itself be a qualifying-size print to count as a hit
      const follow: PrintSize = { notional: hitNotional, volOiRatio: c.volOiRatio, noOpenInterest: c.isNewStrike && c.openInterest === 0 };
      if (deltaVol <= 0 || !rulesFor(q.size).some((b) => printPasses(follow, b))) return { fired: false, cluster: null };
    }

    const key = clusterKey(c, symbol);
    let cl = clusters.get(key);
    if (!cl) {
      cl = {
        symbol,
        type: c.type,
        strike: c.strike,
        expiration: c.expiration,
        dte: c.dte,
        hits: [],
        firstSeenAt: now,
        lastSeenAt: now,
        fired: false,
        spot: spot ?? null,
      };
      clusters.set(key, cl);
    }
    cl.spot = spot ?? cl.spot;

    cl.hits.push({
      occ: c.occ,
      notional: hitNotional,
      volume: prev ? deltaVol : c.volume,
      volOiRatio: c.volOiRatio,
      isNewStrike: c.isNewStrike,
      noOpenInterest: c.isNewStrike && c.openInterest === 0,
      delta: c.delta,
      iv: c.iv,
      bid: c.bid,
      ask: c.ask,
      mid,
      tag: c.tag,
      sentiment: c.sentiment,
      detectedAt: now,
    });
    cl.lastSeenAt = now;

    let fired = false;
    if (!cl.fired && fires(flagState(q.size, sizeChecks(cl, q.size)))) {
      cl.fired = true;
      cl.firedAt = now;
      fired = true;
    }
    return { fired, cluster: cl };
  } catch {
    return { fired: false, cluster: null };
  }
}

// ─── Public read API for UI ──────────────────────────────────────────────────
export interface UoaCluster {
  key: string;
  symbol: string;
  type: "C" | "P";
  strike: number;
  expiration: string;
  dte: number;
  size: SizeNow;
  /** See flagState. "depends_on_size" does not fire. */
  flag: FlagState;
  sizes: SizeCheck[];
  sizeNote: string;
  hitCount: number;
  totalPremium: number;
  totalVolume: number;
  avgVolOiRatio: number;
  avgDelta: number;
  avgIv: number;
  bid: number;
  ask: number;
  mid: number;
  spreadPct: number;
  spot: number | null;
  distFromSpotPct?: number;
  breakeven: number;
  breakevenPct?: number;
  sentiment: string;
  fired: boolean;
  firstSeenAt: number;
  lastSeenAt: number;
  firedAt?: number;
  reason: string;     // human-readable why-this-cluster
}

export function clusterToPublic(cl: ClusterEntry, spotByTicker?: Map<string, number | null>): UoaCluster {
  const totalPremium = cl.hits.reduce((s, h) => s + h.notional, 0);
  const totalVolume = cl.hits.reduce((s, h) => s + h.volume, 0);
  const avgVolOi = cl.hits.reduce((s, h) => s + (isFinite(h.volOiRatio) ? h.volOiRatio : 0), 0) / Math.max(1, cl.hits.length);
  const avgDelta = cl.hits.reduce((s, h) => s + (h.delta || 0), 0) / Math.max(1, cl.hits.length);
  const avgIv = cl.hits.reduce((s, h) => s + (h.iv || 0), 0) / Math.max(1, cl.hits.length);
  // Use most-recent hit for live bid/ask/mid
  const last = cl.hits[cl.hits.length - 1];
  const spreadPct = last.mid > 0 && last.ask > 0 && last.bid > 0 ? ((last.ask - last.bid) / last.mid) * 100 : 0;
  const breakeven = cl.type === "C" ? cl.strike + last.mid : cl.strike - last.mid;
  // Prefer the caller's spot map, else the spot stored at ingest. getUoaSnapshot() is
  // called without a map from routes, so spot/dist/breakeven were always "--" before.
  const spot = spotByTicker?.get(cl.symbol) ?? cl.spot ?? null;
  const distFromSpotPct = spot && spot > 0 ? ((cl.strike - spot) / spot) * 100 : undefined;
  const breakevenPct = spot && spot > 0 ? ((breakeven - spot) / spot) * 100 : undefined;

  // Dominant sentiment from hits
  const bull = cl.hits.filter(h => h.sentiment === "BULLISH").length;
  const bear = cl.hits.filter(h => h.sentiment === "BEARISH").length;
  const sentiment = bull > bear ? "BULLISH" : bear > bull ? "BEARISH" : "NEUTRAL";

  const size = sizeNow(cl.symbol), sizes = sizeChecks(cl, size), flag = flagState(size, sizes), note = sizeNote(size, sizes);
  const reason = `${cl.hits.length} hits • $${(totalPremium / 1_000_000).toFixed(2)}M total • average volume ${avgVolOi.toFixed(1)}x open interest. ${note}`;

  return {
    key: clusterKey({ type: cl.type, strike: cl.strike, expiration: cl.expiration } as any, cl.symbol),
    symbol: cl.symbol,
    type: cl.type,
    strike: cl.strike,
    expiration: cl.expiration,
    dte: cl.dte,
    size,
    flag,
    sizes,
    sizeNote: note,
    hitCount: cl.hits.length,
    totalPremium,
    totalVolume,
    avgVolOiRatio: avgVolOi,
    avgDelta,
    avgIv,
    bid: last.bid,
    ask: last.ask,
    mid: last.mid,
    spreadPct,
    spot,
    distFromSpotPct,
    breakeven,
    breakevenPct,
    sentiment,
    fired: cl.fired,
    firstSeenAt: cl.firstSeenAt,
    lastSeenAt: cl.lastSeenAt,
    firedAt: cl.firedAt,
    reason,
  };
}

export interface UoaSnapshot {
  asOf: number;
  totalClusters: number;
  firedClusters: number;
  byTicker: Record<string, UoaCluster[]>;
  config: {
    tiers: Record<McapBucket, UoaTier>;
    minDte: number;
    maxDte: number;
    deltaMin: number;
    deltaMax: number;
    allowedTags: string[];
    clusterTtlMinutes: number;
  };
}

export function getUoaSnapshot(spotByTicker?: Map<string, number | null>): UoaSnapshot {
  const now = Date.now();
  pruneStale(now);
  const map = spotByTicker ?? new Map<string, number | null>();
  const byTicker: Record<string, UoaCluster[]> = {};
  let total = 0, fired = 0;
  for (const cl of clusters.values()) {
    // Shown once fired, or at half or more of the nearest size's rule.
    const progress = Math.max(...sizeChecks(cl, sizeNow(cl.symbol)).map((c) => c.progress));
    if (!cl.fired && progress < 0.5) continue;

    const pub = clusterToPublic(cl, map);
    (byTicker[cl.symbol] ??= []).push(pub);
    total++;
    if (cl.fired) fired++;
  }
  // Sort each ticker's clusters: fired first, then by total premium DESC, then volume DESC
  for (const sym of Object.keys(byTicker)) {
    byTicker[sym].sort((a, b) => {
      if (a.fired !== b.fired) return a.fired ? -1 : 1;
      if (b.totalPremium !== a.totalPremium) return b.totalPremium - a.totalPremium;
      return b.totalVolume - a.totalVolume;
    });
  }
  return {
    asOf: now,
    totalClusters: total,
    firedClusters: fired,
    byTicker,
    config: {
      tiers: UOA_TIERS,
      minDte: UOA_MIN_DTE,
      maxDte: UOA_MAX_DTE,
      deltaMin: UOA_DELTA_MIN,
      deltaMax: UOA_DELTA_MAX,
      allowedTags: Array.from(UOA_ALLOWED_TAGS),
      clusterTtlMinutes: CLUSTER_TTL_MS / 60_000,
    },
  };
}

// Reset hook (tests)
export function _resetUoaState(): void {
  clusters.clear();
  lastObs.clear();
  lookup = () => ({ ok: false, why: "not asked for yet" });
}
