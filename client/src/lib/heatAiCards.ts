// client/src/lib/heatAiCards.ts
//
// The "Copy for AI" cards of Heatseeker's Depth · Skew · Flow card and its live 0DTE tracker, and the figures both the
// cards and the screen use. No React here, so the cards can be checked on their own (tests/quant/heat-ai-cards.test.ts).
//
// Why they live apart from the components: off screen, those two panels keep drawing the reply they last showed
// (hooks/useOnScreen.ts, so a hidden chart is not redrawn every poll). "Copy for AI" sits at the top of the tab, where
// those panels are usually off screen, so its text must not come from the held reply: the components build these cards
// from the newest reply they have (the live query data), and only what is drawn is held.
import type { AiCardContext } from "@shared/aiContext";
import { cleanLines } from "@shared/aiContext";
import { etTimeLabel } from "@shared/etTime";
import { sortRows, type SortState } from "./sortRows";

// ─── Formatters (the same on screen and in the copied text) ──────────────────────────────────────────────────────
export function fmtK(n: number): string {
  if (Math.abs(n) >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (Math.abs(n) >= 1e3) return `${(n / 1e3).toFixed(0)}K`;
  return n.toFixed(0);
}
export function fmtPct(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${(v * 100).toFixed(1)}%`;
}
export function fmtDollars(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return n.toFixed(0);
}
export function fmtMoney(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

// ─── Depth · Skew · Flow ─────────────────────────────────────────────────────────────────────────────────────────
export interface DsfStrike { strike: number; callOI: number; putOI: number; callIV: number | null; putIV: number | null }
export interface DsfHeat { symbol: string; spot: number; dte: number; asOf: number; strikes: DsfStrike[] }
export interface DsfTrackerContract { strike: number; notional: number; classification: "buy" | "sell" | "neutral" }
export interface DsfTracker { asOf: number; contracts: DsfTrackerContract[] }
export type DsfMode = "depth" | "skew" | "flow";
export interface FlowRow { strike: number; buyNotional: number; sellNotionalNeg: number; sellNotional: number; netNotional: number }

/** The tracker's contracts summed by strike (the Flow view's bars). */
export function flowByStrike(tracker: DsfTracker | null | undefined): FlowRow[] {
  if (!tracker?.contracts?.length) return [];
  const byStrike = new Map<number, { buyNotional: number; sellNotional: number; netNotional: number }>();
  for (const c of tracker.contracts) {
    const cur = byStrike.get(c.strike) ?? { buyNotional: 0, sellNotional: 0, netNotional: 0 };
    if (c.classification === "buy") {
      cur.buyNotional += c.notional;
      cur.netNotional += c.notional;
    } else if (c.classification === "sell") {
      cur.sellNotional += c.notional;
      cur.netNotional -= c.notional;
    }
    byStrike.set(c.strike, cur);
  }
  return Array.from(byStrike.entries())
    .map(([strike, f]) => ({ strike, buyNotional: f.buyNotional, sellNotionalNeg: -f.sellNotional, sellNotional: f.sellNotional, netNotional: f.netNotional }))
    .sort((a, b) => a.strike - b.strike);
}

export interface DsfFacts {
  spot: number | null;
  dteLabel: string;
  totalCallOI: number;
  totalPutOI: number;
  /** No rows (feed down, 503, empty chain): "unavailable", never 0 OI or a 0.00 PCR. */
  heatUnavailable: boolean;
  /** Put OI over call OI; null when unavailable or call OI is 0. */
  pcrOI: number | null;
  atmStrike: DsfStrike | null;
  /** Put IV minus call IV at the strike nearest the price, in percentage points. */
  atmSkew: number | null;
  flow: FlowRow[];
  flowNet: number;
}

export function dsfFacts(heat: DsfHeat | null | undefined, tracker: DsfTracker | null | undefined, heatError: boolean): DsfFacts {
  const spot = heat?.spot ?? null;
  const strikes = heat?.strikes ?? [];
  const dteLabel = heat?.dte == null ? "" : heat.dte === 0 ? "0DTE" : `${heat.dte}DTE`;
  const totalCallOI = strikes.reduce((sum, s) => sum + s.callOI, 0);
  const totalPutOI = strikes.reduce((sum, s) => sum + s.putOI, 0);
  const heatUnavailable = heatError || strikes.length === 0;
  const pcrOI = !heatUnavailable && totalCallOI > 0 ? totalPutOI / totalCallOI : null;
  const atmStrike = spot == null || !strikes.length ? null
    : strikes.reduce((near, s) => (Math.abs(s.strike - spot) < Math.abs(near.strike - spot) ? s : near), strikes[0]);
  const atmSkew = atmStrike?.callIV != null && atmStrike?.putIV != null ? (atmStrike.putIV - atmStrike.callIV) * 100 : null;
  const flow = flowByStrike(tracker);
  const flowNet = flow.reduce((sum, f) => sum + f.netNotional, 0);
  return { spot, dteLabel, totalCallOI, totalPutOI, heatUnavailable, pcrOI, atmStrike, atmSkew, flow, flowNet };
}

/** The card's Details lines (also its copied details). */
export function dsfDetailLines(heatUnavailable: boolean): string[] {
  return cleanLines([
    "Depth: open interest by strike — where liquidity lives.",
    "Skew: IV smirk across strikes — put vs call volatility pricing. ATM smirk is put IV minus call IV at the strike nearest the price, in percentage points (pp).",
    "Flow: live at-ask vs at-bid notional, tick-rule classified, from the 0DTE tracker ($SPX nearest expiry). Prints near the ask count as at-ask, near the bid as at-bid; mid prints are excluded from net. Net flow is in dollars as of the last poll.",
    "PCR (OI) is put open interest over call open interest across the strikes shown; unavailable when the chain did not return strikes or call OI is 0.",
    heatUnavailable && "Heatseeker chain unavailable (Schwab did not return strikes). Nothing is shown in place of the data.",
  ]);
}

/** The card's title as drawn. Flow reads /api/odte-tracker, always the $SPX 0DTE chain, whatever ticker the map is on. */
export function dsfShownTitle(mode: DsfMode, heatSymbol: string | null | undefined, symbol: string | null | undefined, dteLabel: string): string {
  return mode === "flow"
    ? "Flow · $SPX 0DTE tracker"
    : `${mode === "depth" ? "Depth" : "Skew"} · ${heatSymbol ?? symbol ?? ""} ${dteLabel}`.replace(/\s+/g, " ").trim();
}

/** The Depth · Skew · Flow card for "Copy for AI", from the newest replies (never the ones held for drawing). */
export function dsfAiCard(a: { heat: DsfHeat | null | undefined; tracker: DsfTracker | null | undefined; heatError: boolean; mode: DsfMode; symbol?: string | null; extraDetails?: string[] }): AiCardContext {
  const f = dsfFacts(a.heat, a.tracker, a.heatError);
  return {
    id: "heat-depth-skew-flow", order: 70, title: `Depth · Skew · Flow (on screen: ${dsfShownTitle(a.mode, a.heat?.symbol, a.symbol, f.dteLabel)})`,
    read: f.heatUnavailable ? "chain unavailable" : `Call OI ${fmtK(f.totalCallOI)}, put OI ${fmtK(f.totalPutOI)}, PCR (OI) ${f.pcrOI == null ? "unavailable" : f.pcrOI.toFixed(2)}.`,
    readAt: a.heat?.asOf ? etTimeLabel(a.heat.asOf) : null,
    states: cleanLines([f.heatUnavailable ? "chain unavailable" : null, a.mode === "flow" && f.flow.length === 0 ? "no classified tick prints yet" : null]),
    figures: [
      { label: "Call OI", value: f.heatUnavailable ? "unavailable" : fmtK(f.totalCallOI) },
      { label: "Put OI", value: f.heatUnavailable ? "unavailable" : fmtK(f.totalPutOI) },
      { label: "PCR (OI)", value: f.pcrOI == null ? "unavailable" : f.pcrOI.toFixed(2) },
      { label: "ATM call IV", value: fmtPct(f.atmStrike?.callIV) },
      { label: "ATM put IV", value: fmtPct(f.atmStrike?.putIV) },
      { label: "ATM smirk (P−C, pp = percentage points)", value: f.atmSkew != null ? `${f.atmSkew.toFixed(2)}pp` : "—" },
      ...(a.tracker ? [{ label: "Net flow, $SPX 0DTE tracker ($, last poll)", value: fmtDollars(f.flowNet) }, { label: "Active strikes, $SPX 0DTE tracker", value: String(f.flow.length) }] : []),
      { label: "Price", value: f.spot != null ? f.spot.toFixed(2) : "—" },
    ],
    details: [...dsfDetailLines(f.heatUnavailable), ...(a.extraDetails ?? [])],
  };
}

// ─── Live 0DTE tracker ───────────────────────────────────────────────────────────────────────────────────────────
export interface TrackerRowLite {
  key: string; strike: number; side: "call" | "put"; bid: number | null; ask: number | null; last: number | null;
  volume: number; deltaVol: number; openInterest: number; notional: number; classification: "buy" | "sell" | "neutral"; distance: number;
}
export interface TrackerSnapshotLite {
  asOf: number; symbol: string; spot: number; expiry: string | null; dte: number;
  contracts: TrackerRowLite[];
  tracked: Array<{ contractKey: string; status: "active" | "exited" }>;
}
export type TrackerSide = "all" | "call" | "put";
export type TrackerSortKey = "strike" | "side" | "bid" | "ask" | "last" | "volume" | "deltaVol" | "openInterest" | "notional";

/** The flag size: sizeMultiple contracts at the average last price (x100), at least $5K. */
export function trackerMinNotional(contracts: Array<{ last: number | null }>, sizeMultiple: number): number {
  const xs = contracts.map((c) => c.last ?? 0).filter((x) => x > 0);
  const avgLast = xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 1;
  return Math.max(5_000, Math.round(sizeMultiple * avgLast * 100));
}

/** The table's rows in the table's order: the side filter, then the chosen sort, else nearest the price first. */
export function trackerShownRows<R extends TrackerRowLite>(contracts: R[], side: TrackerSide, sort: SortState<TrackerSortKey>): R[] {
  let rows = contracts;
  if (side !== "all") rows = rows.filter((r) => r.side === side);
  if (sort.key == null) return [...rows].sort((a, b) => a.distance - b.distance || (a.side === "call" ? -1 : 1));
  return sortRows(rows, sort, (r, k) => r[k as keyof R]);
}

/** The card's Details lines (the method), with the flag size in force. */
export function trackerDetailLines(minNotional: number, sizeMultiple: number): string[] {
  return [
    `ATM ±20 strikes · last-print side per snapshot delta (last vs mid, tick fallback; not trade-by-trade) · flagged on the ask side when notional ≥ ${fmtMoney(minNotional)} (${sizeMultiple} contracts at the average last price, at least $5K).`,
    "Arm starts tracking a contract from its ask (else its last); the tracked P/L is per contract at the live bid, before fees. Exit inferred: the tracker marks a tracked contract exited when its volume fades below half its post-arm average while its last is under its last price at arm (not the ask used as the P/L entry), or a bid-side print reaches the flag size; an inference from snapshots, not an observed exit.",
  ];
}

/** The tracker card for "Copy for AI", from the newest snapshot (never the one held for drawing). */
export function trackerAiCard(data: TrackerSnapshotLite, o: { sizeMultiple: number; side: TrackerSide; sort: SortState<TrackerSortKey>; extraDetails?: string[] }): AiCardContext {
  const minNotional = trackerMinNotional(data.contracts, o.sizeMultiple);
  const shown = trackerShownRows(data.contracts, o.side, o.sort);
  const armed = data.tracked.filter((t) => t.status === "active").length;
  const buyCount = data.contracts.filter((c) => c.classification === "buy" && c.notional >= minNotional).length;
  return {
    id: "heat-tracker", order: 75, title: `Live 0DTE tracker · ${data.symbol} · ${data.dte}DTE · exp ${data.expiry ?? "—"}`,
    read: `${data.contracts.length} contracts tracked near the price; ${buyCount} at the ask at or over the flag size (${fmtMoney(minNotional)} notional); ${armed} armed.`,
    readAt: etTimeLabel(data.asOf),
    figures: [
      { label: "Price", value: data.spot.toFixed(2) },
      ...shown.slice(0, 40).map((r) => ({ label: `${r.strike.toFixed(0)}${r.side === "call" ? "C" : "P"}`, value: `bid ${r.bid?.toFixed(2) ?? "—"} ask ${r.ask?.toFixed(2) ?? "—"} last ${r.last?.toFixed(2) ?? "—"} · vol ${r.volume} (Δ ${r.deltaVol}) · OI ${r.openInterest} · notional ${fmtMoney(r.notional)} · ${r.classification === "buy" ? "at ask" : r.classification === "sell" ? "at bid" : "between"}` })),
    ],
    details: [...trackerDetailLines(minNotional, o.sizeMultiple), ...(o.extraDetails ?? [])],
  };
}
