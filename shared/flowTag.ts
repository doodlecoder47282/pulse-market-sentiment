// Where an option's last trade sat against its quote. Pure.
//
// Found in the 2026-12-06 audit: the old rule allowed a cent of slack on both edges and tested the ask
// first, so on a one-cent-wide market (most SPY, QQQ and large-stock options) a trade AT THE BID was within
// the slack of the ask and could be filed "at the ask" (bid 0.05, ask 0.06, last 0.05 gave AT_ASK). That
// moved dollars between the two sides of the flow sentence and could flip the direction call's flow vote.
// Prices are compared exactly, in hundredths of a cent, and a quote that cannot place the trade says so.

export type QuoteTag = "ABOVE_ASK" | "AT_ASK" | "AT_BID" | "BELOW_BID" | "MID";
export interface QuoteSideRead { tag: QuoteTag; /** false: the quote could not place the trade (no last, no ask, or a crossed quote); the tag is then "MID" by default and must not be read as "the middle". */ known: boolean }

const ticks = (x: number) => Math.round(x * 10_000);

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
  if (l === a) return { tag: "AT_ASK", known: true };
  if (b > 0 && l === b) return { tag: "AT_BID", known: true };
  return { tag: "MID", known: true };
}
