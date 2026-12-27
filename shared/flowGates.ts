// shared/flowGates.ts
//
// The unusual-flow scan's gates (server/schwabFlow.ts buildSchwabFlow), counted over one chain read, and the plain
// sentence an empty Options flow or Unusual activity card shows (owner review, Dec 20, 2026, R-W2: "empty for SPY.
// Either a fault or a gate nobody can see; say which"). Pure: no I/O.

/** ETFs that list an expiry every weekday: their 90-day chain is read in dated segments, as an index's is. */
export const LADDER_ETFS: ReadonlySet<string> = new Set(["SPY", "QQQ", "IWM"]);

export interface FlowGates {
  /** Contracts in the chain read. */
  read: number;
  /** Past the scan's last day (maxDte). */
  beyondDte: number;
  /** Listed without volume or open interest. */
  missingFields: number;
  /** Traded under minVolume today. */
  belowVolume: number;
  /** Open interest 0 while today's figures are not posted. */
  oiNotPosted: number;
  /** Traded under minVolOi times open interest. */
  belowVolOi: number;
  /** No bid, ask, last or mark. */
  noPrice: number;
  flagged: number;
  minVolume: number;
  minVolOi: number;
  maxDte: number;
}

export interface FlowExpiry { expiration: string; dte: number; contracts: number; flagged: number }

const n = (x: number) => x.toLocaleString("en-US");

/**
 * Why the list is empty, in one or two sentences: the gate that removed the most contracts first. Null when something
 * was flagged or the gates were not counted (an older server).
 */
export function emptyReason(symbol: string, g: FlowGates | null | undefined): string | null {
  if (!g || g.flagged > 0) return null;
  if (g.read === 0) return `None flagged on ${symbol}: the chain read held no contracts (a fault, not a quiet market).`;
  const inWindow = g.read - g.beyondDte;
  if (inWindow === 0) return `None flagged on ${symbol}: none of the ${n(g.read)} contracts read expires within ${g.maxDte} days.`;
  const parts: Array<[number, string]> = [
    [g.belowVolume, `traded under ${n(g.minVolume)} contracts today`],
    [g.belowVolOi, `traded under ${g.minVolOi} times their open interest`],
    [g.oiNotPosted, "showed open interest 0 before today's figures were posted"],
    [g.missingFields, "had no volume or open interest in the read"],
    [g.noPrice, "had no price"],
  ];
  const named = parts.filter(([c]) => c > 0).sort((a, b) => b[0] - a[0]).map(([c, t]) => `${n(c)} ${t}`);
  return `None flagged on ${symbol}, by the gate, not a fault: of ${n(inWindow)} contracts within ${g.maxDte} days, ${named.join("; ")}.`;
}

/** The gate in a short line, for Details: what a contract must clear. */
export function gateRule(g: Pick<FlowGates, "minVolume" | "minVolOi" | "maxDte">): string {
  return `Flagged at ${n(g.minVolume)} contracts or more today, volume at least ${g.minVolOi} times open interest (or a new strike), ${g.maxDte} days or less to expiry.`;
}

/** The gate in a few words, for a card's face (R-W2: the gate must be visible, not only in Details). */
export function gateShort(g: Pick<FlowGates, "minVolume" | "minVolOi" | "maxDte"> = { minVolume: 100, minVolOi: 2, maxDte: 90 }): string {
  return `Gate: ${n(g.minVolume)}+ contracts, ${g.minVolOi}x open interest, within ${g.maxDte} days.`;
}
