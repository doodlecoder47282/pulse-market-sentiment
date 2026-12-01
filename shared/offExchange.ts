/**
 * offExchange.ts: off-exchange ("dark pool") price levels worked out from the desk's own reads.
 *
 * What goes in. Schwab's quote for a stock names its last trade: price, size, time and the venue's market
 * identifier code (quote.lastMICId). Every time the desk reads a quote it sees at most one trade, the latest.
 * A trade whose venue is one of FINRA's reporting facilities was executed off an exchange (a dark pool, a
 * wholesaler or another broker's own book) and only reported to the tape through that facility.
 *
 * What comes out. The off-exchange trades the desk happened to see, added up by price: dollars, shares and
 * the number of trades at each price step, largest first. This is a SAMPLE, not the full tape: the desk sees
 * one trade per read, so most trades are never seen, and tickers the desk reads more often are sampled more.
 * The result says how many trades it rests on and over which days. It is a count of where sampled
 * off-exchange trading happened, not a forecast and not a claim about who traded or why.
 *
 * Only trades timed inside the regular session are kept (server/offExchangeStore.ts): outside it nearly every
 * trade reports through these facilities.
 *
 * What it cannot say. A reporting facility is not an execution venue: the code tells you the trade was off
 * exchange, not which dark pool. Trade conditions (late reports, average-price trades, corrections) are not
 * in the quote, so they cannot be excluded.
 */

/** FINRA facilities that report off-exchange trades in exchange-listed stocks (ISO 10383 codes). */
export const OFF_EXCHANGE_MICS: Record<string, string> = {
  FINN: "FINRA/Nasdaq TRF Carteret",
  FINC: "FINRA/Nasdaq TRF Chicago",
  FINY: "FINRA/NYSE TRF",
  XADF: "FINRA Alternative Display Facility",
};

export function isOffExchangeMic(mic: string | null | undefined): boolean {
  return typeof mic === "string" && Object.prototype.hasOwnProperty.call(OFF_EXCHANGE_MICS, mic.trim().toUpperCase());
}

export interface SampledPrint { tradeMs: number; price: number; size: number; mic: string | null }

/** A trade worth keeping: a real time, price and size. The same trade read twice is one print (the store's key). */
export function validPrint(p: { tradeMs: unknown; price: unknown; size: unknown }): boolean {
  const n = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x > 0;
  return n(p.tradeMs) && n(p.price) && n(p.size);
}

/** The price step levels are grouped by: wide enough to gather prints, narrow enough to be a level. */
export function priceStep(price: number): number {
  if (!(price > 0)) return 1;
  if (price < 20) return 0.25;
  if (price < 100) return 0.5;
  if (price < 500) return 1;
  if (price < 2000) return 5;
  return 10;
}

export interface OffExchangeLevel { price: number; notional: number; shares: number; trades: number }
export interface OffExchangeLevels {
  step: number | null;
  levels: OffExchangeLevel[];
  /** What the levels rest on. */
  sample: { prints: number; offExchangePrints: number; offExchangeNotional: number; firstMs: number | null; lastMs: number | null; days: number };
  /** Every venue code seen with its count, so an unexpected code is visible rather than silently dropped. */
  venues: Array<{ mic: string; prints: number; offExchange: boolean }>;
}

const etDay = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(ms));

/** Pure: sampled prints in, the largest off-exchange price levels out. */
export function offExchangeLevels(prints: SampledPrint[], top = 3): OffExchangeLevels {
  const good = prints.filter(validPrint);
  const off = good.filter((p) => isOffExchangeMic(p.mic));
  const venueCount = new Map<string, number>();
  for (const p of good) { const k = (p.mic ?? "").trim().toUpperCase() || "(none given)"; venueCount.set(k, (venueCount.get(k) ?? 0) + 1); }
  const venues = Array.from(venueCount.entries()).map(([mic, n]) => ({ mic, prints: n, offExchange: isOffExchangeMic(mic) })).sort((a, b) => b.prints - a.prints || a.mic.localeCompare(b.mic));
  const times = good.map((p) => p.tradeMs);
  const sample = {
    prints: good.length, offExchangePrints: off.length,
    offExchangeNotional: off.reduce((s, p) => s + p.price * p.size, 0),
    firstMs: times.length ? Math.min(...times) : null, lastMs: times.length ? Math.max(...times) : null,
    days: new Set(off.map((p) => etDay(p.tradeMs))).size,
  };
  if (!off.length) return { step: null, levels: [], sample, venues };
  // One step for the whole set, from the median off-exchange price, so every level is on the same grid.
  const sorted = off.map((p) => p.price).sort((a, b) => a - b);
  const step = priceStep(sorted[Math.floor(sorted.length / 2)]);
  const by = new Map<number, OffExchangeLevel>();
  for (const p of off) {
    const price = Math.round(Math.round(p.price / step) * step * 100) / 100;
    const l = by.get(price) ?? { price, notional: 0, shares: 0, trades: 0 };
    l.notional += p.price * p.size; l.shares += p.size; l.trades += 1;
    by.set(price, l);
  }
  const levels = Array.from(by.values()).sort((a, b) => b.notional - a.notional || a.price - b.price).slice(0, Math.max(1, top));
  return { step, levels, sample, venues };
}

/** Fewer sampled off-exchange trades than this is too few to call a level; the card says so with the count. */
export const OFF_EXCHANGE_MIN_PRINTS = 30;

/** The sentence that goes with the levels: what they rest on, in plain words. */
export function offExchangeBasis(r: OffExchangeLevels): string {
  const s = r.sample;
  if (!s.prints) return "No trades have been sampled for this ticker yet. The desk records the last trade each time it reads this ticker's quote.";
  // Said by code, not by conclusion: until a live day's venue list has been checked, an unexpected code from
  // the feed would look the same as "no off-exchange trading".
  if (!s.offExchangePrints) return `${s.prints.toLocaleString("en-US")} sampled trade${s.prints === 1 ? "" : "s"}, none carrying a FINRA facility code (${Object.keys(OFF_EXCHANGE_MICS).join(", ")}).`;
  const few = s.offExchangePrints < OFF_EXCHANGE_MIN_PRINTS ? ` Too few to call a level (under ${OFF_EXCHANGE_MIN_PRINTS}).` : "";
  return `From ${s.offExchangePrints.toLocaleString("en-US")} off-exchange trade${s.offExchangePrints === 1 ? "" : "s"} the desk saw on ${s.days} day${s.days === 1 ? "" : "s"}, out of ${s.prints.toLocaleString("en-US")} trades sampled. A sample of the tape (one trade per quote read), not all of it.${few}`;
}
