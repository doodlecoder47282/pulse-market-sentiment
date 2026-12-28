// server/levelAlertSample.ts
//
// The Alerts sheet's sample for the demo edition (BATCAVE_EDITION=demo): the last completed session with three
// alerts sent, four held back, and push shown as not set up (the four APNs names missing), so every part of the
// sheet is drawn in CI. Made up for layout; labelled sample by the sheet. Built with the same words as the live
// loop (shared/levelAlertWords.ts), so the sample can never word an alert differently from a real one.

import { levelCalcName } from "../shared/levelPlainName";
import { etDate, etWallToEpochMs, isTradingDay, prevTradingDay, sessionCloseMs } from "../shared/exchangeCalendar";
import { alertBody, alertTitle, defaultAlertRules, type AlertEventFact, type LevelAlertRow } from "../shared/levelAlertWords";
import { APNS_ENV_NAMES } from "./apns";

const SYMBOL = "SPX";

/** The last session that has closed by nowMs. */
export function lastClosedSession(nowMs: number): string {
  let d = etDate(nowMs);
  for (let i = 0; i < 15; i++) {
    const close = isTradingDay(d) ? sessionCloseMs(d) : null;
    if (close != null && close <= nowMs) return d;
    d = prevTradingDay(d);
  }
  return d;
}

export function sampleLevelAlerts(nowMs: number = Date.now()): { session: string; rows: LevelAlertRow[]; rules: ReturnType<typeof defaultAlertRules>; push: { configured: false; missing: string[]; invalid: string[]; devices: number } } {
  const session = lastClosedSession(nowMs);
  const at = (h: number, m: number) => etWallToEpochMs(session, h * 60 + m);
  const ev = (kind: AlertEventFact["kind"], direction: AlertEventFact["direction"], back: boolean, levelKey: string, levelName: string, levelPrice: number): AlertEventFact => ({ kind, direction, back, levelKey, levelName, levelPrice });
  const notSetUp = { delivery: "not_set_up" as const, line: `Not pushed: push is not set up on the server (${APNS_ENV_NAMES.slice(0, -1).map((n) => `${n} missing`).join(", ")} and ${APNS_ENV_NAMES[APNS_ENV_NAMES.length - 1]} missing).` };
  const source = { expiry: session, asOfMs: at(9, 45) };
  let id = 100;
  const row = (status: "sent" | "held", reason: string | null, atMs: number, price: number, e: AlertEventFact): LevelAlertRow => ({
    id: id++, atMs, session, status, reason, symbol: SYMBOL, price, events: [e], title: alertTitle(SYMBOL, [e], atMs), body: alertBody([e], price, atMs),
    push: status === "sent" ? notSetUp : { delivery: "held", line: "Held back, so not pushed." }, source,
  });
  const rows: LevelAlertRow[] = [
    row("sent", null, at(13, 14), 6943.85, ev("CROSSED", "up", true, "turningPoint", levelCalcName("net-zero"), 6940)),
    row("held", "already_sent_this_session", at(12, 31), 6936.2, ev("CROSSED", "down", false, "turningPoint", levelCalcName("net-zero"), 6940)),
    row("held", "not_moved_away", at(11, 52), 6984.1, ev("REACHED", "up", false, "ceiling", levelCalcName("net-calming-above"), 6985)),
    row("sent", null, at(10, 42), 6934.4, ev("CROSSED", "down", false, "turningPoint", levelCalcName("net-zero"), 6940)),
    row("held", "returned_inside_hold", at(10, 18), 6941.5, ev("CROSSED", "down", false, "turningPoint", levelCalcName("net-zero"), 6940)),
    row("held", "not_picked", at(10, 5), 6950.4, ev("REACHED", "down", false, "magnet", levelCalcName("pin-near-price"), 6950)),
    row("sent", null, at(9, 47), 6984.6, ev("REACHED", "up", false, "ceiling", levelCalcName("net-calming-above"), 6985)),
  ];
  return { session, rows, rules: defaultAlertRules(), push: { configured: false, missing: [...APNS_ENV_NAMES], invalid: [], devices: 0 } };
}
