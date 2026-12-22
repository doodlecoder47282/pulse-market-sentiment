// shared/flowSummary.ts
//
// The Flow summary panel's composer (owner review, Dec 20, 2026, R-W9: "a map of flow: where to find it, which kinds,
// grouped into one summary for the ticker in view"). Six kinds of flow the terminal already reads for a ticker, each
// with a count, its dollars, which side holds more premium where the kind has sides, and the panel that shows it.
// Pure: no I/O, no clock. Nothing here is a score or a forecast: a kind that was not read says "not read", never 0.
import type { ActiveFlowResponse } from "./activeFlow";
import type { BigOrdersResponse } from "./bigOrders";
import type { NetPremiumResponse } from "./netPremium";

export type FlowKind = "alerts" | "whales" | "big" | "structures" | "net" | "dark";
export type FlowRowState = "ok" | "none" | "not_read" | "loading" | "not_applicable";
export type FlowSide = "calls" | "puts" | "even";

export interface FlowSummaryRow {
  kind: FlowKind;
  /** The kind's plain name on the face. */
  name: string;
  state: FlowRowState;
  /** The count on the face ("8"); "none" when read and empty; "not read" when it was not. */
  figure: string;
  /** Dollars or the call and put split, short ("calls $9.1M · puts $5.4M"); empty when there is nothing to add. */
  note: string;
  /** The note as the tile draws it: at most two short lines ("calls $9.1M", "puts $5.4M"), so every tile is one height. */
  noteLines: string[];
  /** Which side holds more premium; null for a kind without sides or without a read. */
  side: FlowSide | null;
  /** Call and put dollars behind `side` (null when the kind has no sides). */
  calls: number | null;
  puts: number | null;
  /** n behind the figure (rows counted). */
  n: number;
  /** One sentence for Details and Copy for AI. */
  detail: string;
  /** Where to look: the panel that shows the kind, and the section inside Active flow when it has one. */
  panelKey: string;
  panelTitle: string;
  /** A test id of the section inside the Active flow panel that holds this kind (null: the panel itself). */
  section: string | null;
}

export interface FlowSummary {
  symbol: string;
  rows: FlowSummaryRow[];
  /** The closing line: how many of the kinds with sides hold more call premium, or more put premium. */
  closing: string;
  /** Kinds read with a side, and how many of them hold more call or put premium. */
  sided: number;
  callKinds: number;
  putKinds: number;
}

/** What the panel hands in: each reply as read, `undefined` while its request is in flight, `null` when it failed. */
export interface FlowSummaryInput {
  symbol: string;
  active: ActiveFlowResponse | null | undefined;
  big: BigOrdersResponse | null | undefined;
  net: NetPremiumResponse | null | undefined;
}

export const FLOW_KIND_NAMES: Readonly<Record<FlowKind, string>> = {
  alerts: "Whale alerts", whales: "Whales open", big: "Big orders", structures: "Structures", net: "Net premium", dark: "Off-exchange",
};
/** The panel that shows each kind and, on a board holding Active flow, the section inside it. */
export const FLOW_KIND_PANEL: Readonly<Record<FlowKind, { key: string; title: string; section: string | null; alt: string | null }>> = {
  alerts: { key: "chart-active-flow", title: "Active flow", section: "flow-alerts-card", alt: null },
  whales: { key: "chart-active-flow", title: "Active flow", section: "flow-whales-card", alt: null },
  big: { key: "flow-big-orders", title: "Big orders", section: "flow-big-orders-card", alt: "chart-active-flow" },
  structures: { key: "flow-structures", title: "Structures", section: "flow-structures-card", alt: "chart-active-flow" },
  net: { key: "net-premium", title: "Net premium", section: null, alt: null },
  dark: { key: "off-exchange", title: "Off-exchange levels", section: "flow-dark-card", alt: "chart-active-flow" },
};
export const FLOW_KINDS: readonly FlowKind[] = ["alerts", "whales", "big", "structures", "net", "dark"];

/** Two sides within this share of the larger one are called even. */
export const EVEN_WITHIN = 0.1;

export function usd(n: number): string {
  const a = Math.abs(n), s = n < 0 ? "-" : "";
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${s}$${Math.round(a / 1e3)}K`;
  return `${s}$${Math.round(a)}`;
}

/** The side holding more dollars; even when the two are within EVEN_WITHIN of the larger; null when both are 0. */
export function largerSide(calls: number, puts: number): FlowSide | null {
  const c = Math.abs(calls), p = Math.abs(puts), top = Math.max(c, p);
  if (!(top > 0)) return null;
  if (Math.abs(c - p) <= EVEN_WITHIN * top) return "even";
  return c > p ? "calls" : "puts";
}

/** For two signed net figures (net premium): the higher one; even when they are within EVEN_WITHIN of the larger size. */
export function higherNet(netCall: number, netPut: number): FlowSide | null {
  const top = Math.max(Math.abs(netCall), Math.abs(netPut));
  if (!(top > 0)) return null;
  if (Math.abs(netCall - netPut) <= EVEN_WITHIN * top) return "even";
  return netCall > netPut ? "calls" : "puts";
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const split = (calls: number, puts: number) => `calls ${usd(calls)} · puts ${usd(puts)}`;

function row(kind: FlowKind, state: FlowRowState, figure: string, note: string, detail: string, n = 0, calls: number | null = null, puts: number | null = null, signed = false): FlowSummaryRow {
  const p = FLOW_KIND_PANEL[kind];
  const side = state === "ok" && calls != null && puts != null ? (signed ? higherNet(calls, puts) : largerSide(calls, puts)) : null;
  return { kind, name: FLOW_KIND_NAMES[kind], state, figure, note, noteLines: note ? note.split(" · ").slice(0, 2) : [], side, calls, puts, n, detail, panelKey: p.key, panelTitle: p.title, section: p.section };
}
const loading = (kind: FlowKind) => row(kind, "loading", "reading", "", `${FLOW_KIND_NAMES[kind]}: the request has not answered yet.`);
const notRead = (kind: FlowKind, why: string | null | undefined) => row(kind, "not_read", "not read", "", `${FLOW_KIND_NAMES[kind]}: not read${why ? ` (${why})` : ""}.`);

function sumSides(list: ReadonlyArray<{ type: "C" | "P"; premium: number }>): { calls: number; puts: number } {
  let calls = 0, puts = 0;
  for (const x of list) { const v = Number.isFinite(x.premium) ? x.premium : 0; if (x.type === "C") calls += v; else puts += v; }
  return { calls, puts };
}

/** The six rows and the closing line. */
export function flowSummary(input: FlowSummaryInput): FlowSummary {
  const { symbol, active: a, big: b, net: np } = input;
  const rows: FlowSummaryRow[] = [];
  const days = a?.windowDays ?? 7;

  // Whale alerts and whales still open (the whale alert record, /api/active-flow).
  if (a === undefined) rows.push(loading("alerts"), loading("whales"));
  else if (a === null || a.whales.state === "not_read") rows.push(notRead("alerts", a?.whales.reason ?? "request failed"), notRead("whales", a?.whales.reason ?? "request failed"));
  else if (a.whales.state === "not_scanned") {
    const why = a.whales.reason ?? "not on the whale scan list";
    rows.push(row("alerts", "not_applicable", "not scanned", "", `Whale alerts: ${symbol} is not scanned (${why}).`), row("whales", "not_applicable", "not scanned", "", `Whales still open: ${symbol} is not scanned (${why}).`));
  } else {
    const al = a.whales.alerts, s1 = sumSides(al);
    rows.push(al.length
      ? row("alerts", "ok", String(al.length), split(s1.calls, s1.puts), `Whale alerts: ${plural(al.length, "alert")} on ${symbol} in the last ${days} days, call premium ${usd(s1.calls)}, put premium ${usd(s1.puts)} (each a day's traded premium on one contract, many trades, an estimate).`, al.length, s1.calls, s1.puts)
      : row("alerts", "none", "none", "", `Whale alerts: none on ${symbol} in the last ${days} days.`));
    const wh = a.whales.rows, s2 = sumSides(wh);
    rows.push(wh.length
      ? row("whales", "ok", String(wh.length), split(s2.calls, s2.puts), `Whales still open: ${plural(wh.length, "contract")} flagged in the last ${days} days and not expired, call premium ${usd(s2.calls)}, put premium ${usd(s2.puts)} at the flag.`, wh.length, s2.calls, s2.puts)
      : row("whales", "none", "none", "", `Whales still open: none on ${symbol}.`));
  }

  // Big orders: today's flags, or the last session's when today has none (/api/flow/big-orders?symbol=).
  if (b === undefined) rows.push(loading("big"));
  else if (b === null || b.state === "not_read") rows.push(notRead("big", b?.reason ?? "request failed"));
  else {
    const today = b.rows ?? [], last = b.last?.rows ?? [];
    const list = today.length ? today : last;
    const which = today.length ? "today" : b.last ? `in the last session, ${b.last.day}` : "today";
    const s = sumSides(list);
    rows.push(list.length
      ? row("big", "ok", String(list.length), split(s.calls, s.puts), `Big orders: ${plural(list.length, "flag")} on ${symbol} ${which}, every expiry, call premium ${usd(s.calls)}, put premium ${usd(s.puts)}.`, list.length, s.calls, s.puts)
      : row("big", "none", "none", "", `Big orders: none flagged on ${symbol} today.`));
  }

  // Structures: two-leg structures inferred from the stored chain reads. No side: a structure holds both.
  if (a === undefined) rows.push(loading("structures"));
  else if (a === null || a.structures.state === "not_read") rows.push(notRead("structures", a?.structures.reason ?? "request failed"));
  else {
    const n = a.structures.rows.length;
    rows.push(n
      ? row("structures", "ok", String(n), "inferred · two legs each", `Structures: ${plural(n, "two-leg structure")} inferred on ${symbol} in the last ${a.structures.windowDays} days (inferred from chain reads, not reported trades).`, n)
      : row("structures", "none", "none", "", `Structures: none inferred on ${symbol} in the last ${a.structures.windowDays} days.`));
  }

  // Net premium: the latest session's net call and net put premium from the five-minute contract record.
  if (np === undefined) rows.push(loading("net"));
  else if (np === null || np.state === "not_read" || !np.rollup) rows.push(np && np.state === "none" ? row("net", "none", "none", "", `Net premium: ${np.reason ?? "no volume was added after the first read"}.`) : notRead("net", np?.reason ?? "request failed"));
  else {
    const r = np.rollup;
    rows.push(np.state === "none"
      ? row("net", "none", "none", "", `Net premium: ${np.reason ?? "no volume was added after the first read"}.`)
      : row("net", "ok", usd(r.netCall), `net call · net put ${usd(r.netPut)}`, `Net premium: net call ${usd(r.netCall)}, net put ${usd(r.netPut)} on ${symbol} in the latest session (premium at the ask less premium at the bid, from ${r.steps.toLocaleString("en-US")} five-minute steps; an estimate).`, r.steps, r.netCall, r.netPut, true));
  }

  // Off-exchange levels: FINRA's daily off-exchange volume placed at Schwab's daily typical price. No side.
  if (a === undefined) rows.push(loading("dark"));
  else if (a === null || a.darkPool.state === "not_read") rows.push(notRead("dark", a?.darkPool.reason ?? "request failed"));
  else if (a.darkPool.state === "not_applicable") rows.push(row("dark", "not_applicable", "not kept", "for an index", `Off-exchange levels: not kept for an index (${a.darkPool.reason ?? "an index does not trade"}).`));
  else {
    const lv = a.darkPool.levels, top = lv.length ? lv.reduce((m, x) => (x.dollars > m.dollars ? x : m), lv[0]) : null;
    rows.push(top
      ? row("dark", "ok", String(lv.length), `largest near · ${top.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, `Off-exchange levels: ${plural(lv.length, "level")} on ${symbol} from ${a.darkPool.daysUsed} trade days, the largest near ${top.price.toFixed(2)} (${usd(top.dollars)}); inferred from FINRA daily volume, not prints.${a.darkPool.state === "lagged" ? " FINRA's newest file is late." : ""}`, lv.length)
      : row("dark", "none", "none", "", `Off-exchange levels: none for ${symbol} (${a.darkPool.reason ?? "no trade day in the window"}).`));
  }

  const sidedRows = rows.filter((r) => r.side != null);
  const callKinds = sidedRows.filter((r) => r.side === "calls").length, putKinds = sidedRows.filter((r) => r.side === "puts").length;
  const sided = sidedRows.length;
  const waiting = rows.some((r) => r.state === "loading");
  let closing: string;
  if (sided === 0) closing = waiting ? "Reading the flow record." : "No kind with a call and put side was read.";
  else if (callKinds > putKinds && callKinds > sided / 2) closing = `Call premium is larger in ${callKinds} of ${sided} kinds with sides.`;
  else if (putKinds > callKinds && putKinds > sided / 2) closing = `Put premium is larger in ${putKinds} of ${sided} kinds with sides.`;
  else closing = `Mixed: calls larger in ${callKinds}, puts in ${putKinds}, of ${sided} kinds with sides.`;
  return { symbol, rows, closing, sided, callKinds, putKinds };
}

/** The face's own words in reading order: the six names and the closing line. Each tile's figure and note are its
 *  data (marked data-word-budget="data" like every table and chart), so they are not words of the face. */
export function flowSummaryFace(s: FlowSummary): string[] {
  return [...s.rows.map((r) => r.name), s.closing];
}

/** Details and Copy for AI. */
export function flowSummaryLines(s: FlowSummary, readAt: string | null): string[] {
  return [
    `A map of the flow the terminal reads for ${s.symbol}${readAt ? `, read ${readAt}` : ""}. Each row opens the panel that shows it.`,
    ...s.rows.map((r) => `${r.detail} Shown in: ${r.panelTitle}.`),
    `${s.closing} "Larger" compares call dollars with put dollars inside one kind (for net premium, the higher of the two net figures); sides within ${Math.round(EVEN_WITHIN * 100)}% are even. It counts kinds, it is not a score and not a forecast.`,
    "Unusual contracts (volume against open interest) are in Options flow and Unusual activity rows; each reads the ticker's option chain itself, so this summary does not repeat that read.",
    "Trade-by-trade kinds (sweeps, blocks, hidden size) need a trade feed that is not connected: not read.",
    "Sources: Schwab option chains as the server stored them (alerts, big orders, structures, net premium); FINRA daily off-exchange volume with Schwab daily bars (off-exchange levels).",
  ];
}
