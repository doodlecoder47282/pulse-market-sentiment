// shared/openingReadFixture.ts
//
// A fixed example of each opening re-read state, for the demo edition only (server/openingRead.ts serves it at
// /api/models/opening-read?demoState=<state> when BATCAVE_EDITION=demo, and refuses it otherwise). The phone scan
// (tests/ux/phone-layout-scan.mjs Part D) asks for each one, so CI sees every state of the card at any hour.
// The rows are built around the sample map's own levels (or 7,000 when it is not read) and go through the same
// buildOpeningView the real reads do. Every example says it is one (`fixture`), and its Details say so.

import { etWallToEpochMs, isTradingDay, nextTradingDay } from "./exchangeCalendar";
import { buildOpeningView, type OpeningLevels, type OpeningRead, type OpeningRecordSummary, type OpeningView, type QuoteInput } from "./openingRead";
import { OPENING_READ_RULES_VERSION, READ_MARKS_MIN } from "./openingReadRules";

export const FIXTURE_STATES = ["before", "rereading", "locked", "moved", "chain_not_read", "stale", "context_missing", "closed"] as const;
export type FixtureState = (typeof FIXTURE_STATES)[number];

const step5 = (x: number) => Math.round(x / 5) * 5;

/** The example for `state` on `date` (a trading day), around `base` levels. */
export function openingFixture(state: FixtureState, date: string, base: Partial<OpeningLevels> | null): OpeningView {
  const spot = base?.spot ?? 7000;
  const lv = (o: Partial<OpeningLevels> = {}, readAtMs = 0): OpeningLevels => ({
    spot, expiry: date,
    ceiling: base?.ceiling ?? step5(spot + 40), floor: base?.floor ?? step5(spot - 40), turningPoint: base?.turningPoint ?? step5(spot - 10), magnet: base?.magnet ?? step5(spot),
    chainAsOfMs: readAtMs - 40_000, chainStale: false, strikeStep: base?.strikeStep ?? 5, ...o,
  });
  const q = (readAtMs: number, o: Partial<QuoteInput> = {}): QuoteInput => ({ state: "ok", value: 17.42, prevClose: 16.21, change: 1.21, readAtMs: readAtMs - 20_000, reason: null, note: null, ...o });
  const ten = (readAtMs: number, o: Partial<QuoteInput> = {}): QuoteInput => ({ state: "ok", value: 4.213, prevClose: 4.153, change: 6, readAtMs: readAtMs - 20_000, reason: null, note: "Schwab's $TNX read as the yield in percent", ...o });
  const read = (kind: OpeningRead["kind"], markMin: number, o: { levels?: Partial<OpeningLevels>; vix?: Partial<QuoteInput>; ten?: Partial<QuoteInput>; fail?: string; stale?: string } = {}): OpeningRead => {
    const readAtMs = etWallToEpochMs(date, markMin) + 25_000;
    const levels = lv(o.levels ?? {}, readAtMs);
    if (o.stale) levels.chainAsOfMs = readAtMs - 9 * 60_000;
    const c = levels.ceiling ?? spot + 40, f = levels.floor ?? spot - 40;
    return {
      dateEt: date, symbol: "$SPX", kind, markMin, readAtMs,
      state: o.fail ? "chain_not_read" : "ok", reason: o.fail ?? null, stale: !!o.stale, staleWhy: o.stale ?? null,
      levels: o.fail ? null : levels,
      flags: o.fail ? [] : [{ id: "contested-ceiling", text: "Ceiling contested" }, { id: "flow-level", text: `Flow level ${step5(spot).toLocaleString("en-US")}` }, ...(o.vix?.state ? [] : [{ id: "vix-up", text: "wider ranges" }]), ...(o.ten?.state ? [] : [{ id: "yield-up", text: "rates rising" }])],
      inputs: {
        flow: kind === "premarket" ? { state: "not_read", reason: "before the open: no volume since the open yet", atCeiling: null, atFloor: null, top: null, bandPrem: 0, strikes: 0 }
          : { state: "ok", reason: null, atCeiling: { strike: c, callVol: 1800, putVol: 2400, callPrem: 410_000, putPrem: 2_950_000 }, atFloor: { strike: f, callVol: 300, putVol: 5200, callPrem: 90_000, putPrem: 1_200_000 }, top: { strike: step5(spot), callVol: 9100, putVol: 8800, callPrem: 6_100_000, putPrem: 5_300_000, prem: 11_400_000, share: 0.31 }, bandPrem: 36_800_000, strikes: 96 },
        regime: { vix: q(readAtMs, o.vix), tenYear: ten(readAtMs, o.ten) },
        rulesVersion: OPENING_READ_RULES_VERSION,
      },
    };
  };
  const pre = read("premarket", 565, { levels: { ceiling: (base?.ceiling ?? step5(spot + 40)) - 25 } });
  const marksTo = (last: number, o: (m: number) => Parameters<typeof read>[2] = () => ({})) => READ_MARKS_MIN.filter((m) => m <= last).map((m) => read("mark", m, o(m)));
  const at = (min: number, s = 40) => etWallToEpochMs(date, min) + s * 1000;
  const record: OpeningRecordSummary = { sessions: 0, touches: 0, held: 0, broke: 0, rows: [], firstSession: null };
  let rows: OpeningRead[] = [];
  let nowMs = at(586);
  switch (state) {
    case "before": rows = [pre]; nowMs = at(9 * 60 + 31); break;
    case "rereading": rows = [pre, ...marksTo(585)]; nowMs = at(586); break;
    case "locked": rows = [pre, ...marksTo(600), read("watch", 605, { levels: { ceiling: (base?.ceiling ?? step5(spot + 40)) + 10 } })]; nowMs = at(606); break;
    case "moved": rows = [pre, ...marksTo(600), read("watch", 640, { levels: { ceiling: (base?.ceiling ?? step5(spot + 40)) + 50 } })]; nowMs = at(641); break;
    case "chain_not_read": rows = [pre, ...marksTo(580), read("mark", 585, { fail: "Option chain unavailable (Schwab answered 503)" })]; nowMs = at(586); break;
    case "stale": rows = [pre, ...marksTo(590, (m) => (m === 590 ? { stale: "the chain was 9 minutes old when read" } : {}))]; nowMs = at(591); break;
    case "context_missing": rows = [pre, ...marksTo(590, () => ({ vix: { state: "not_read", value: null, change: null, reason: "Schwab returned no $VIX quote" }, ten: { state: "not_read", value: null, change: null, reason: "Schwab returned no $TNX quote" } }))]; nowMs = at(591); break;
    case "closed": rows = [pre, ...marksTo(600)]; nowMs = at(16 * 60 + 30); break;
  }
  const v = buildOpeningView(rows, nowMs, { record, keptIn: "memory" });
  return { ...v, fixture: state, mapNow: state === "closed" || state === "before" ? { levels: lv({}, nowMs), readAtMs: nowMs, reason: null } : null };
}

/** The trading day the examples are set on: today when it is one, else the next. */
export function fixtureDate(todayEt: string): string {
  return isTradingDay(todayEt) ? todayEt : nextTradingDay(todayEt);
}
