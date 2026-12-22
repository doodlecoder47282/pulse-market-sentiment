// shared/flowSummary.ts
//
// The Flow summary panel's composer (owner review, Dec 20, 2026, R-W9: "a map of flow: where to find it, which kinds,
// grouped into one summary for the ticker in view"). Six kinds of flow the terminal already reads for a ticker, each
// with a count, its dollars, which side holds more premium where the kind has sides, and the panel that shows it.
// Pure: no I/O, no clock. Nothing here is a score or a forecast: a kind that was not read says "not read", never 0.
import type { ActiveFlowResponse } from "./activeFlow";
import type { BigOrdersResponse } from "./bigOrders";
import type { NetPremiumResponse } from "./netPremium";
import { sharePct } from "./volumeAccount";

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
  /** The note lines joined, for screen readers and Copy for AI ("$23.1M, calls 64%, 7 days"). */
  note: string;
  /** The note as the tile draws it: at most three short lines (dollars, the larger side's share or "last session", and
   *  the window or session date), so every tile is one height. */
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

/**
 * Net premium's side. The two figures are signed (premium at the ask less premium at the bid), so "call premium is
 * larger" is only said when it means that: the net call figure is above zero and above the net put figure. The same
 * for puts. Both at or under zero, or within EVEN_WITHIN of the larger size: no side or even (review of #392).
 */
export function higherNet(netCall: number, netPut: number): FlowSide | null {
  const top = Math.max(Math.abs(netCall), Math.abs(netPut));
  if (!(top > 0)) return null;
  if (!(netCall > 0) && !(netPut > 0)) return null;
  if (Math.abs(netCall - netPut) <= EVEN_WITHIN * top) return "even";
  return netCall > netPut ? "calls" : "puts";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-21" as "Dec 21, 2026": the full date with the year, short enough for a tile. Anything else as given. */
export function tileDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  return m && MONTHS[Number(m[2]) - 1] ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : String(iso ?? "");
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
/** The larger side's share of the two, in whole percent ("calls 64%"); "even split" within EVEN_WITHIN. */
function shareLine(calls: number, puts: number): string {
  const side = largerSide(calls, puts), sum = Math.abs(calls) + Math.abs(puts);
  if (!side || !(sum > 0)) return "";
  if (side === "even") return "even";
  return `${side} ${sharePct(Math.max(Math.abs(calls), Math.abs(puts)), sum)}%`;
}

interface RowExtra { n?: number; calls?: number | null; puts?: number | null; signed?: boolean }
function row(kind: FlowKind, state: FlowRowState, figure: string, lines: string[], detail: string, x: RowExtra = {}): FlowSummaryRow {
  const p = FLOW_KIND_PANEL[kind];
  const calls = x.calls ?? null, puts = x.puts ?? null;
  const side = state === "ok" && calls != null && puts != null ? (x.signed ? higherNet(calls, puts) : largerSide(calls, puts)) : null;
  const noteLines = lines.filter(Boolean).slice(0, 3);
  return { kind, name: FLOW_KIND_NAMES[kind], state, figure, note: noteLines.join(", "), noteLines, side, calls, puts, n: x.n ?? 0, detail, panelKey: p.key, panelTitle: p.title, section: p.section };
}
const loading = (kind: FlowKind) => row(kind, "loading", "reading", [], `${FLOW_KIND_NAMES[kind]}: the request has not answered yet.`);
const notRead = (kind: FlowKind, why: string | null | undefined) => row(kind, "not_read", "not read", [], `${FLOW_KIND_NAMES[kind]}: not read${why ? ` (${why})` : ""}.`);

function sumSides(list: ReadonlyArray<{ type: "C" | "P"; premium: number }>): { calls: number; puts: number } {
  let calls = 0, puts = 0;
  for (const x of list) { const v = Number.isFinite(x.premium) ? x.premium : 0; if (x.type === "C") calls += v; else puts += v; }
  return { calls, puts };
}

/** The six rows and the closing line. Each tile says what it covers in time: a window in days, or its session's date. */
export function flowSummary(input: FlowSummaryInput): FlowSummary {
  const { symbol, active: a, big: b, net: np } = input;
  const rows: FlowSummaryRow[] = [];
  const days = a?.windowDays ?? 7;

  // Whale alerts and whales still open (the whale alert record, /api/active-flow).
  if (a === undefined) rows.push(loading("alerts"), loading("whales"));
  else if (a === null || a.whales.state === "not_read") rows.push(notRead("alerts", a?.whales.reason ?? "request failed"), notRead("whales", a?.whales.reason ?? "request failed"));
  else if (a.whales.state === "not_scanned") {
    const why = a.whales.reason ?? "not on the whale scan list";
    rows.push(row("alerts", "not_applicable", "not scanned", [], `Whale alerts: ${symbol} is not scanned (${why}).`), row("whales", "not_applicable", "not scanned", [], `Whales still open: ${symbol} is not scanned (${why}).`));
  } else {
    const al = a.whales.alerts, s1 = sumSides(al);
    rows.push(al.length
      ? row("alerts", "ok", String(al.length), [usd(s1.calls + s1.puts), shareLine(s1.calls, s1.puts), `${days} days`], `Whale alerts: ${plural(al.length, "alert")} on ${symbol} in the last ${days} days, call premium ${usd(s1.calls)}, put premium ${usd(s1.puts)} (each a day's traded premium on one contract, many trades, an estimate).`, { n: al.length, ...s1 })
      : row("alerts", "none", "none", [`${days} days`], `Whale alerts: none on ${symbol} in the last ${days} days.`));
    const wh = a.whales.rows, s2 = sumSides(wh);
    rows.push(wh.length
      ? row("whales", "ok", String(wh.length), [usd(s2.calls + s2.puts), shareLine(s2.calls, s2.puts), `${days} days`], `Whales still open: ${plural(wh.length, "contract")} flagged in the last ${days} days and not expired, call premium ${usd(s2.calls)}, put premium ${usd(s2.puts)} at the flag.`, { n: wh.length, ...s2 })
      : row("whales", "none", "none", [`${days} days`], `Whales still open: none on ${symbol} flagged in the last ${days} days.`));
  }

  // Big orders: the current session's flags, or the last session's when it has none (/api/flow/big-orders?symbol=).
  // The tile always carries its session's date; an earlier session is called "last session" on the face, never
  // shown as if it were current (review of #392).
  if (b === undefined) rows.push(loading("big"));
  else if (b === null || b.state === "not_read") rows.push(notRead("big", b?.reason ?? "request failed"));
  else {
    const cur = b.rows ?? [], last = b.last?.rows ?? [];
    if (cur.length) {
      const s = sumSides(cur);
      rows.push(row("big", "ok", String(cur.length), [usd(s.calls + s.puts), shareLine(s.calls, s.puts), tileDate(b.day)], `Big orders: ${plural(cur.length, "flag")} on ${symbol} in the session of ${tileDate(b.day)}, every expiry, call premium ${usd(s.calls)}, put premium ${usd(s.puts)}.`, { n: cur.length, ...s }));
    } else if (last.length && b.last) {
      const s = sumSides(last);
      rows.push(row("big", "ok", String(last.length), [usd(s.calls + s.puts), "last session", tileDate(b.last.day)], `Big orders: none flagged on ${symbol} in the session of ${tileDate(b.day)}; the last session, ${tileDate(b.last.day)}, had ${plural(last.length, "flag")}, every expiry, call premium ${usd(s.calls)}, put premium ${usd(s.puts)}${shareLine(s.calls, s.puts) ? ` (${shareLine(s.calls, s.puts)})` : ""}.`, { n: last.length, ...s }));
    } else rows.push(row("big", "none", "none", [tileDate(b.day)], `Big orders: none flagged on ${symbol} in the session of ${tileDate(b.day)}.`));
  }

  // Structures: two-leg structures inferred from the stored chain reads. No side: a structure holds both.
  if (a === undefined) rows.push(loading("structures"));
  else if (a === null || a.structures.state === "not_read") rows.push(notRead("structures", a?.structures.reason ?? "request failed"));
  else {
    const n = a.structures.rows.length, w = a.structures.windowDays;
    rows.push(n
      ? row("structures", "ok", String(n), ["inferred", `${w} days`], `Structures: ${plural(n, "two-leg structure")} inferred on ${symbol} in the last ${w} days (inferred from chain reads, not reported trades).`, { n })
      : row("structures", "none", "none", [`${w} days`], `Structures: none inferred on ${symbol} in the last ${w} days.`));
  }

  // Net premium: the latest session the five-minute contract record holds. When that is an earlier session than the
  // current one the tile says "last session" with its date.
  if (np === undefined) rows.push(loading("net"));
  else if (np === null || np.state === "not_read" || !np.rollup) rows.push(np && np.state === "none" ? row("net", "none", "none", [], `Net premium: ${np.reason ?? "no volume was added after the first read"}.`) : notRead("net", np?.reason ?? "request failed"));
  else {
    const r = np.rollup, day = r.sessions.length ? r.sessions[r.sessions.length - 1].day : null, when = day ? tileDate(day) : "";
    const earlier = np.freshness === "earlier_session";
    rows.push(np.state === "none"
      ? row("net", "none", "none", [when], `Net premium: ${np.reason ?? "no volume was added after the first read"}.`)
      : row("net", "ok", usd(r.netCall), earlier ? ["calls", "last session", when] : ["calls", `puts ${usd(r.netPut)}`, when],
        `Net premium: net call ${usd(r.netCall)}, net put ${usd(r.netPut)} on ${symbol} in ${earlier ? "the last session the record holds" : "the session of"}${when ? `${earlier ? "," : ""} ${when}` : ""} (premium at the ask less premium at the bid, from ${r.steps.toLocaleString("en-US")} five-minute steps; an estimate).`, { n: r.steps, calls: r.netCall, puts: r.netPut, signed: true }));
  }

  // Off-exchange levels: FINRA's daily off-exchange volume placed at Schwab's daily typical price. No side.
  if (a === undefined) rows.push(loading("dark"));
  else if (a === null || a.darkPool.state === "not_read") rows.push(notRead("dark", a?.darkPool.reason ?? "request failed"));
  else if (a.darkPool.state === "not_applicable") rows.push(row("dark", "not_applicable", "not kept", [], `Off-exchange levels: not kept for an index (${a.darkPool.reason ?? "an index does not trade"}).`));
  else {
    const lv = a.darkPool.levels, top = lv.length ? lv.reduce((m, x) => (x.dollars > m.dollars ? x : m), lv[0]) : null;
    const through = a.darkPool.through ? tileDate(a.darkPool.through) : "";
    rows.push(top
      ? row("dark", "ok", String(lv.length), [`near ${top.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, through || `${a.darkPool.daysUsed} days`], `Off-exchange levels: ${plural(lv.length, "level")} on ${symbol} from ${a.darkPool.daysUsed} trade days${through ? ` through ${through}` : ""}, the largest near ${top.price.toFixed(2)} (${usd(top.dollars)}); inferred from FINRA daily volume, not prints.${a.darkPool.state === "lagged" ? " FINRA's newest file is late." : ""}`, { n: lv.length })
      : row("dark", "none", "none", [], `Off-exchange levels: none for ${symbol} (${a.darkPool.reason ?? "no trade day in the window"}).`));
  }

  const sidedRows = rows.filter((r) => r.side != null);
  const callKinds = sidedRows.filter((r) => r.side === "calls").length, putKinds = sidedRows.filter((r) => r.side === "puts").length;
  const sided = sidedRows.length;
  const waiting = rows.some((r) => r.state === "loading");
  let closing: string;
  if (sided === 0) closing = waiting ? "Reading the flow record." : "No kind with sides was read.";
  else if (callKinds > putKinds && callKinds > sided / 2) closing = `Calls larger: ${callKinds} of ${sided} kinds.`;
  else if (putKinds > callKinds && putKinds > sided / 2) closing = `Puts larger: ${putKinds} of ${sided} kinds.`;
  else closing = `Mixed: calls larger ${callKinds}, puts ${putKinds}.`;
  return { symbol, rows, closing, sided, callKinds, putKinds };
}

/** What the card shows when a tile's panel is not on the board, in place of the closing line. */
export function missingLine(r: Pick<FlowSummaryRow, "panelTitle">): string {
  return `Add panel: ${r.panelTitle}.`;
}

/**
 * Every word the face draws, in reading order: each tile's name, figure and note lines, then the closing line (or
 * the line that stands in its place) and the Details toggle. The word budget is counted on all of it (review of #392),
 * with the panel header's title and ticker and the two chips, which the board's scan counts too.
 */
export function flowSummaryFace(s: FlowSummary, missing?: Pick<FlowSummaryRow, "panelTitle"> | null): string[] {
  return [...s.rows.flatMap((r) => [r.name, r.figure, ...r.noteLines]), missing ? missingLine(missing) : s.closing, "Details"];
}

/** Details and Copy for AI. */
export function flowSummaryLines(s: FlowSummary, readAt: string | null): string[] {
  return [
    `A map of the flow the terminal reads for ${s.symbol}${readAt ? `, read ${readAt}` : ""}. Each row opens the panel that shows it.`,
    ...s.rows.map((r) => `${r.detail} Shown in: ${r.panelTitle}.`),
    `${s.closing} "Larger" compares call dollars with put dollars inside one kind, and the tile's percent is the larger side's share of the two. Net premium counts only when one net figure is above zero and above the other. Sides within ${Math.round(EVEN_WITHIN * 100)}% are even. It counts kinds, it is not a score and not a forecast.`,
    "Unusual contracts (volume against open interest) are in Options flow and Unusual activity rows; each reads the ticker's option chain itself, so this summary does not repeat that read.",
    "Trade-by-trade kinds (sweeps, blocks, hidden size) need a trade feed that is not connected: not read.",
    "Sources: Schwab option chains as the server stored them (alerts, big orders, structures, net premium); FINRA daily off-exchange volume with Schwab daily bars (off-exchange levels).",
  ];
}
