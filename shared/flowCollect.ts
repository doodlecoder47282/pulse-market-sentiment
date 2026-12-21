// The option-activity collector's schedule (server/flowCollector.ts runs it). Pure.
//
// Owner direction, 2026-12-05: track option activity across every expiration and strike. The terminal already
// keeps volume per contract in five-minute steps from every chain it reads (shared/contractBuild.ts), but it
// only read chains its own panels needed: nothing past 100 days, and strikes near the price. A step can only
// be recorded while it happens, so the collector reads the rest on a clock for a short list of symbols.

/** Symbols collected every session. Others are recorded only while someone has them open. */
export const FLOW_SYMBOLS = ["SPY", "$SPX", "QQQ"] as const;
/**
 * The near ladder the terminal already reads (to 100 days), then these further windows, in calendar days. The last
 * runs to 1,200 days so SPY's chain is read to its last listed expiry (owner review, Dec 20, 2026, R-W5: "SPY lists out
 * to 2028 or 2029"); its long-dated expiries are few, so the window is one small request.
 */
export const FLOW_NEAR_DTE = 100;
export const FLOW_FAR_WINDOWS: ReadonlyArray<{ fromDte: number; toDte: number }> = [{ fromDte: 101, toDte: 200 }, { fromDte: 201, toDte: 400 }, { fromDte: 401, toDte: 1200 }];
/** One pass per step of the record. */
export const FLOW_EVERY_MS = 5 * 60_000;
/** Reads go on this long after the close, for the final totals (the record itself stops at 30 minutes). */
export const FLOW_AFTER_CLOSE_MS = 10 * 60_000;

/**
 * True when a pass is due: inside the regular session (or just after it), and a full interval since the last
 * pass started. `openMs`/`closeMs` are null on a day with no session.
 */
export function flowPassDue(nowMs: number, lastStartMs: number | null, openMs: number | null, closeMs: number | null): boolean {
  if (openMs == null || closeMs == null) return false;
  if (nowMs < openMs || nowMs > closeMs + FLOW_AFTER_CLOSE_MS) return false;
  return lastStartMs == null || nowMs - lastStartMs >= FLOW_EVERY_MS - 5_000;
}

/** Chain requests one pass makes when nothing is cached: an upper bound, for the request budget. */
export function flowPassRequests(symbols: number, nearSegments: number): number {
  return symbols * (nearSegments + FLOW_FAR_WINDOWS.length);
}
