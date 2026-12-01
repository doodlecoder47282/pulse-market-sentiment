// server/optionLevelRecord.ts
//
// Feeds the option-level record (shared/optionLevelRecord.ts): the morning map of each day from the map
// ledger (odte_map_days.first_json) against the stored 1-minute index bars (the same bars the level record
// and the protocol replay read). Read-only, no message, no order. Off in the demo edition.
//
// Two definitions of the levels are never added into one tally (as in ledgerSummary): the record shown is
// for the measure in use (open interest alone, from 2026-11-30); days mapped on the earlier measure (open
// interest plus a quarter of the day's volume) are counted apart and named.

import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { sessionsOf } from "../shared/protocolReplay";
import type { IntraBar } from "../shared/levelBoard";
import { buildOptionLevelParts, buildOptionLevelComparison, type OptionLevelComparison, optionLevelRule, planOfRow, OPTION_LEVEL_RECORD_VERSION, type MapDayPlan, type OptionLevelRecordPart } from "../shared/optionLevelRecord";
import { getProtocolReplay } from "./protocolReplay";

const SYMBOL = "$SPX";
const CACHE_MS = 30 * 60_000;
const NEG_CACHE_MS = 60_000;

export interface OptionLevelRecordView {
  state: "ok" | "unavailable";
  reason: string | null;
  asOfMs: number;
  version: string;
  rule: string;
  /** The measure the card's levels use now. */
  current: OptionLevelRecordPart | null;
  /** Days mapped on the earlier measure, counted apart; null when there are none. */
  earlier: OptionLevelRecordPart | null;
  /** The same mornings graded on both measures (recorded from 2026-12-01); null until a day holds both. */
  comparison: OptionLevelComparison | null;
  dataNote: string | null;
}

let cache: { at: number; view: OptionLevelRecordView } | null = null;
let inFlight: Promise<OptionLevelRecordView> | null = null;

async function compute(nowMs: number): Promise<OptionLevelRecordView> {
  const base = { asOfMs: nowMs, version: OPTION_LEVEL_RECORD_VERSION, rule: optionLevelRule(), dataNote: null as string | null };
  if (editionFromEnv() === "demo") return { ...base, state: "unavailable", reason: "off in the demo edition: it keeps no map ledger", current: null, earlier: null, comparison: null };
  const rows = sqlite.prepare(`SELECT date_et, first_at, first_json FROM odte_map_days WHERE symbol = ? AND first_json IS NOT NULL ORDER BY date_et ASC`).all(SYMBOL) as any[];
  const plans = rows.map(planOfRow).filter((p): p is MapDayPlan => !!p);
  // The replay owns the refresh of the stored minute bars; asking for it first means every record reads the same bars.
  let dataNote: string | null = null;
  try { dataNote = (await getProtocolReplay(nowMs)).refreshNote; } catch (e: any) { dataNote = `the stored bars could not be refreshed (${String(e?.message ?? e).slice(0, 80)})`; }
  const minute: IntraBar[] = (sqlite.prepare(`SELECT t, o, h, l, c FROM index_minute_bars WHERE symbol = ? ORDER BY t ASC`).all(SYMBOL) as any[])
    .map((r) => ({ t: r.t, open: r.o, high: r.h, low: r.l, close: r.c }));
  const sessions = sessionsOf(minute);
  const parts = buildOptionLevelParts(plans, sessions, nowMs);
  const altRows = sqlite.prepare(`SELECT date_et, first_alt_at AS first_at, first_alt_json AS first_json FROM odte_map_days WHERE symbol = ? AND first_alt_json IS NOT NULL ORDER BY date_et ASC`).all(SYMBOL) as any[];
  const alts = altRows.map(planOfRow).filter((p): p is MapDayPlan => !!p);
  return { ...base, state: "ok", reason: null, ...parts, comparison: buildOptionLevelComparison(plans, alts, sessions, nowMs), dataNote };
}

export async function getOptionLevelRecord(nowMs: number = Date.now()): Promise<OptionLevelRecordView> {
  if (cache && nowMs - cache.at < (cache.view.state === "ok" ? CACHE_MS : NEG_CACHE_MS)) return cache.view;
  if (inFlight) return inFlight;
  inFlight = compute(nowMs).then((view) => { cache = { at: nowMs, view }; return view; }).finally(() => { inFlight = null; });
  return inFlight;
}
