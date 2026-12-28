// The interest rate and dividend yields behind every option figure (gamma, vanna, charm, delta, the turning point and
// volatility solved from a quote). Pure. One source: no other file types a rate or a yield in.
//
// Each value is copied by hand from the page named beside it, with the date that page gave, and is called old after
// INPUT_OLD_DAYS. To refresh one: open its page, copy the figure and its date here, and run
// tests/quant/pricing-inputs.test.ts.
//
// Rate: SOFR, the overnight rate on loans backed by Treasuries, from the New York Fed. It is quoted as simple interest
// on a 360-day year; the formulas want a continuous rate on 365 days: 365 x ln(1 + SOFR / 360).
// The terminal also stores SOFR from FRED (server/fredClient.ts), but that feed is marked "never a price/options/sizing
// input", so it is not used here.
// Yields: only where the fund's own page gave a figure. For any other ticker the yield is not read and 0 is used, and
// the Details say so.
import { fullDate } from "./fullDate";

export interface DatedInput {
  /** The figure as the source prints it, percent. */
  quotedPct: number;
  /** The date the source gives for it, YYYY-MM-DD. */
  asOf: string;
  what: string;
  source: string;
  url: string;
}

export const INPUT_OLD_DAYS = 90;

export const RATE_INPUT: DatedInput = {
  quotedPct: 4.19, asOf: "2026-12-23", what: "SOFR", source: "Federal Reserve Bank of New York, on FRED",
  url: "https://fred.stlouisfed.org/series/SOFR",
};
const SP500: DatedInput = {
  quotedPct: 1.16, asOf: "2026-12-01", what: "S&P 500 index dividend yield", source: "State Street, SPY fund page",
  url: "https://www.ssga.com/us/en/intermediary/etfs/state-street-sp-500-etf-trust-spy",
};
const RUSSELL: DatedInput = {
  quotedPct: 1.0, asOf: "2026-11-30", what: "IWM trailing 12-month yield", source: "iShares, IWM fund page",
  url: "https://www.ishares.com/us/products/239710/ishares-russell-2000-etf",
};
const YIELD_INPUTS: Readonly<Record<string, DatedInput>> = { SPX: SP500, SPXW: SP500, XSP: SP500, SPY: SP500, GSPC: SP500, RUT: RUSSELL, RUTW: RUSSELL, IWM: RUSSELL };

/** SOFR (percent, simple, 360-day year) as a continuous rate on a 365-day year. */
export const continuousRate = (sofrPct: number): number => 365 * Math.log(1 + sofrPct / 100 / 360);

/** The rate every option formula uses. */
export const PRICING_RATE = continuousRate(RATE_INPUT.quotedPct);
/** The S&P 500 dividend yield (SPX, SPXW, XSP, SPY). */
export const SP500_YIELD = SP500.quotedPct / 100;

const root = (s: string | null | undefined) => String(s ?? "").toUpperCase().replace(/^[$^]/, "").replace(/\.X$/, "");
/** The dated yield for a ticker; null when none is read. */
export const yieldInputFor = (symbol: string | null | undefined): DatedInput | null => (Object.hasOwn(YIELD_INPUTS, root(symbol)) ? YIELD_INPUTS[root(symbol)] : null);
/** Dividend yield for a chain's underlying (decimal); 0 when none is read. */
export const dividendYieldFor = (symbol: string | null | undefined): number => (yieldInputFor(symbol)?.quotedPct ?? 0) / 100;

/** Whole days since the source's date. */
export const inputAgeDays = (i: DatedInput, nowMs: number): number => Math.max(0, Math.floor((nowMs - Date.parse(`${i.asOf}T00:00:00Z`)) / 86_400_000));
export const inputOld = (i: DatedInput, nowMs: number): boolean => inputAgeDays(i, nowMs) > INPUT_OLD_DAYS;

const oldNote = (i: DatedInput, nowMs: number) => (inputOld(i, nowMs) ? ` Old: ${inputAgeDays(i, nowMs)} days since that date (over ${INPUT_OLD_DAYS}).` : "");

/** One line for Details and Copy for AI: both inputs with their dates and sources. */
export function pricingInputsLine(symbol: string | null | undefined, nowMs: number): string {
  const y = yieldInputFor(symbol);
  const rate = `Interest rate ${(PRICING_RATE * 100).toFixed(2)}%, from ${RATE_INPUT.what} ${RATE_INPUT.quotedPct.toFixed(2)}% on ${fullDate(RATE_INPUT.asOf)} (${RATE_INPUT.source}).${oldNote(RATE_INPUT, nowMs)}`;
  const div = y ? `Dividend yield ${y.quotedPct.toFixed(2)}%, the ${y.what} on ${fullDate(y.asOf)} (${y.source}).${oldNote(y, nowMs)}`
    : `Dividend yield not read for ${root(symbol) || "this ticker"}: 0 is used.`;
  return `${rate} ${div} Both are entered by hand.`;
}
