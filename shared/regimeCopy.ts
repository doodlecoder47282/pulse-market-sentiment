// shared/regimeCopy.ts
//
// The words on the Regime tab's "Leaders · Laggards · Catch-up" card (owner, 2026-12-07: a badge read
// "1 buy" and the card spoke in shorthand: "vs 20DMA", "from 52W high", "gap to leader 6.6pp", "leadership
// name", "where factor money is parked"). Pure, so each sentence is tested. Rules: the desk never says buy
// or sell; the window is named; every measure is spelled out; no line says who is trading or why.

export type RegimeWindowKey = "w4" | "w13" | "w52";

/** The window a return is measured over, as a reader says it. */
export function regimeWindowWords(w: RegimeWindowKey): string {
  return w === "w13" ? "the last 13 weeks (65 trading days)" : w === "w52" ? "the last 52 weeks (252 trading days)" : "the last 4 weeks (20 trading days)";
}

/** The same window in short, for a line that sits under a description that already gave the trading days. */
export function regimeWindowShort(w: RegimeWindowKey): string {
  return w === "w13" ? "the last 13 weeks" : w === "w52" ? "the last 52 weeks" : "the last 4 weeks";
}

/** One sentence on RSI for a reader who has not met it. */
export const RSI_CLAUSE = "RSI is a 0 to 100 gauge of how one-sided the last 14 trading days were: 35 or under means the fund has mostly fallen (stretched lower), 70 or over that it has mostly risen (stretched higher).";

/** The badge on the closed card: how many laggards in this group meet the catch-up rules. Never "buy". */
export function catchUpBadge(count: number): string {
  return `${count} catch-up`;
}

/** What a group holds, then how the card reads it. `what` is the plain list of funds in the group. */
export function cohortDescription(what: string, w: RegimeWindowKey): string {
  return `${what}, ranked by return over ${regimeWindowWords(w)}. The top of the list are the leaders, the bottom the laggards. `
    + "A laggard is marked catch-up when its score is 55 or more out of 100: far behind the leader, under its 20-day average, well off its 52-week high, with a low RSI. "
    + "The score is hand-set and has not been checked against what followed. "
    + RSI_CLAUSE;
}

const signed = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
function rsiWords(rsi: number | null | undefined): string | null {
  if (rsi == null || !Number.isFinite(rsi)) return null;
  // The word goes by the number as printed: 69.6 prints "70", and "RSI 70 (mid-range)" beside "70 or over" read as a mistake (CI's phone screenshot, 2026-12-07).
  const shown = Math.round(rsi);
  return `RSI ${shown} (${shown <= 35 ? "stretched lower" : shown >= 70 ? "stretched higher" : "mid-range"})`;
}

export interface ConstituentNoteIn {
  role: "leader" | "mid" | "laggard";
  rank: number;
  /** How many funds are ranked in the group. */
  of: number;
  rocPct: number;
  rsi: number | null;
  pctFrom20DMA: number | null;
  pctFrom52WHigh: number | null;
  /** Return of the group's leader minus this fund's, in percentage points (laggards). */
  gapToLeader?: number;
  catchupScore?: number;
  catchupCandidate?: boolean;
}

/** The line under a fund's name. */
export function constituentNote(r: ConstituentNoteIn, w: RegimeWindowKey): string {
  const win = regimeWindowShort(w);
  const rsi = rsiWords(r.rsi);
  if (r.role === "leader") return `Ranked ${r.rank} of ${r.of} in this group: ${signed(r.rocPct)} over ${win}.${rsi ? ` ${rsi}.` : ""}`;
  if (r.role === "mid") return `Middle of the group: ${signed(r.rocPct)} over ${win}.`;
  const bits: string[] = [];
  if (rsi) bits.push(rsi);
  if (r.pctFrom20DMA != null && Number.isFinite(r.pctFrom20DMA)) bits.push(`${Math.abs(r.pctFrom20DMA).toFixed(1)}% ${r.pctFrom20DMA >= 0 ? "over" : "under"} its 20-day average`);
  if (r.pctFrom52WHigh != null && Number.isFinite(r.pctFrom52WHigh)) bits.push(Math.abs(r.pctFrom52WHigh) < 0.05 ? "at its 52-week high" : `${Math.abs(r.pctFrom52WHigh).toFixed(1)}% under its 52-week high`);
  bits.push(`${(r.gapToLeader ?? 0).toFixed(1)} points behind the leader over ${win}`);
  const score = r.catchupScore ?? 0;
  return `${r.catchupCandidate ? "Catch-up candidate" : "Laggard"}, score ${score} of 100. ${bits.join(" · ")}.`;
}
