// Where an option's last trade sat against its quote. Pure.
//
// Found in the 2026-12-06 audit: the old rule allowed a cent of slack on both edges and tested the ask
// first, so on a one-cent-wide market (most SPY, QQQ and large-stock options) a trade AT THE BID was within
// the slack of the ask and could be filed "at the ask" (bid 0.05, ask 0.06, last 0.05 gave AT_ASK). That
// moved dollars between the two sides of the flow sentence and could flip the direction call's flow vote.
// A trade now counts as at an edge when it is on it, or within a small slack of it AND nearer to it than to
// the other edge. The slack is a fifth of the spread, at most one cent: nothing on a one- or two-cent market
// (exact match only), a full cent from a five-cent spread up, which keeps the old rule's legitimate use (a
// quote that moved a cent after the trade on a wide market). A quote that cannot place the trade says so.

export type QuoteTag = "ABOVE_ASK" | "AT_ASK" | "AT_BID" | "BELOW_BID" | "MID";
export interface QuoteSideRead { tag: QuoteTag; /** false: the quote could not place the trade (no last, no ask, or a crossed quote); the tag is then "MID" by default and must not be read as "the middle". */ known: boolean }

const ticks = (x: number) => Math.round(x * 10_000);
/** One cent, in ten-thousandths of a dollar. */
export const SLACK_MAX_TICKS = 100;
export const SLACK_SPREAD_SHARE = 0.2;

export function quoteTag(last: number, bid: number, ask: number): QuoteSideRead {
  const ok = (x: number) => typeof x === "number" && Number.isFinite(x);
  if (!ok(last) || !ok(bid) || !ok(ask) || !(last > 0) || !(ask > 0) || bid < 0) return { tag: "MID", known: false };
  const l = ticks(last), b = ticks(bid), a = ticks(ask);
  if (a < b) return { tag: "MID", known: false };
  if (l > a) return { tag: "ABOVE_ASK", known: true };
  // A bid of zero is no bid: a trade under the ask there is somewhere below it, never "at the bid".
  if (b > 0 && l < b) return { tag: "BELOW_BID", known: true };
  // Bid and ask the same price: the trade is at both, which is neither side.
  if (a === b) return { tag: "MID", known: true };
  const slack = Math.min(SLACK_MAX_TICKS, Math.floor((a - b) * SLACK_SPREAD_SHARE));
  const toAsk = a - l, toBid = l - b;
  if (toAsk <= slack && toAsk < toBid) return { tag: "AT_ASK", known: true };
  if (b > 0 && toBid <= slack && toBid < toAsk) return { tag: "AT_BID", known: true };
  return { tag: "MID", known: true };
}
