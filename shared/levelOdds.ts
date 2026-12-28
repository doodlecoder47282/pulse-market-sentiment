// shared/levelOdds.ts
//
// The level odds table's words and rows (master list H4: "the best record in the terminal" moves up). The odds are the
// random walk's own (shared/odteWiener.ts, served by /api/odte/forward) and the record is the settle ledger's scorecard
// (/api/odte/map/ledger): this file chooses rows and words and works out no level, no odds and no score.
import { fullDate } from "./fullDate";
import { levelCalcName, type LevelCalcId } from "./levelPlainName";
import type { CalibrationBucket, WienerLevel } from "./odteWiener";

/** The four option levels, by the one naming table; any other level keeps the server's own label (prior close, VWAP). */
const KIND_CALC: Readonly<Record<string, LevelCalcId>> = { call_wall: "strongest-calming", put_wall: "strongest-swing", gamma_flip: "net-zero", pin: "pin-near-price" };
export const oddsLevelName = (l: { kind: string; label: string }): string => (KIND_CALC[l.kind] ? levelCalcName(KIND_CALC[l.kind]) : l.label);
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
  /** How often levels given odds like this were reached, with n; null while none has been scored. */
  record: { observed: number; n: number; lo: number; hi: number } | null;
  /** "58% n=45", or "n=0". */
  recordText: string;
}

/** Every level the map lists, highest first, each with its odds and the record of odds like it. */
export function oddsRows(levels: readonly WienerLevel[], sc: OddsScore | null | undefined): OddsRow[] {
  return [...levels].sort((a, b) => b.price - a.price).map((l) => {
    const at = l.side === "at", b = at ? null : oddsBucket(l.pTouch, sc);
    const record = b && b.n > 0 && b.observed != null ? { observed: b.observed, n: b.n, lo: b.lo, hi: b.hi } : null;
    return {
      key: `${l.kind}-${l.price}`, name: oddsLevelName(l), kind: l.kind, price: l.price, side: l.side,
      away: at ? "at price" : `${l.distance > 0 ? "+" : ""}${Math.round(l.distance)} (${l.distanceSigma}σ)`,
      touch: at ? null : l.pTouch, touchText: at ? "at price" : oddsPct(l.pTouch), touchedToday: l.touchedToday, record,
      recordText: at ? "" : record ? `${Math.round(record.observed * 100)}% n=${record.n}` : sc ? "n=0" : "not read",
    };
  });
}

/** Better, worse or level with always stating the base rate; null until both scores are there. */
export function oddsVersusBase(sc: OddsScore | null | undefined): "better" | "worse" | "level" | null {
  const a = sc?.touch.brier, b = sc?.touch.brierBaseRate;
  return a == null || b == null ? null : a < b ? "better" : a > b ? "worse" : "level";
}

/** The scorecard in one chip, with its n in every state. */
export function oddsScoreChip(sc: OddsScore | null | undefined): string {
  if (!sc) return "scorecard not read";
  if (sc.days === 0) return "untested · n=0 days";
  const v = oddsVersusBase(sc);
  const days = `n=${sc.days} day${sc.days === 1 ? "" : "s"}`;
  return !sc.tested || !v ? `untested · ${days}` : `${v === "better" ? "beats" : v === "worse" ? "behind" : "level with"} the base rate · ${days}`;
}

/** The sentences behind the table, for its Details and Copy for AI. */
export function oddsDetails(o: { rows: readonly OddsRow[]; sc: OddsScore | null | undefined; expiry: string; symbol: string; spot: number | null; readAt: string | null; next: boolean }): string[] {
  const { rows, sc } = o;
  return [
    `${o.symbol === "$SPX" ? "S&P 500" : o.symbol}, expiry ${fullDate(o.expiry)}${o.spot != null ? `, from ${o.spot}` : ""}; option data read ${o.readAt ?? "at an unknown time"}.${o.next ? " The market is closed, so the odds are for the next session." : ""}`,
    "Touch: the chance of trading at the level at least once before the close if the price only wandered at random at the move options price. It has no view on direction.",
    "Record: of past levels given odds in the same range each morning, the share that were reached, with n, the number of levels scored. The odds in this table are redrawn through the day; the record is of the morning's.",
    !sc ? "The scorecard was not read: the settle ledger did not answer."
      : sc.days === 0 ? `No day is scored yet. Each session's morning odds are scored after its close; they stay untested until ${sc.minDays} days are scored.`
      : `Scorecard over ${sc.days} scored day${sc.days === 1 ? "" : "s"} and ${sc.touch.n} levels${sc.tested ? "" : ` (${sc.minDays} days are needed before it is called tested)`}: Brier score ${sc.touch.brier ?? "n/a"}, against ${sc.touch.brierBaseRate ?? "n/a"} for always stating the base rate; lower is better.`,
    ...(sc?.touch.buckets ?? []).filter((b) => b.n > 0).map((b) => `Stated ${Math.round(b.lo * 100)}% to ${Math.round(b.hi * 100)}%: said ${oddsPct(b.stated ?? 0)} on average, happened ${oddsPct(b.observed ?? 0)} (n=${b.n}).`),
    ...rows.map((r) => `${r.name} ${Math.round(r.price)}: ${r.away}; touch ${r.touchText}${r.touchedToday ? "; traded earlier today" : ""}${r.record ? `; levels given ${Math.round(r.record.lo * 100)}% to ${Math.round(r.record.hi * 100)}% were reached ${oddsPct(r.record.observed)} of the time (n=${r.record.n})` : ""}.`),
  ];
}
