// When a header quote is a trade from outside the regular session, it says so, with the regular close beside
// it (owner, 2026-12-06: the header read SPY 723.29 at -0.66% while the Chart tab read 728.11 at -1.50%; both
// were right: 728.11 was the close, 723.29 the last after-hours trade, its change measured from that close).
// Pure.

export interface OffHoursNote { label: string; title: string }

/**
 * `last`: the latest trade of any session. `regularLast`: the last regular-session trade. `sessionOpen`:
 * the regular session is trading now. Null when the quote is a regular-session price or nothing can be said.
 */
export function offHoursNote(last: number | null | undefined, regularLast: number | null | undefined, sessionOpen: boolean): OffHoursNote | null {
  if (sessionOpen || last == null || regularLast == null || !(last > 0) || !(regularLast > 0)) return null;
  if (Math.abs(last - regularLast) < 0.005) return null;
  const close = regularLast.toFixed(2), since = (last / regularLast - 1) * 100;
  const move = `${since >= 0 ? "+" : ""}${since.toFixed(2)}%`;
  return {
    // Short, so the header stays on one line on a laptop (seen live 2026-12-06: the long form wrapped to three). The move since the close is in the title.
    label: `off hours · closed ${close}`,
    title: `The price shown is the latest trade outside the regular session. The regular session closed at ${close}; the price is ${move} from that close.`,
  };
}
