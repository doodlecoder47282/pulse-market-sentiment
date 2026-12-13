// Where one read's last trade sat against the quote at that read: the side rule behind every "at ask" / "at bid"
// figure on the flow screens. One rule, used by server/flow.ts classifyAggressor (the put/call flow panel) and by
// the premium sums of the Net premium, Flow Tide and Contract chart panels (shared/netPremium.ts).
//
// It is the last trade only, against the quote at the read: an estimate of a whole step's side, never a count of
// trades. The rule:
//   - quote or last price missing (or ask below bid, or no positive last)  -> "noquote"
//   - last >= ask - eps, or above the middle by more than eps              -> "ask"
//   - last <= bid + eps, or below the middle by more than eps              -> "bid"
//   - within eps of the middle                                             -> "between"
// eps = max(0.01, 0.02 x spread).

export type PrintSide = "ask" | "bid" | "between" | "noquote";

export const PRINT_SIDE_RULE =
  "Side of a step: its last trade against the quote at the same read. At or near the ask, or above the middle of the quote, counts as at the ask; at or near the bid, or below the middle, counts as at the bid; within a hair of the middle counts as between (the hair is one fiftieth of the spread, at least 1 cent). It is one trade standing for the whole step: an estimate, not trade by trade.";

export function printSide(c: { bid?: number | null; ask?: number | null; last?: number | null }): PrintSide {
  const bid = c.bid ?? NaN, ask = c.ask ?? NaN, last = c.last ?? NaN;
  if (!(Number.isFinite(bid) && Number.isFinite(ask) && ask > 0 && ask >= bid && Number.isFinite(last) && last > 0)) return "noquote";
  const spread = Math.max(0, ask - bid);
  const eps = Math.max(0.01, 0.02 * spread);
  const mid = (bid + ask) / 2;
  if (last >= ask - eps) return "ask";
  if (last <= bid + eps) return "bid";
  if (last > mid + eps) return "ask";
  if (last < mid - eps) return "bid";
  return "between";
}
