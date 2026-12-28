// alphaFusion.ts
// Gathers all the inputs the LLM scenario engine needs in ONE shot, in parallel.
// Pulls Batcave internal state + cross-asset tape + options positioning + ML state + historical analogs.
// Returns a single JSON blob the prompt builder serializes. NEVER throws — graceful nulls on any failure.

import { callInternal, internalJson } from "./internalApi";
import { alphaMarketText, buildAlphaMarket, type AlphaMarket, type MapReply, type Read, type RecordReply } from "../shared/alphaMarket";
import type { MarketStateReply } from "../shared/stripRead";
import fs from "node:fs/promises";
import path from "node:path";
import type { AlphaNewsItem } from "./alphaEngine";

export interface FusionContext {
  asOf: string; // ISO UTC
  asOfET: string; // human-readable ET
  // 1. The desk's one market-state label, today's and the week's levels, path and record (shared/alphaMarket.ts).
  //    No second label and no second set of levels is carried beside it.
  market: AlphaMarket;
  /** SPY's price, for the email's subject line. */
  levels: { spot?: number | null };
  // 2. Cross-asset tape
  crossAsset: Array<{ symbol: string; last: number | null; d1Pct: number | null; w1Pct: number | null; m1Pct: number | null }>;
  vix: { last: number | null; changePct: number | null };
  // 3. Options positioning
  positioning: {
    gex?: number | null;
    dex?: number | null;
    ivRv?: { iv30: number | null; rv30: number | null; spread: number | null };
    skew?: { put25Delta: number | null; call25Delta: number | null; riskReversal: number | null; tenorDays?: number | null };
  };
  // 4. ML model state
  mlState: {
    /** Counts only: how many saved model calls there are and how many have been graded. */
    counts?: { graded: number; total: number } | null;
  };
  // 5. Historical analogs (matched against catalysts)
  analogs: Array<{
    id: string;
    date: string | null;
    catalyst: string;
    matchScore: number; // 0..1, jaccard of tag overlap
    matchedTags: string[];
    spy1d: number | null;
    spy5d: number | null;
    spy20d: number | null;
    vixDelta5d: number | null;
    lesson: string;
  }>;
  // 6. Catalyst tags extracted from news (drives analog matching)
  catalystTags: string[];
  // 7. Panel health (which data sources are live)
  panelHealth: Array<{ name: string; ok: boolean }>;
  // 8. Edge Lab baseline (deterministic verdict — used as fallback when no LLM key configured)
  baseline: {
    verdict?: string | null;
    confidence?: number | null;
    oneLiner?: string | null;
  };
  warnings: string[];
}

interface AnalogRow {
  id: string;
  date: string | null;
  catalyst: string;
  tags: string[];
  regime?: string;
  spy1d: number | null;
  spy5d: number | null;
  spy20d: number | null;
  vixDelta5d: number | null;
  lesson: string;
  [k: string]: any;
}

let _analogsCache: AnalogRow[] | null = null;
async function loadAnalogs(): Promise<AnalogRow[]> {
  if (_analogsCache) return _analogsCache;
  try {
    // data/ may be a mounted volume (Railway) that hides the tracked file;
    // fall back to the copy shipped with the server source.
    const p = path.join(process.cwd(), "data", "analogs", "macro-analogs.json");
    const seed = path.join(process.cwd(), "server", "seed", "macro-analogs.json");
    const raw = await fs.readFile(p, "utf-8").catch(() => fs.readFile(seed, "utf-8"));
    const parsed = JSON.parse(raw);
    _analogsCache = (parsed?.analogs ?? []) as AnalogRow[];
    return _analogsCache;
  } catch {
    return [];
  }
}

// Catalyst tag dictionary — maps news keywords to analog tags.
const CATALYST_LEXICON: Array<{ re: RegExp; tags: string[] }> = [
  { re: /\b(iran|israel|gaza|hezbollah|houthi|red sea)\b/i, tags: ["geopolitics", "iran", "israel", "middle-east", "war-risk"] },
  { re: /\b(russia|ukraine|putin)\b/i, tags: ["geopolitics", "russia", "ukraine", "war-risk"] },
  { re: /\b(china|taiwan|xi|beijing)\b/i, tags: ["geopolitics", "china", "taiwan"] },
  { re: /\b(opec|saudi|uae)\b/i, tags: ["geopolitics", "opec", "oil", "energy"] },
  { re: /\b(tariff|trade war|sanction)\b/i, tags: ["geopolitics", "tariffs", "trade-war"] },
  { re: /\b(oil|crude|brent|wti)\b.*\b(spike|surge|plunge|inflation)\b/i, tags: ["energy", "oil", "supply-shock"] },
  { re: /\b(fed|fomc|powell|warsh|kashkari|williams|waller)\b/i, tags: ["rates", "fed"] },
  { re: /\brate cut\b/i, tags: ["rates", "rate-cut", "dovish-pivot"] },
  { re: /\brate hike\b|\bhawkish\b/i, tags: ["rates", "hawkish-hold"] },
  { re: /\bcpi|inflation\b/i, tags: ["rates", "cpi", "inflation"] },
  { re: /\b(nfp|payrolls|jobs report)\b/i, tags: ["rates", "nfp", "jobs"] },
  { re: /\b(nvda|nvidia|cerebras|amd|semiconductor|chip)\b/i, tags: ["corporate", "semiconductors", "ai", "tech"] },
  { re: /\b(ipo|listing|debut)\b/i, tags: ["corporate", "ipo"] },
  { re: /\b(13f|stake|ackman|buffett|burry)\b/i, tags: ["corporate", "13f", "smart-money"] },
  { re: /\b(earnings|beat|miss|guidance)\b/i, tags: ["corporate", "earnings"] },
  { re: /\b(dxy|dollar|fx)\b/i, tags: ["fx", "dxy"] },
  { re: /\b(vix|volatility|vol)\b/i, tags: ["vol"] },
  { re: /\b(credit|hyg|lqd|spread)\b/i, tags: ["credit", "spread-widening"] },
  { re: /\b(0dte|opex|gamma)\b/i, tags: ["options", "gamma"] },
];

function extractCatalystTags(items: AlphaNewsItem[]): string[] {
  const all = new Set<string>();
  const haystack = items.map(i => `${i.title} ${i.summary ?? ""}`).join(" \n ");
  for (const rule of CATALYST_LEXICON) {
    if (rule.re.test(haystack)) {
      rule.tags.forEach(t => all.add(t));
    }
  }
  return Array.from(all);
}

function jaccard(a: string[], b: string[]): { score: number; intersection: string[] } {
  const A = new Set(a);
  const B = new Set(b);
  const intersection: string[] = [];
  for (const x of A) if (B.has(x)) intersection.push(x);
  const unionSize = A.size + B.size - intersection.length;
  return { score: unionSize === 0 ? 0 : intersection.length / unionSize, intersection };
}

async function matchAnalogs(catalystTags: string[], topN = 5): Promise<FusionContext["analogs"]> {
  if (catalystTags.length === 0) return [];
  const analogs = await loadAnalogs();
  const scored = analogs
    .map(a => {
      const { score, intersection } = jaccard(catalystTags, a.tags ?? []);
      return {
        id: a.id,
        date: a.date,
        catalyst: a.catalyst,
        matchScore: score,
        matchedTags: intersection,
        spy1d: a.spy1d,
        spy5d: a.spy5d,
        spy20d: a.spy20d,
        vixDelta5d: a.vixDelta5d,
        lesson: a.lesson,
      };
    })
    .filter(x => x.matchScore > 0)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, topN);
  return scored;
}

// In-process route call (internalApi.ts, no local HTTP) — never throws, returns null on failure.
async function localFetch(path: string, timeoutMs = 12000): Promise<any | null> {
  try {
    return await internalJson(path, { timeoutMs });
  } catch {
    return null;
  }
}

async function gatherCrossAsset(base: string, warnings: string[]): Promise<{ rows: FusionContext["crossAsset"]; vix: FusionContext["vix"] }> {
  const symbols = ["SPY", "QQQ", "IWM", "TLT", "HYG", "GLD", "USO", "UUP", "VIX"];
  const results = await Promise.all(symbols.map(sym => localFetch(`${base}/api/ohlc?symbol=${encodeURIComponent(sym)}&tf=1D&interval=1d`)));
  const rows: FusionContext["crossAsset"] = [];
  let vixLast: number | null = null;
  let vixChangePct: number | null = null;
  for (let i = 0; i < symbols.length; i++) {
    const sym = symbols[i];
    const data = results[i];
    if (!data?.candles?.length) {
      if (sym !== "VIX") rows.push({ symbol: sym, last: null, d1Pct: null, w1Pct: null, m1Pct: null });
      continue;
    }
    const candles = data.candles;
    const last = candles[candles.length - 1]?.c ?? null;
    const prev = candles[candles.length - 2]?.c ?? null;
    // A history too short for the window has no week or month change: the oldest bar is not a stand-in for it.
    const week = candles.length > 5 ? candles[candles.length - 6]?.c ?? null : null;
    const month = candles.length > 21 ? candles[candles.length - 22]?.c ?? null : null;
    const pct = (a: number | null, b: number | null) => (a == null || b == null || b === 0 ? null : ((a - b) / b) * 100);
    if (sym === "VIX") {
      vixLast = last;
      vixChangePct = pct(last, prev);
    } else {
      rows.push({ symbol: sym, last, d1Pct: pct(last, prev), w1Pct: pct(last, week), m1Pct: pct(last, month) });
    }
  }
  if (rows.length === 0) warnings.push("cross-asset tape unavailable");
  return { rows, vix: { last: vixLast, changePct: vixChangePct } };
}

/** The three replies the Signals tab and the strip print, asked in-process, and today's record. */
export async function readAlphaMarket(timeoutMs = 12_000): Promise<AlphaMarket> {
  const ask = async <T,>(p: string): Promise<Read<T>> => {
    const r = await callInternal<any>(p, { timeoutMs });
    if (r.ok && r.body) return { ok: true, body: r.body as T };
    return { ok: false, why: r.error === "timeout" ? `the server did not answer within ${Math.round(timeoutMs / 1000)} seconds` : String(r.body?.reason ?? r.body?.message ?? r.error ?? "the request failed") };
  };
  const record = async (): Promise<Read<RecordReply>> => {
    try { const { getOptionLevelRecord } = await import("./optionLevelRecord"); return { ok: true, body: (await getOptionLevelRecord()) as unknown as RecordReply }; }
    catch (e: any) { return { ok: false, why: e?.message ?? "the record could not be read" }; }
  };
  // The record is read from the desk's own store and has no limit of its own; it gets the same one as the three replies.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Read<RecordReply>>((res) => { timer = setTimeout(() => res({ ok: false, why: `it was not ready within ${Math.round(timeoutMs / 1000)} seconds` }), timeoutMs); });
  const [state, today, week, rec] = await Promise.all([
    ask<MarketStateReply>("/api/regime/headline"),
    ask<MapReply>("/api/odte/map?symbol=%24SPX"),
    ask<MapReply>("/api/odte/map?symbol=%24SPX&expiry=week"),
    Promise.race([record(), late]),
  ]);
  clearTimeout(timer);
  return buildAlphaMarket({ state, today, week, record: rec });
}

export async function buildFusionContext(items: AlphaNewsItem[]): Promise<FusionContext> {
  const warnings: string[] = [];
  const base = ""; // in-process: paths only (internalApi.ts)
  const now = new Date();

  // All parallel — never let one slow source block the others.
  const [briefing, market, exposures, ivRv, skew, mlStats] = await Promise.all([
    localFetch(`${base}/api/edgelab/briefing?symbol=SPY`),
    readAlphaMarket(),
    localFetch(`${base}/api/exposures?symbol=SPY`),
    localFetch(`${base}/api/iv-rv?symbol=SPY`),
    localFetch(`${base}/api/skew?symbol=SPY`),
    localFetch(`${base}/api/mm-stats`),
  ]);

  const catalystTags = extractCatalystTags(items);
  const [analogs, crossAssetData] = await Promise.all([
    matchAnalogs(catalystTags, 5),
    gatherCrossAsset(base, warnings),
  ]);

  const counts = mlStats && (mlStats.totalPredictions ?? mlStats.total) != null
    ? { graded: Number(mlStats.gradedPredictions ?? mlStats.graded ?? 0), total: Number(mlStats.totalPredictions ?? mlStats.total) }
    : null;

  // Positioning — unwrap actual response shapes from /api/iv-rv, /api/exposures, /api/skew.
  // iv-rv: { iv: { iv30, iv60, iv90 }, rv: { rv5, rv10, rv20, rv30, rv60 }, ratio: { iv30_rv30 } }
  // exposures: { profile: { curve: [{ spot, dex, gex, vex, charm }, ...], currentSpot } }
  // skew: { points: [{ tenorDays, atmIv, put25dIv, call25dIv, riskReversal25d }, ...] }
  let gexAtSpot: number | null = null;
  let dexAtSpot: number | null = null;
  if (exposures?.profile?.curve?.length) {
    const curve = exposures.profile.curve;
    const spotPx = exposures.profile.currentSpot ?? null;
    if (spotPx != null) {
      // Nearest curve point to current spot
      let best = curve[0];
      let bestDist = Math.abs((best.spot ?? Infinity) - spotPx);
      for (const pt of curve) {
        const d = Math.abs((pt.spot ?? Infinity) - spotPx);
        if (d < bestDist) { best = pt; bestDist = d; }
      }
      gexAtSpot = best?.gex ?? null;
      dexAtSpot = best?.dex ?? null;
    }
  }
  let skewPoint: any = null;
  if (skew?.points?.length) {
    const pts = skew.points;
    // The expiry nearest 30 days: the first one at or under 30 was the 7-day one whenever it was read.
    skewPoint = pts.reduce((a: any, b: any) => (Math.abs(b.tenorDays - 30) < Math.abs(a.tenorDays - 30) ? b : a));
  }
  const iv30 = ivRv?.iv?.iv30 ?? null;
  const rv30 = ivRv?.rv?.rv30 ?? null;
  const ivRvSpread = iv30 != null && rv30 != null ? iv30 - rv30 : null;

  const positioning: FusionContext["positioning"] = {
    gex: gexAtSpot,
    dex: dexAtSpot,
    ivRv: { iv30, rv30, spread: ivRvSpread },
    skew: {
      put25Delta: skewPoint?.put25dIv ?? null,
      call25Delta: skewPoint?.call25dIv ?? null,
      riskReversal: skewPoint?.riskReversal25d ?? null,
      tenorDays: skewPoint?.tenorDays ?? null,
    },
  };

  if (!briefing) warnings.push("/api/edgelab/briefing offline");
  if (market.labelState !== "read") warnings.push(`market state: ${market.sentence}`);
  for (const x of market.sets) if (x.state === "not_read") warnings.push(`${x.title.toLowerCase()}'s levels not read: ${x.note}`);
  if (!exposures) warnings.push("/api/exposures offline");
  if (!ivRv) warnings.push("/api/iv-rv offline");
  if (analogs.length === 0 && catalystTags.length > 0) warnings.push("no historical analogs matched catalyst tags");

  return {
    asOf: now.toISOString(),
    asOfET: now.toLocaleString("en-US", { timeZone: "America/New_York" }),
    market,
    levels: { spot: briefing?.levels?.spot ?? briefing?.spot ?? null },
    crossAsset: crossAssetData.rows,
    vix: crossAssetData.vix,
    positioning,
    mlState: { counts },
    analogs,
    catalystTags,
    panelHealth: briefing?.panelHealth ?? [],
    baseline: {
      verdict: briefing?.verdict ?? null,
      confidence: briefing?.confidence ?? null,
      oneLiner: briefing?.oneLiner ?? null,
    },
    warnings,
  };
}

// Pretty-print fusion context as compact prompt input.
export function fusionContextToPromptBlock(ctx: FusionContext): string {
  const lines: string[] = [];
  lines.push(`AS OF: ${ctx.asOfET} (ET)`);
  lines.push("");
  lines.push("=== THE DESK'S MARKET READ (S&P 500 index; use this label and these levels only) ===");
  lines.push(alphaMarketText(ctx.market));
  lines.push("");
  lines.push("=== CROSS-ASSET TAPE ===");
  for (const row of ctx.crossAsset) {
    const fmt = (n: number | null) => (n == null ? "?" : (n >= 0 ? "+" : "") + n.toFixed(2) + "%");
    lines.push(`  ${row.symbol.padEnd(4)} last=${row.last ?? "?"} d1=${fmt(row.d1Pct)} w1=${fmt(row.w1Pct)} m1=${fmt(row.m1Pct)}`);
  }
  if (ctx.vix.last != null) lines.push(`  VIX  last=${ctx.vix.last} change=${ctx.vix.changePct == null ? "?" : ctx.vix.changePct.toFixed(2)}%`);
  lines.push("");
  lines.push("=== OPTIONS POSITIONING ===");
  const p = ctx.positioning;
  lines.push(`GEX=${p.gex ?? "?"} | DEX=${p.dex ?? "?"}`);
  if (p.ivRv) lines.push(`IV30=${p.ivRv.iv30 ?? "?"} | RV30=${p.ivRv.rv30 ?? "?"} | spread=${p.ivRv.spread ?? "?"}`);
  if (p.skew) lines.push(`Skew${p.skew.tenorDays != null ? ` at ${p.skew.tenorDays} days` : ""}: put25Δ=${p.skew.put25Delta ?? "?"} call25Δ=${p.skew.call25Delta ?? "?"} RR=${p.skew.riskReversal ?? "?"}`);
  lines.push("");
  lines.push("=== ML MODEL STATE ===");
  lines.push(ctx.mlState.counts ? `${ctx.mlState.counts.graded} of ${ctx.mlState.counts.total} saved calls graded` : "not read");
  lines.push("");
  lines.push(`=== CATALYST TAGS (from news) ===`);
  lines.push(ctx.catalystTags.length ? ctx.catalystTags.join(", ") : "(none extracted)");
  lines.push("");
  lines.push(`=== HISTORICAL ANALOGS (top ${ctx.analogs.length}) ===`);
  for (const a of ctx.analogs) {
    const tags = a.matchedTags.join(",");
    const ret1d = a.spy1d == null ? "?" : (a.spy1d >= 0 ? "+" : "") + a.spy1d.toFixed(1) + "%";
    const ret5d = a.spy5d == null ? "?" : (a.spy5d >= 0 ? "+" : "") + a.spy5d.toFixed(1) + "%";
    const ret20d = a.spy20d == null ? "?" : (a.spy20d >= 0 ? "+" : "") + a.spy20d.toFixed(1) + "%";
    const vix5d = a.vixDelta5d == null ? "?" : (a.vixDelta5d >= 0 ? "+" : "") + a.vixDelta5d.toFixed(1);
    lines.push(`  ${a.date ?? "(pattern)"} score=${a.matchScore.toFixed(2)} [${tags}]`);
    lines.push(`    "${a.catalyst}"`);
    lines.push(`    SPY 1d/5d/20d: ${ret1d} / ${ret5d} / ${ret20d} | VIXΔ5d: ${vix5d}`);
    lines.push(`    LESSON: ${a.lesson}`);
  }
  lines.push("");
  if (ctx.warnings.length) {
    lines.push("=== DATA HEALTH WARNINGS ===");
    ctx.warnings.forEach(w => lines.push(`  - ${w}`));
  }
  return lines.join("\n");
}
