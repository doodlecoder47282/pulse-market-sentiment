// One gamma weighting (master list X15). The levels on the card count open interest alone: positions as of the
// last close, the standard notional-gamma measure. Today's trading is not in open interest until tomorrow, so
// the same levels with a quarter of the session's volume added are shown beside them, by name, when they
// differ. Two questions, two named answers; neither is folded into the other.

import { levelCalcWord } from "@shared/levelPlainName";
import { etDayTimeLabel } from "@shared/etTime";

export interface OiOnlyLevels { ceiling: number | null; floor: number | null; turningPoint: number | null; atSpot?: string | null }

const n = (v: number | null | undefined) => (v == null ? "none" : Math.round(v).toLocaleString("en-US"));

/** The served levels, for comparing with the with-volume ones. */
export interface ServedLevels { ceiling: number | null; floor: number | null; turningPoint: number | null }

export function WithVolumeCompare({ served, withVolume, fallback, intraday, volume, testId }: { served: ServedLevels; withVolume: OiOnlyLevels | null | undefined; fallback?: string | null; intraday?: boolean; volume?: number | null; testId: string }) {
  if (fallback) {
    return <p className="text-xs text-amber-300" data-testid={testId}>Open interest is not posted for enough of these contracts, so the levels above count the session's trading volume as well. They will be re-read on open interest alone once it is posted.</p>;
  }
  const basis = <>The levels above count open interest alone: positions as of the last close.</>;
  if (!withVolume) return <p className="text-xs text-muted-foreground" data-testid={testId}>{basis}</p>;
  // Schwab reports the session's volume as zero once the session is over: nothing was measured, so nothing is claimed.
  if (!intraday && !(volume != null && volume > 0)) return <p className="text-xs text-muted-foreground" data-testid={testId}>{basis} The session's trading volume is not available after the close, so there is no with-trading reading to compare.</p>;
  const r = (v: number | null | undefined) => (v == null ? null : Math.round(v));
  const same = r(served.ceiling) === r(withVolume.ceiling) && r(served.floor) === r(withVolume.floor) && r(served.turningPoint) === r(withVolume.turningPoint);
  if (same) return <p className="text-xs text-muted-foreground" data-testid={testId}>{basis} Adding {intraday ? "today's" : "the last session's"} trading volume does not move them.</p>;
  return (
    <p className="text-xs text-muted-foreground" data-testid={testId}>
      {basis} Including {intraday ? "today's" : "the last session's"} trading (a quarter of its volume added): {levelCalcWord("net-calming-above")} {n(withVolume.ceiling)} · {levelCalcWord("net-zero")} {n(withVolume.turningPoint)} · {levelCalcWord("net-calming-below")} {n(withVolume.floor)}.
      {" "}Trading is not position: a contract bought and sold again counts twice.
    </p>
  );
}

export interface OptionDataFactsView { readAtMs: number | null; pricedAsOfMs: number | null; contractsPriced: number | null; contractsUnpriced: number | null; openInterest: number | null; volume: number | null; levelsHeldSinceMs?: number | null; intraday?: boolean; fetchedAtMs?: number | null; indexQuoteTime?: boolean }

const big = (v: number | null | undefined) => (v == null ? "not read" : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${Math.round(v / 1e3)}K` : String(Math.round(v)));

/** The inputs behind the levels, in one line: when a level moves, this shows which input moved with it. */
export function OptionDataFacts({ facts, testId }: { facts: OptionDataFactsView | null | undefined; testId: string }) {
  if (!facts) return null;
  const parts: string[] = [];
  // Two different times (seen live 2026-11-29: "read Nov 27, 1:38 PM" beside a volume that had just changed):
  // when the index itself last traded, and when the option quotes were fetched. Overnight the second moves on.
  // "Index last priced" only when that time is the index's own quote time, not our receive time standing in for it.
  if (facts.readAtMs != null && facts.indexQuoteTime) parts.push(`index last priced ${etDayTimeLabel(facts.readAtMs)}`);
  if (facts.fetchedAtMs != null) parts.push(`option quotes fetched ${etDayTimeLabel(facts.fetchedAtMs)}`);
  if (facts.pricedAsOfMs != null && facts.readAtMs != null && Math.abs(facts.pricedAsOfMs - facts.readAtMs) > 5 * 60_000) parts.push(`priced as of ${etDayTimeLabel(facts.pricedAsOfMs)}`);
  if (facts.contractsPriced != null) parts.push(`${facts.contractsPriced.toLocaleString("en-US")} contracts priced${facts.contractsUnpriced ? `, ${facts.contractsUnpriced.toLocaleString("en-US")} not` : ""}`);
  parts.push(`open interest ${big(facts.openInterest)}`);
  // Outside the session the chain's volume is the last session's, not "today's".
  parts.push(`${facts.intraday ? "today's volume" : "the last session's volume"} ${big(facts.volume)}`);
  // Levels kept from an earlier read: these figures are the latest read's, so say which is which.
  if (facts.levelsHeldSinceMs != null) {
    return <p className="text-xs text-muted-foreground" data-testid={testId}>The levels above were last worked out at {etDayTimeLabel(facts.levelsHeldSinceMs)} and are kept while the option data is unchanged. Option data: {parts.join(" · ")}.</p>;
  }
  return <p className="text-xs text-muted-foreground" data-testid={testId}>Option data behind these levels: {parts.join(" · ")}.</p>;
}
