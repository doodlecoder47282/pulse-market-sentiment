// Before-and-after for one gamma weighting (master list X15). The served levels count open interest plus a
// quarter of today's volume; this line shows the same three levels on open interest alone, the standard
// notional-gamma measure, so the size of the change is visible before the served levels switch to it.

import { etDayTimeLabel } from "@shared/etTime";

export interface OiOnlyLevels { ceiling: number | null; floor: number | null; turningPoint: number | null; atSpot?: string | null }

const n = (v: number | null | undefined) => (v == null ? "none" : Math.round(v).toLocaleString("en-US"));

export function OiOnlyCompare({ oiOnly, testId }: { oiOnly: OiOnlyLevels | null | undefined; testId: string }) {
  if (!oiOnly) return null;
  return (
    <p className="text-xs text-muted-foreground" data-testid={testId}>
      Counting open interest alone (no part of today's volume added): ceiling {n(oiOnly.ceiling)} · turning point {n(oiOnly.turningPoint)} · floor {n(oiOnly.floor)}.
      The levels above also count a quarter of today's volume; they are moving to open interest alone.
    </p>
  );
}

export interface OptionDataFactsView { readAtMs: number | null; pricedAsOfMs: number | null; contractsPriced: number | null; contractsUnpriced: number | null; openInterest: number | null; volume: number | null; levelsHeldSinceMs?: number | null; intraday?: boolean }

const big = (v: number | null | undefined) => (v == null ? "not read" : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${Math.round(v / 1e3)}K` : String(Math.round(v)));

/** The inputs behind the levels, in one line: when a level moves, this shows which input moved with it. */
export function OptionDataFacts({ facts, testId }: { facts: OptionDataFactsView | null | undefined; testId: string }) {
  if (!facts) return null;
  const parts: string[] = [];
  if (facts.readAtMs != null) parts.push(`read ${etDayTimeLabel(facts.readAtMs)}`);
  if (facts.pricedAsOfMs != null && facts.readAtMs != null && Math.abs(facts.pricedAsOfMs - facts.readAtMs) > 5 * 60_000) parts.push(`priced as of ${etDayTimeLabel(facts.pricedAsOfMs)}`);
  if (facts.contractsPriced != null) parts.push(`${facts.contractsPriced.toLocaleString("en-US")} contracts priced${facts.contractsUnpriced ? `, ${facts.contractsUnpriced.toLocaleString("en-US")} not` : ""}`);
  parts.push(`open interest ${big(facts.openInterest)}`);
  // Outside the session the chain's volume is the last session's, not "today's".
  parts.push(`${facts.intraday ? "today's volume" : "the last session's volume"} ${big(facts.volume)}`);
  // Levels kept from an earlier read: these figures are the latest read's, so say which is which.
  if (facts.levelsHeldSinceMs != null) {
    return <p className="text-xs text-muted-foreground" data-testid={testId}>The levels above are kept from the read at {etDayTimeLabel(facts.levelsHeldSinceMs)}, because the option data has not changed since. Latest option data: {parts.join(" · ")}.</p>;
  }
  return <p className="text-xs text-muted-foreground" data-testid={testId}>Option data behind these levels: {parts.join(" · ")}.</p>;
}
