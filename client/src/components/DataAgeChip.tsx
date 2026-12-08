/**
 * DataAgeChip.tsx: thin wrapper over DataStateChip, kept so existing callers
 * (<DataAgeChip asOfMs stale maxAgeMs label />) keep working. One chip, one
 * state vocabulary (shared/dataState.ts): a missing asOf renders
 * "unavailable", the server stale flag or an age past maxAgeMs renders
 * "stale", otherwise "ok" with the Schwab age.
 */
import DataStateChip, { dataStateChipView } from "./DataStateChip";

export interface DataAgeChipProps {
  /** When Schwab produced the data, epoch ms (seconds are accepted and converted). */
  asOfMs: number | null | undefined;
  /** Server stale flag. */
  stale?: boolean | null;
  /** Server last-session flag (market closed, settled copy): shown as "last session", not stale by age. */
  lastSession?: boolean | null;
  /** Max age (ms) the server allows for this data right now; past it the chip reads "stale". */
  maxAgeMs?: number | null;
  /** Short label, e.g. "chain" (shown as the source before the age). */
  label?: string;
  className?: string;
}

export default function DataAgeChip({ asOfMs, stale, lastSession, maxAgeMs, label = "Schwab", className }: DataAgeChipProps) {
  const has = asOfMs != null && Number.isFinite(asOfMs);
  return (
    <DataStateChip
      state={has ? "ok" : "unavailable"}
      asOf={has ? asOfMs : null}
      stale={stale}
      lastSession={lastSession}
      maxAgeMs={maxAgeMs}
      source={label}
      showAge
      className={className}
      testId="data-age-chip"
    />
  );
}

/** The chip's words as plain text ("last session · chain 10h 28m"), aged at `now`: the same words the chip draws. */
export function dataAgeChipText({ asOfMs, stale, lastSession, maxAgeMs, label = "Schwab" }: Omit<DataAgeChipProps, "className">, now: number): string {
  const has = asOfMs != null && Number.isFinite(asOfMs);
  return dataStateChipView({ state: has ? "ok" : "unavailable", asOf: has ? asOfMs : null, stale, lastSession, maxAgeMs, source: label, showAge: true }, now).text;
}
