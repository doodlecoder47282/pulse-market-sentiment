// shared/levelOdds.ts
//
// The level odds table's words and rows (master list H4: "the best record in the terminal" moves up). The odds are the
// random walk's own (shared/odteWiener.ts, served by /api/odte/forward) and the record is the settle ledger's scorecard
// (/api/odte/map/ledger): this file chooses rows and words and works out no level, no odds and no score.
import { fullDate } from "./fullDate";
import { levelCalcName, type LevelCalcId } from "./levelPlainName";
import type { CalibrationBucket, WienerLevel } from "./odteWiener";
import { DEFAULT_MIN_GRADED } from "./signalRecord";

/** The desk's own gate for printing a share (shared/signalRecord.ts): under it a range of odds shows its count alone. */
export const ODDS_MIN_N = DEFAULT_MIN_GRADED;

/** The four option levels, by the one naming table; any other level keeps the server's own label (prior close, VWAP). */
const KIND_CALC: Readonly<Record<string, LevelCalcId>> = { call_wall: "strongest-calming", put_wall: "strongest-swing", gamma_flip: "net-zero", pin: "pin-near-price" };
export const oddsLevelName = (l: { kind: string; label: string }): string => (KIND_CALC[l.kind] ? levelCalcName(KIND_CALC[l.kind])
  // "GEX −7445" read as a price below zero: the sign is said in a word, and the price stands beside the name.
  : l.kind === "gex_peak" ? `GEX peak, ${/^GEX\s*[-\u2212]/.test(l.label) ? "negative" : "positive"}` : l.label);
export const oddsPct = (p: number): string => (p >= 0.995 ? ">99%" : p <= 0.005 ? "<1%" : `${Math.round(p * 100)}%`);

export type OddsScore = { days: number; minDays: number; tested: boolean; touch: { n: number; buckets: Array<Pick<CalibrationBucket, "lo" | "hi" | "n" | "stated" | "observed">>; brier: number | null; brierBaseRate?: number | null } };

/** The scorecard's bucket a stated chance falls in, by the scorecard's own edges (the last one includes 100%). */
export function oddsBucket(p: number, sc: OddsScore | null | undefined) {
  return sc?.touch.buckets.find((b) => p >= b.lo && (p < b.hi || (b.hi >= 1 && p <= b.hi))) ?? null;
}

export interface OddsRow {
  key: string;
  name: string;
  kind: string;
  price: number;
  side: "above" | "below" | "at";
  /** "+13 (0.4σ)"; "at price". */
  away: string;
  /** The model's chance of trading there before the close; null at the price, where there is nothing to state. */
  touch: number | null;
  touchText: string;
  touchedToday: boolean;
  /** How often levels given odds like this were reached, with n; null under ODDS_MIN_N, where only the count is given. */
  record: { observed: number; n: number; lo: number; hi: number } | null;
  /** How many levels given odds like this were scored, under the gate too; null at the price, or with no scorecard. */
  n: number | null;
  /** "58% n=45"; "n=12" under ODDS_MIN_N; empty at the price and while the record is being read. */
  recordText: string;
}

/** Every level the map lists, highest first, each with its odds and the record of odds like it. */
export function oddsRows(levels: readonly WienerLevel[], sc: OddsScore | null | undefined, reading = false): OddsRow[] {
  return [...levels].sort((a, b) => b.price - a.price).map((l) => {
    const at = l.side === "at", b = at ? null : oddsBucket(l.pTouch, sc);
    const record = b && b.n >= ODDS_MIN_N && b.observed != null ? { observed: b.observed, n: b.n, lo: b.lo, hi: b.hi } : null;
    return {
      key: `${l.kind}-${l.price}`, name: oddsLevelName(l), kind: l.kind, price: l.price, side: l.side,
      away: at ? "at price" : `${l.distance > 0 ? "+" : ""}${Math.round(l.distance)} (${l.distanceSigma}σ)`,
      touch: at ? null : l.pTouch, touchText: at ? "" : oddsPct(l.pTouch), touchedToday: l.touchedToday, record, n: at || !sc ? null : b?.n ?? 0,
      recordText: at ? "" : record ? `${Math.round(record.observed * 100)}% n=${record.n}` : sc ? `n=${b?.n ?? 0}` : reading ? "" : "not read",
    };
  });
}

/** Better, worse or level with always stating the base rate; null until both scores are there. */
export function oddsVersusBase(sc: OddsScore | null | undefined): "better" | "worse" | "level" | null {
  const a = sc?.touch.brier, b = sc?.touch.brierBaseRate;
  return a == null || b == null ? null : a < b ? "better" : a > b ? "worse" : "level";
}

/** The scorecard in one chip, with its n in every state. */
export function oddsScoreChip(sc: OddsScore | null | undefined, reading = false): string {
  if (!sc) return reading ? "reading the record" : "scorecard not read";
  if (sc.days === 0) return "untested · n=0 days";
  const v = oddsVersusBase(sc);
  const days = `n=${sc.days} day${sc.days === 1 ? "" : "s"}`;
  return !sc.tested || !v ? `untested · ${days}` : `${v === "better" ? "beats" : v === "worse" ? "behind" : "level with"} the base rate · ${days}`;
}

/** The sentences behind the table, for its Details and Copy for AI. */
export function oddsDetails(o: { rows: readonly OddsRow[]; sc: OddsScore | null | undefined; expiry: string; symbol: string; spot: number | null; readAt: string | null; next: boolean; reading?: boolean }): string[] {
  const { rows, sc } = o;
  return [
    `${o.symbol === "$SPX" ? "S&P 500" : o.symbol}, expiry ${fullDate(o.expiry)}${o.spot != null ? `, from ${o.spot}` : ""}; option data read ${o.readAt ?? "at an unknown time"}.${o.next ? " The market is closed, so the odds are for the next session." : ""}`,
    "Touch: the chance of trading at the level at least once before the close if the price only wandered at random at the move options price. It has no view on direction.",
    `Record: of past levels given odds in the same range each morning, the share that were reached, with n, the number of levels scored. Under ${ODDS_MIN_N} only the number is shown. The odds in this table are redrawn through the day; the record is of the morning's.`,
    !sc ? o.reading ? "The scorecard is being read." : "The scorecard was not read: the settle ledger did not answer."
      : sc.days === 0 ? `No day is scored yet. Each session's morning odds are scored after its close; they stay untested until ${sc.minDays} days are scored.`
      : `Scorecard over ${sc.days} scored day${sc.days === 1 ? "" : "s"} and ${sc.touch.n} levels${sc.tested ? "" : ` (${sc.minDays} days are needed before it is called tested)`}: Brier score ${sc.touch.brier ?? "n/a"}, against ${sc.touch.brierBaseRate ?? "n/a"} for always stating the base rate; lower is better.`,
    ...(sc?.touch.buckets ?? []).filter((b) => b.n > 0).map((b) => `Stated ${Math.round(b.lo * 100)}% to ${Math.round(b.hi * 100)}%: ${b.n >= ODDS_MIN_N ? `said ${oddsPct(b.stated ?? 0)} on average, happened ${oddsPct(b.observed ?? 0)} (n=${b.n})` : `n=${b.n}, too few for a rate`}.`),
    ...rows.map((r) => `${r.name} ${Math.round(r.price)}: ${r.away}${r.touchText ? `; touch ${r.touchText}` : ""}${r.touchedToday ? "; traded earlier today" : ""}${r.record ? `; levels given ${Math.round(r.record.lo * 100)}% to ${Math.round(r.record.hi * 100)}% were reached ${oddsPct(r.record.observed)} of the time (n=${r.record.n})` : ""}.`),
  ];
}
