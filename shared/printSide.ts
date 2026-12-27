// Where one read's last trade sat against the quote at that read: the side rule behind every "at ask" / "at bid"
// figure on the flow screens. One rule, used by server/flow.ts classifyAggressor (the put/call flow panel) and by
// the premium sums of the Net premium, Flow Tide and Contract chart panels (shared/netPremium.ts).
//
// It is the last trade only, against the quote at the read: an estimate of a whole step's side, never a count of
// trades. The rule:
//   - quote or last price missing (or ask below bid, or no positive last)  -> "noquote"
//   - within eps of the ask AND nearer to it than to the bid (or past it)   -> "ask"
//   - within eps of the bid AND nearer to it than to the ask (or past it)   -> "bid"
//   - above / below the middle by more than eps                            -> "ask" / "bid"
//   - else (at the middle, or bid and ask the same price)                  -> "between"
// eps = max(0.01, 0.02 x spread).
// "Nearer" was added Dec 27, 2026 (docs/CALC_CHECK_2026-12-22.md F1): on a one-cent quote the cent of slack from the
// ask reached the bid, so a trade at the bid (1.00 by 1.01, last 1.00) counted as at the ask, and on a two-cent quote
// so did a trade at the middle. From five cents up the rule gives what it gave before; at three and four
// cents a trade a cent from an edge is at that edge every time (floating-point dust used to decide it). PRINT_SIDE_SQL
// (shared/netPremium.ts) is the same rule in SQL: change both together, and raise SIDE_RULE_VERSION.

export type PrintSide = "ask" | "bid" | "between" | "noquote";

/** Raised when the rule changes: totals saved by side carry it (server/premiumHistory.ts). 2 = the "nearer" test. */
export const SIDE_RULE_VERSION = 2;
/** Two distances closer than this are the same: cents in floating point. */
export const SIDE_TIE = 1e-9;

export const PRINT_SIDE_RULE =
  "Side of a step: its last trade against the quote at the same read. At or near the ask (and nearer to it than to the bid), or above the middle of the quote, counts as at the ask; at or near the bid, or below the middle, counts as at the bid; within a hair of the middle counts as between (the hair is one fiftieth of the spread, at least 1 cent). It is one trade standing for the whole step: an estimate, not trade by trade.";

export function printSide(c: { bid?: number | null; ask?: number | null; last?: number | null }): PrintSide {
  const bid = c.bid ?? NaN, ask = c.ask ?? NaN, last = c.last ?? NaN;
  if (!(Number.isFinite(bid) && Number.isFinite(ask) && ask > 0 && ask >= bid && Number.isFinite(last) && last > 0)) return "noquote";
  const spread = Math.max(0, ask - bid);
  const eps = Math.max(0.01, 0.02 * spread);
  const mid = (bid + ask) / 2;
  const toAsk = ask - last, toBid = last - bid;
  if (last >= ask - eps - SIDE_TIE && toAsk < toBid - SIDE_TIE) return "ask";
  if (last <= bid + eps + SIDE_TIE && toBid < toAsk - SIDE_TIE) return "bid";
  if (last > mid + eps) return "ask";
  if (last < mid - eps) return "bid";
  return "between";
}
