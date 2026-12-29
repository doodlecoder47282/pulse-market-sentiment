// The Regime tab under the straight-alpha rule (owner, 2026-12-08: "users want a clean effortless screen with
// straight alpha"). Each card shows its read, its key numbers and levels, the read time and honest state chips; the
// full lines move, unchanged, into the card's one closed Details and its "Copy for AI" text. These are the compact
// forms the cards show in place of a long line. Each is built from the same values as the line it stands for (that
// line is still in the Details), and keeps the states apart: "not read", "stale", "partial", "unavailable",
// "outside regular hours" and "last session" never fold into each other. Pure: no DOM, no clock, no fetch.
import { fullDate } from "./fullDate";

const ISO_DAY = /\b(\d{4}-\d{2}-\d{2})\b/g;
/** Every ISO date in a line written out in full ("2026-12-04" as "Dec 4, 2026"), for the moved Details lines. */
export function fullDatesIn(text: string): string {
  return text.replace(ISO_DAY, (d) => fullDate(d));
}

/**
 * One axis reading's evidence, short, for the card: the server's sentence up to its bracketed statistics, with the
 * window in words. "SPY -1.3% vs TLT +3.2% over 4W (ratio RoC -4.3%, HAC z -0.85, ...)" reads
 * "SPY -1.3% vs TLT +3.2% over 4 weeks". The whole sentence stays in the Details and the AI text.
 */
export function evidenceShort(evidence: string): string {
  const head = (evidence ?? "").split(" (")[0].trim();
  return head.replace(/ over (\d+)W$/, " over $1 weeks");
}

/**
 * The rotation read's server warnings as chips, each state its own words:
 *   "Symbols with no data: A, B"                       -> "not read: 2 symbols"
 *   "Not refreshed this read (older stored bars ...)"  -> "stale: 3 symbols"
 *   "Universe refresh error: ..."                      -> "refresh failed"
 * Any other warning is one quiet "1 warning" chip (the line itself is in the Details).
 */
export function regimeWarningChips(warnings: readonly string[] | null | undefined): string[] {
  const out: string[] = [];
  let other = 0;
  for (const w of warnings ?? []) {
    if (/^Symbols with no data:/.test(w)) {
      const n = w.slice(w.indexOf(":") + 1).split(",").map((s) => s.trim()).filter(Boolean).length;
      out.push(`not read: ${n} ${n === 1 ? "symbol" : "symbols"}`);
    } else if (/^Not refreshed this read/.test(w)) {
      const n = (w.match(/\b[A-Z][A-Z0-9.^]{0,6} \d{4}-\d{2}-\d{2}\b/g) ?? []).length;
      out.push(n > 0 ? `stale: ${n} ${n === 1 ? "symbol" : "symbols"}` : "stale: some symbols");
    } else if (/^Universe refresh error/.test(w)) {
      out.push("refresh failed");
    } else {
      other++;
    }
  }
  if (other) out.push(`${other} ${other === 1 ? "warning" : "warnings"}`);
  return out;
}

/**
 * The rotation read's own state (server dataState): every axis measured is no chip; some axes measured is
 * "partial: 3 of 4 axes"; none is "not read". An axis with no readings is never shown as balanced.
 */
export function regimeStateChip(dataState: string | null | undefined, axes: ReadonlyArray<{ readings: readonly unknown[] }> | null | undefined): string | null {
  const list = axes ?? [];
  const read = list.filter((a) => a.readings.length > 0).length;
  if (dataState === "unavailable" || (list.length > 0 && read === 0)) return "not read";
  if (dataState === "partial" || (list.length > 0 && read < list.length)) return `partial: ${read} of ${list.length} axes`;
  return null;
}

/**
 * "Conviction 5/100" was on every axis card as a bare score (audit, plan section 3.3). It is a hand-set rank, so it
 * moves to the Details with what it is, in the methodology's own words.
 */
export function convictionLine(conviction: number): string {
  return `Conviction ${conviction}/100: a heuristic rank from the q-values (60 points for the z test, 40 for persistence), averaged over the axis's readings, not a probability.`;
}

/** The axis reading's statistics behind its line (the row's tooltip before): the bootstrap line and the sample. */
export function readingStatsLine(label: string, s: { pZ: number; qZ?: number | null; zCrit95: number; independentWindows: number; sampleDays: number; fdrFamily?: number | null; bootstrapReps?: number } | null | undefined): string | null {
  if (!s) return null;
  const q = s.qZ != null && Number.isFinite(s.qZ) ? `, BH q ${s.qZ.toFixed(3)}${s.fdrFamily ? ` of ${s.fdrFamily} readings` : ""}` : "";
  return `${label}: bootstrap p ${s.pZ.toFixed(3)}${q}; |z| 5% line ${s.zCrit95.toFixed(2)} under a wild-bootstrap null${s.bootstrapReps ? ` of ${s.bootstrapReps.toLocaleString("en-US")} draws` : ""}, n = ${s.independentWindows} non-overlapping windows in ${s.sampleDays} days.`;
}

/**
 * The thermal map's basis, on its chip (server/thermalHeatmap.ts: THERMAL_MAX_EXPIRIES 12 nearest expiries with a live
 * cell, of the 60 days the route reads; strikes within THERMAL_STRIKE_BAND_PCT 15% of spot; weighted by open interest).
 * Its walls and flip are on that basis, which is why they can differ from the turning point and ceiling other tabs
 * draw from other expiries and weights.
 */
export const THERMAL_BASIS_CHIP = "12 nearest expiries";
export const THERMAL_BASIS_LINE = "Basis: the calming above and swing below levels are from the 12 nearest expiries read (of those within 45 days), strikes within 15% of spot, weighted by open interest; the turning point is repriced from the same 12 expiries. Other tabs draw their turning point and ceiling from other expiries and weights, so the numbers can differ.";

/** Open interest the map is weighted by, when it is not today's: held from a past session, or none posted. */
export function thermalOiChip(oi: { source?: string | null; sessionDate?: string | null } | null | undefined): string | null {
  if (!oi || !oi.source || oi.source === "live") return null;
  if (oi.source === "held") return oi.sessionDate ? `OI held from ${fullDate(oi.sessionDate)}` : "OI held";
  if (oi.source === "none") return "no OI posted";
  return `OI ${oi.source}`;
}

/** Contracts with open interest but no usable implied volatility: left out, said as partial (never priced at zero). */
export function thermalPartialChip(contractsNoSigma: number | null | undefined): string | null {
  return contractsNoSigma && contractsNoSigma > 0 ? `partial: ${contractsNoSigma} unpriced` : null;
}

/** The early-warning read in plain words for the card's headline (the sentence, shared/canaryWords.ts, is in the Details). */
export const CANARY_READ_WORDS: Record<string, string> = {
  alarm: "Several warn, stocks hold",
  divergence: "Warning, stocks hold",
  canaries_chirping: "Some stress showing",
  confirming_risk_on: "Calmer than usual",
  quiet: "Quiet",
  no_data: "Not read",
};

/**
 * The canary's session, on its chip: ETF proxies are read in the regular session only, and the server's
 * marketSession is false in pre-market and after-hours as well as when the market is closed, so the chip says
 * exactly that.
 */
export function canarySessionChip(marketSession: boolean | null | undefined): string | null {
  return marketSession === false ? "outside regular hours" : null;
}

/** The thermal map switched itself to SPY (no $SPX open interest posted yet); a reader's own choice gets no chip. */
export function thermalSymbolChip(symbol: string, autoSwitched: boolean): string | null {
  return symbol !== "$SPX" && autoSwitched ? `Showing ${symbol}: no $SPX OI yet` : null;
}

/** Signed tick volume's cumulative line stops at the first bar without volume: a partial line, as a chip. */
export function ofiLineChip(cumulativeNote: string | null | undefined): string | null {
  return cumulativeNote ? "line stops at a gap" : null;
}

/** The strike map's column width in px (client/src/components/ThermalHeatmap.tsx): THERMAL_CELL_MIN as ever, or, on the
 *  wide tier where the card gives the grid `roomPx` of width, that room shared by the dates (the margins taken off),
 *  never under the minimum and never over THERMAL_CELL_MAX. `roomPx` 0 (not the wide tier, or not measured): the minimum. */
export const THERMAL_CELL_MIN = 72;
export const THERMAL_CELL_MAX = 220;
export function thermalCellWidth(roomPx: number, nExps: number, marginsPx: number): number {
  if (!Number.isFinite(roomPx) || roomPx <= 0 || !(nExps > 0)) return THERMAL_CELL_MIN;
  return Math.min(THERMAL_CELL_MAX, Math.max(THERMAL_CELL_MIN, Math.floor((roomPx - marginsPx) / nExps)));
}
