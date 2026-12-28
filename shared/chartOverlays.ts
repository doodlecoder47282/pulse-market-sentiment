// shared/chartOverlays.ts
//
// The price chart's overlays (HMDI-4, docs/HMDI_FRAMEWORK.md section 2, "Chart with overlays" and "Dark pool"): what
// is drawn on the Chart tab's chart and on the Workspace's price chart panels, and every word said about it. Pure, so
// the screens and the tests share one copy.
//
//   Whale alerts   The whale alerts the terminal already keeps (server/whalePersistence.ts, read through
//                  /api/active-flow) placed at the time each fired: "$5.5M call flow, whale alert". An alert's premium is
//                  the contract's traded premium for the day when it fired (server/flowAlertEngine.ts: the premium before
//                  the first scan at its mid plus every attributed increment since), so one marker is many trades added
//                  up: never called a print, a sweep or a block. Calls in the call token (blue), puts in the put token
//                  (amber). At most FLOW_MARKER_CAP are drawn, the largest by premium; the rule and its n are in Details.
//   Off-exchange   Horizontal lines, each labelled by its source: "FINRA off-exchange (inferred)" (FINRA's free daily
//                  files, shared/activeFlow.ts darkPoolLevels: no prices, so inferred) and "Schwab sampled off-exchange"
//                  (the last trade Schwab names in each quote read, shared/offExchange.ts: a sample). Neither is a print
//                  feed, and nothing here calls a level a print.
//
// House words: no buy, sell, take, will, target or bias. Every count with its n. Full dates with the year, Eastern times.
import { whaleLabel } from "./flowRead";
import { compactUsd, darkBasisLine, levelDays, price2, strikeLabel, type DarkPoolView, type OptType } from "./activeFlow";
import { fullDate } from "./fullDate";
import { etDate } from "./exchangeCalendar";
import { etTimeLabel } from "./etTime";
import { OFF_EXCHANGE_MIN_PRINTS, type OffExchangeLevels } from "./offExchange";

// ── The toggles ─────────────────────────────────────────────────────────────────────────────────────────────────

export type OverlayKey = "flow" | "finra" | "schwab";
export const OVERLAY_KEYS: readonly OverlayKey[] = ["flow", "finra", "schwab"];
/** The name each overlay is shown and labelled by. */
export const OVERLAY_NAMES: Readonly<Record<OverlayKey, string>> = {
  flow: "Whale alerts",
  // The basis said with confidence (owner review, Dec 20, 2026, R-C2): what was measured; the days are in each note.
  finra: "FINRA off-exchange volume",
  schwab: "Schwab off-exchange trades",
};
export type OverlayPrefs = Record<OverlayKey, boolean>;
export const DEFAULT_OVERLAY_PREFS: Readonly<OverlayPrefs> = { flow: true, finra: true, schwab: true };
/** Where the toggles are kept (per browser; a read or write that throws keeps the defaults). */
export const OVERLAY_PREFS_KEY = "batcave:chart-overlays";

/** Saved toggles from their stored text; anything unreadable or missing takes the default. */
export function parseOverlayPrefs(raw: string | null | undefined): OverlayPrefs {
  const out: OverlayPrefs = { ...DEFAULT_OVERLAY_PREFS };
  if (!raw) return out;
  try {
    const j = JSON.parse(raw);
    if (j && typeof j === "object") for (const k of OVERLAY_KEYS) if (typeof j[k] === "boolean") out[k] = j[k];
  } catch { /* defaults */ }
  return out;
}

// ── Large prints (flow markers) ─────────────────────────────────────────────────────────────────────────────────

/** At most this many flow markers on one chart: the largest by premium among the alerts in the chart's window. */
export const FLOW_MARKER_CAP = 6;
/** Plot width (px) under which marker labels take their short form ("$5.5M call"). */
export const LABEL_SHORT_BELOW = 560;

export interface FlowAlertIn {
  id: string | number;
  occ?: string | null;
  type: OptType;
  strike: number;
  /** YYYY-MM-DD */
  expiry: string;
  /** When the alert fired, epoch ms. */
  detectedAt: number;
  /** The contract's day premium when it fired (an estimate at observed prices). */
  premium: number;
}

export interface FlowMarker {
  key: string;
  /** The candle it sits on, epoch seconds (the chart's time). */
  t: number;
  detectedAt: number;
  type: OptType;
  strike: number;
  expiry: string;
  premium: number;
  occ: string | null;
  label: { wide: string; short: string; key: string };
}

export interface FlowMarkerSelection {
  shown: FlowMarker[];
  /** Alerts read whose time falls inside a candle of this chart. */
  inWindow: number;
  /** Every alert read (the window of the alert record, not of the chart). */
  total: number;
  cap: number;
  /** The server's read hit its cap: only the newest `total` alerts were read. */
  capped: boolean;
  /** Every alert in this chart's window was read: true unless the read was capped and its oldest alert is inside the window. */
  complete: boolean;
}

/**
 * The span of one candle in seconds: the smallest gap between two neighbouring candles (overnight and weekend gaps
 * are larger, so the smallest is the bar size). One candle alone: 5 minutes.
 */
export function candleSpan(timesSec: readonly number[]): number {
  let span = Infinity;
  for (let i = 1; i < timesSec.length; i++) { const d = timesSec[i] - timesSec[i - 1]; if (d > 0 && d < span) span = d; }
  return Number.isFinite(span) ? span : 300;
}

/**
 * The candle a moment falls in: the last candle that starts at or before it, when the moment is before that candle
 * ends (start + span). A moment between sessions or outside the chart belongs to no candle: null, never pulled onto
 * an edge candle. `timesSec` ascending.
 */
export function candleAt(ms: number, timesSec: readonly number[], span: number): number | null {
  if (!Number.isFinite(ms) || !timesSec.length) return null;
  const s = ms / 1000;
  let lo = 0, hi = timesSec.length - 1, idx = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (timesSec[mid] <= s) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
  if (idx < 0) return null;
  return s < timesSec[idx] + span ? timesSec[idx] : null;
}

/**
 * "$2.6M 710P Dec 14, whale alert" on a wide chart, "$2.6M 710P Dec 14" on a phone (the switch names the kind), drawn
 * in the contract's colour (blue call, amber put). The premium is the day's traded premium on the contract, many
 * trades, never one print. Without a strike or expiry: "$5.5M call flow".
 */
export function flowMarkerLabel(type: OptType, premium: number, strike?: number | null, expiry?: string | null): { wide: string; short: string } {
  const short = strike != null && Number.isFinite(strike) && expiry && /^\d{4}-\d{2}-\d{2}/.test(expiry)
    ? whaleLabel(compactUsd(premium), type, strike, expiry)
    : `${compactUsd(premium)} ${type === "C" ? "call" : "put"} flow`;
  return { wide: `${short}, whale alert`, short };
}

/**
 * The markers a chart draws: the alerts whose time falls in one of its candles, the FLOW_MARKER_CAP largest by
 * premium (ties: the later first), each on its candle. The rest are counted, not drawn.
 */
export function selectFlowMarkers(alerts: readonly FlowAlertIn[], candleTimesSec: readonly number[], cap: number = FLOW_MARKER_CAP, opts: { capped?: boolean } = {}): FlowMarkerSelection {
  const times = [...new Set(candleTimesSec.filter((t) => Number.isFinite(t)))].sort((a, b) => a - b);
  const span = candleSpan(times);
  const placed: FlowMarker[] = [];
  const seen = new Set<string>();
  for (const a of alerts) {
    if (!a || !Number.isFinite(a.premium) || a.premium <= 0 || (a.type !== "C" && a.type !== "P")) continue;
    const key = `flow:${a.id}:${a.detectedAt}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const t = candleAt(a.detectedAt, times, span);
    if (t == null) continue;
    const l = flowMarkerLabel(a.type, a.premium, a.strike, a.expiry);
    placed.push({ key, t, detectedAt: a.detectedAt, type: a.type, strike: a.strike, expiry: a.expiry, premium: a.premium, occ: a.occ ?? null, label: { ...l, key } });
  }
  const top = [...placed].sort((x, y) => y.premium - x.premium || y.detectedAt - x.detectedAt).slice(0, Math.max(0, cap));
  top.sort((x, y) => x.detectedAt - y.detectedAt);
  // A capped read holds only the newest alerts: the chart's window is complete only when the oldest alert read is
  // older than the window's first candle (nothing in the window was cut off).
  const capped = !!opts.capped;
  const read = alerts.filter((a) => a && Number.isFinite(a.detectedAt)).map((a) => a.detectedAt);
  const oldest = read.length ? Math.min(...read) : null;
  const complete = !capped || (times.length > 0 && oldest != null && oldest <= times[0] * 1000);
  return { shown: top, inWindow: placed.length, total: alerts.length, cap, capped, complete };
}

/** The rule with its n, for Details and Copy for AI. A capped read says "at least" and never claims the largest overall. */
export function flowMarkerRule(sel: FlowMarkerSelection, windowDays: number): string {
  const hidden = sel.inWindow - sel.shown.length;
  const record = sel.capped ? `at least ${sel.total} in the alert record's last ${windowDays} days (newest ${sel.total} read)` : `${sel.total} in the alert record's last ${windowDays} days`;
  const which = sel.complete
    ? `the ${sel.cap} largest by premium of the whale alerts whose time falls in a candle of this chart (n=${sel.inWindow} in this chart's window, ${record})`
    : `the ${sel.cap} largest by premium among the alerts read whose time falls in a candle of this chart (n=${sel.inWindow} read in this chart's window, ${record}); older alerts in this window were not read, so a larger one may not be drawn`;
  return `Whale alerts: ${which}${hidden > 0 ? `; ${hidden} smaller not drawn` : ""}. Each marker sits on the candle its alert fired in; markers on one candle, or close together, are stacked.`;
}

/** What one marker is, for Details: "$4.3M call flow, whale alert: 600C expiring Dec 19, 2026, whale alert at Dec 12, 2026, 2:31 PM ET". */
export function flowMarkerLine(m: FlowMarker): string {
  // Details carry every date with its year: the chart label's "Dec 14" is written out here as "Dec 14, 2026".
  return `${flowMarkerLabel(m.type, m.premium).wide}: ${strikeLabel(m.type, m.strike)} expiring ${fullDate(m.expiry)}, whale alert at ${fullDate(etDate(m.detectedAt))}, ${etTimeLabel(m.detectedAt)}`;
}

/** What the markers are and are not, for Details. */
export const FLOW_MARKER_HOW = "A whale alert marker is one alert from the terminal's own record (the whale scan of Schwab option chains). Its premium is the contract's traded premium for the day when the alert fired, an estimate at observed prices: many trades added up, not one print. Schwab's chain carries no single trades, and nothing here detects a sweep or a block. Blue is a call, amber a put; the label names the contract (strike, type, expiry month and day; the year is the chart's). The marker's height on the chart is the candle's, not the option's price.";

// ── Off-exchange levels ─────────────────────────────────────────────────────────────────────────────────────────

export type LevelSource = "finra" | "schwab";
export interface LevelLine { key: string; source: LevelSource; price: number; label: string; note: string }

/** "FINRA off-exchange volume 512.30" / "Schwab off-exchange trades 512.30". */
export const levelLabel = (source: LevelSource, price: number) => `${OVERLAY_NAMES[source]} ${price2(price)}`;

export type SourceStateKind = "drawn" | "none" | "not_read" | "too_few" | "not_applicable" | "reading" | "not_scanned";
/** One overlay's state: a short chip for the toggle face, a sentence for Details. */
export interface SourceState { kind: SourceStateKind; chip: string | null; text: string }

/** The Schwab sampled view as /api/offexchange/levels sends it (server/offExchangeStore.ts). */
export interface OffExchangeViewLike extends OffExchangeLevels { state: "ok" | "unavailable"; reason: string | null; windowDays: number }

/** FINRA's levels as lines, and the source's state. `d` absent: not answered yet (reading) or failed (`failed`). */
export function finraLines(d: DarkPoolView | null | undefined, opts: { failed?: boolean } = {}): { lines: LevelLine[]; state: SourceState } {
  const name = OVERLAY_NAMES.finra;
  if (!d) return opts.failed ? { lines: [], state: { kind: "not_read", chip: "not read", text: `${name}: not read (the request to this server failed).` } } : { lines: [], state: { kind: "reading", chip: "reading", text: `${name}: reading.` } };
  if (d.state === "not_applicable") return { lines: [], state: { kind: "not_applicable", chip: "not for an index", text: `${name}: not drawn; an index has no share volume.` } };
  if (d.state === "not_read") return { lines: [], state: { kind: "not_read", chip: "not read", text: `${name}: not read (${d.reason ?? "no reason given"}).` } };
  const through = d.through ? fullDate(d.through) : "n/a";
  if (d.state === "none" || !d.levels.length) return { lines: [], state: { kind: "none", chip: "none", text: `${name}: none; FINRA's daily files list no off-exchange volume for this ticker in the last ${d.windowDays} days (through ${through}).` } };
  const lines = d.levels.map((l, i): LevelLine => ({
    key: `finra:${i}:${l.price}`, source: "finra", price: l.price, label: levelLabel("finra", l.price),
    note: `${levelLabel("finra", l.price)}: ${compactUsd(l.dollars)} of off-exchange volume (${l.shares.toLocaleString("en-US")} shares) on ${l.days.length} day${l.days.length === 1 ? "" : "s"} (n=${l.days.length}): ${levelDays(l)}; worked out from FINRA's daily volume and Schwab's daily bars, not from trade prices (inferred).`,
  }));
  const lagged = d.state === "lagged";
  const basis = darkBasisLine(d);
  return { lines, state: { kind: "drawn", chip: lagged ? "lagged" : null, text: `${name}: ${lines.length} level${lines.length === 1 ? "" : "s"} from ${basis ? basis.replace(/^FINRA off-exchange volume, /, "") : `FINRA's daily files through ${through}, ${d.daysUsed} sessions`}${lagged && d.expected ? `; ${fullDate(d.expected)} should be posted by now` : ""}.` } };
}

/** Schwab's sampled levels as lines (only from OFF_EXCHANGE_MIN_PRINTS sampled off-exchange trades up), and the state. */
export function schwabLines(v: OffExchangeViewLike | null | undefined, opts: { failed?: boolean } = {}): { lines: LevelLine[]; state: SourceState } {
  const name = OVERLAY_NAMES.schwab;
  if (!v) return opts.failed ? { lines: [], state: { kind: "not_read", chip: "not read", text: `${name}: not read (the request to this server failed).` } } : { lines: [], state: { kind: "reading", chip: "reading", text: `${name}: reading.` } };
  if (v.state !== "ok") return { lines: [], state: { kind: "not_read", chip: "not read", text: `${name}: not read (${v.reason ?? "no reason given"}).` } };
  const n = v.sample.offExchangePrints;
  if (n === 0 || !v.levels.length) return { lines: [], state: { kind: "none", chip: "none", text: `${name}: none; no sampled trade for this ticker carried a FINRA facility code in the last ${v.windowDays} days (n=${v.sample.prints.toLocaleString("en-US")} trades sampled).` } };
  if (n < OFF_EXCHANGE_MIN_PRINTS) return { lines: [], state: { kind: "too_few", chip: "too few", text: `${name}: not drawn; ${n} sampled off-exchange trade${n === 1 ? "" : "s"} (n=${n}) is under the ${OFF_EXCHANGE_MIN_PRINTS} needed to call a level.` } };
  const lines = v.levels.map((l, i): LevelLine => ({
    key: `schwab:${i}:${l.price}`, source: "schwab", price: l.price, label: levelLabel("schwab", l.price),
    note: `${levelLabel("schwab", l.price)}: ${compactUsd(l.notional)} over ${l.trades.toLocaleString("en-US")} sampled trade${l.trades === 1 ? "" : "s"} (n=${l.trades}), ${l.shares.toLocaleString("en-US")} shares; a sample of the tape, one trade per quote read.`,
  }));
  return { lines, state: { kind: "drawn", chip: null, text: `${name}: ${lines.length} level${lines.length === 1 ? "" : "s"} from ${n.toLocaleString("en-US")} off-exchange trades (n=${n}) on ${v.sample.days} day${v.sample.days === 1 ? "" : "s"}, of ${v.sample.prints.toLocaleString("en-US")} trades the desk read in Schwab quotes over the last ${v.windowDays} days.` } };
}

/** What the lines are and are not, for Details. */
export const LEVEL_HOW = [
  "FINRA off-exchange volume: FINRA's free daily files give each day's off-exchange share volume (dark pools and wholesalers together) and no prices; each level is the dollar-weighted typical price of the heaviest off-exchange days, from Schwab's daily bars. Inferred, never a trade's price.",
  "Schwab off-exchange trades: the last trade Schwab names in each quote the desk reads, kept when its venue is a FINRA reporting facility, added up by price. A sample (one trade per read, most trades never seen), not a print feed.",
  "A level outside the chart's price range is not drawn and is listed here. The lines do not say who traded or why, and are not a forecast.",
];

// ── Layout (pure: the chart measures, these place) ──────────────────────────────────────────────────────────────

export interface Box { key: string; x: number; y: number; w: number; h: number }
const hits = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }, gap = 0) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** A level as the key under a phone's chart lists it. */
export interface KeyLevel { price: number; name: string; color: string; dash: "price" | "finra" | "schwab" }
export interface KeyRow { price: string; names: string; marks: Array<{ color: string; dash: KeyLevel["dash"] }> }

/** The key's rows, highest price first; levels at one price (as shown, to the cent) share a row. */
export function levelKey(levels: readonly KeyLevel[]): KeyRow[] {
  const rows = new Map<string, KeyRow>();
  for (const l of [...levels].sort((a, b) => b.price - a.price)) {
    const price = l.price.toLocaleString("en-US", { maximumFractionDigits: 2 });
    const row = rows.get(price) ?? { price, names: "", marks: [] };
    if (!row.names.split(" · ").includes(l.name)) row.names = row.names ? `${row.names} · ${l.name}` : l.name;
    if (!row.marks.some((m) => m.color === l.color && m.dash === l.dash)) row.marks.push({ color: l.color, dash: l.dash });
    rows.set(price, row);
  }
  return [...rows.values()];
}

/**
 * Room on the price scale so no level's price tag is cut by the plot's edge. A level whose tag the edge would cut joins
 * the scale's range (one further out stays off the plot, whole); `above` is the px the tags at the top still need when
 * they stack: tags that would touch are pushed apart, away from the middle. `tags`: every other tag's price (the last).
 */
export function levelTagRoom(
  levels: readonly number[], tags: readonly number[], lo: number, hi: number, paneH: number,
  m: { top: number; bottom: number }, tagH = 18,
): { min: number; max: number; above: number } {
  const inner = 1 - m.top - m.bottom, half = (tagH / 2 + 3) / Math.max(1, paneH * inner);
  let min = lo, max = hi;
  for (const p of [...levels].filter((x) => x > hi).sort((a, b) => a - b)) if (p - max <= (max - min) * (m.top / inner + half)) max = p;
  for (const p of [...levels].filter((x) => x < lo).sort((a, b) => b - a)) {
    const out = (min - p) / (max - min || 1), edge = m.bottom / inner;
    if (out >= edge - half && out <= edge + half) min = p;
  }
  // The room asked for makes the scale smaller, which brings the tags closer: worked out again until it holds.
  let above = 0;
  for (let k = 0; k < 40; k++) {
    const px = (p: number) => paneH * m.top + above + ((max - p) / (max - min || 1)) * (paneH * inner - above);
    let y = Infinity;
    for (const v of [...levels, ...tags].map(px).filter((v) => v >= 0 && v <= paneH / 2).sort((a, b) => b - a)) y = Math.min(v, y - tagH);
    const more = Number.isFinite(y) ? Math.ceil(tagH / 2 + 2 - y) : 0;
    if (more <= 0) break;
    above = Math.min(above + more, paneH * inner * 0.7);
  }
  return { min, max, above };
}

/**
 * Markers stacked by collision, as the insider markers are: in order across the chart, each starts `pad` px above
 * its bar's high (`edge`, px) and is pushed further up past any marker already placed, or any obstacle (another
 * layer's markers), that it would touch (|dx| and |dy| both under r1 + r2 + 1). `extent` is how far it reaches past
 * the bar, for the price scale's margin.
 */
export function stackMarkers(
  cands: ReadonlyArray<{ key: string; x: number; edge: number; r: number }>,
  obstacles: ReadonlyArray<{ x: number; y: number; r: number }> = [],
  pad = 6,
): Array<{ key: string; x: number; y: number; r: number; extent: number }> {
  const out: Array<{ key: string; x: number; y: number; r: number; extent: number }> = [];
  const sorted = [...cands].sort((a, b) => a.x - b.x || a.key.localeCompare(b.key));
  for (const c of sorted) {
    let y = c.edge - pad - c.r;
    for (let guard = 0; guard < 64; guard++) {
      const hit = [...out, ...obstacles].find((o) => Math.abs(o.x - c.x) < o.r + c.r + 1 && Math.abs(o.y - y) < o.r + c.r + 1);
      if (!hit) break;
      y = Math.min(y, hit.y - (hit.r + c.r + 1));
    }
    out.push({ key: c.key, x: c.x, y, r: c.r, extent: c.edge - (y - c.r) });
  }
  return out;
}

/**
 * Level labels at the pane's left edge, each centred on its line, inside the pane (never over the price scale or
 * the time axis): one that would touch a placed label or a reserved box steps away from its line a label height at a
 * time, down then up, up to `maxSteps`; one with no free spot is dropped (the page lists it in Details). Lines off the
 * pane (y outside 0..height) are not labelled and are reported as off chart.
 */
export function placeLevelLabels(
  items: ReadonlyArray<{ key: string; y: number; w: number; h: number }>,
  pane: { width: number; height: number },
  blocks: ReadonlyArray<{ x: number; y: number; w: number; h: number }> = [],
  opts: { x?: number; gap?: number; maxSteps?: number } = {},
): { placed: Box[]; dropped: string[]; offChart: string[] } {
  const x0 = opts.x ?? 4, gap = opts.gap ?? 2, maxSteps = opts.maxSteps ?? 3;
  const placed: Box[] = [], dropped: string[] = [], offChart: string[] = [];
  for (const it of [...items].sort((a, b) => a.y - b.y)) {
    if (!(it.y >= 0 && it.y <= pane.height)) { offChart.push(it.key); continue; }
    const w = Math.ceil(Math.min(it.w, Math.max(0, pane.width - x0))), h = Math.ceil(it.h);
    let done: Box | null = null;
    for (let step = 0; step <= maxSteps && !done; step++) {
      for (const dir of step === 0 ? [0] : [1, -1]) {
        const b: Box = { key: it.key, x: x0, y: Math.round(it.y - h / 2 + dir * step * (h + gap)), w, h };
        if (b.y < 0 || b.y + b.h > pane.height || b.x + b.w > pane.width) continue;
        if (placed.some((p) => hits(b, p, gap)) || blocks.some((p) => hits(b, p, gap))) continue;
        done = b;
        break;
      }
    }
    if (done) placed.push(done); else dropped.push(it.key);
  }
  return { placed, dropped, offChart };
}

// ── New whale alerts between Active Flow reads (owner review, Dec 20, 2026, R-W11) ───────────────────────────────
// The check asked: "do whale alerts reach the chart within a minute of detection?" Traced through the code as it
// stood: the scanner reads SPX, QQQ and SPY every 30 seconds and each other name on its list every 2 minutes
// (server/flowAlertEngine.ts EVAL_INTERVAL_MS and the watch-list halves); a hit is written to the alert record in the
// same scan (whaleFollowThrough.ts registerWhale); the server holds an Active Flow reply for 20 seconds
// (server/activeFlow.ts HOLD_MS) and a chart asks for it every 60 seconds while the session is open
// (ActiveFlowSection.tsx useActiveFlow). So a marker could be 80 seconds behind the scan that flagged it: not within
// a minute. Asking for Active Flow more often would cost a Schwab price-history request each time, so a chart with
// the markers on also asks a light route, GET /api/whales/since (the alert record only: no Schwab, no FINRA request),
// every WHALE_SINCE_POLL_MS while the session is open, and draws what is new. From the flagging scan a marker is
// then at most one such poll behind. Pinned by tests/quant/workspace-review.test.ts against those constants.

/** How often a chart with whale markers on asks for alerts newer than its last Active Flow read (session open only). */
export const WHALE_SINCE_POLL_MS = 15_000;
/** The light read looks back at most this far (an Active Flow read is never older than its own 60-second poll). */
export const WHALE_SINCE_MAX_ROWS = 50;

export interface WhaleSinceReply { symbol: string; asOfMs: number; afterMs: number; state: "ok" | "not_read"; alerts: FlowAlertIn[] }

/** The alert record's rows newer than `afterMs`, as the chart's markers read them, oldest first. */
export function alertsSince(rows: ReadonlyArray<{ id: string | number; occ?: string | null; type: string; strike: number; expiration: string; detectedAt: number; premium: number }>, afterMs: number): FlowAlertIn[] {
  const after = Number.isFinite(afterMs) ? afterMs : 0;
  return rows
    .filter((r) => r && Number.isFinite(r.detectedAt) && r.detectedAt > after && (r.type === "C" || r.type === "P") && Number.isFinite(r.premium) && r.premium > 0)
    .map((r) => ({ id: r.id, occ: r.occ ?? null, type: r.type as OptType, strike: r.strike, expiry: r.expiration, detectedAt: r.detectedAt, premium: r.premium }))
    .sort((a, b) => a.detectedAt - b.detectedAt);
}

/** The Active Flow read's alerts with the newer ones from the light read after them, each alert once (by id and time). */
export function mergeFlowAlerts(base: readonly FlowAlertIn[], newer: readonly FlowAlertIn[] | null | undefined): FlowAlertIn[] {
  if (!newer || !newer.length) return base.slice();
  const seen = new Set(base.map((a) => `${a.id}:${a.detectedAt}`));
  const out = base.slice();
  for (const a of newer) { const k = `${a.id}:${a.detectedAt}`; if (!seen.has(k)) { seen.add(k); out.push(a); } }
  return out;
}

/** The time a chart asks for alerts after: its Active Flow read's newest alert, else a minute before that read. */
export function sinceCursor(base: readonly FlowAlertIn[], readAtMs: number): number {
  const newest = base.reduce((m, a) => (Number.isFinite(a.detectedAt) && a.detectedAt > m ? a.detectedAt : m), 0);
  return Math.max(newest, readAtMs - 60_000);
}

export const WHALE_MARKER_DELAY = "Whale alert markers: the scanner reads SPX, QQQ and SPY every 30 seconds and its other names every 2 minutes. While the session is open this chart asks for new alerts every 15 seconds, so a marker is drawn within about 15 seconds of the scan that flags it. Traced in code; not measured on the live site.";
