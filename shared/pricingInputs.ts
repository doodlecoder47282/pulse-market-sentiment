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
// Yields: the fund's own published figure, or, for a company, four times its latest declared quarterly dividend over the
// price the caller's option chain carries (Schwab's), so no price is typed in here. The dividend is treated as paid
// evenly through the year; the ex-dividend date is not modelled. For any other ticker the yield is not read and 0 is used, and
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
  quotedPct: 1.16, asOf: "2026-12-23", what: "S&P 500 index dividend yield", source: "State Street, SPY fund page",
  url: "https://www.ssga.com/us/en/intermediary/etfs/state-street-sp-500-etf-trust-spy",
};
const RUSSELL: DatedInput = {
  quotedPct: 1.0, asOf: "2026-11-30", what: "IWM trailing 12-month yield", source: "iShares, IWM fund page",
  url: "https://www.ishares.com/us/products/239710/ishares-russell-2000-etf",
};
/** A company's latest declared regular dividend, from its own release. */
export interface DeclaredDividend { perQuarter: number; asOf: string; source: string; url: string }
const ALPHABET: DeclaredDividend = { perQuarter: 0.22, asOf: "2026-10-28", source: "Alphabet's third-quarter release on SEC EDGAR", url: "https://www.sec.gov/Archives/edgar/data/1652044/000165204426000080/googexhibit991q32026.htm" };
const DECLARED: Readonly<Record<string, DeclaredDividend>> = {
  AAPL: { perQuarter: 0.27, asOf: "2026-11-02", source: "Apple's release", url: "https://www.apple.com/newsroom/2026/11/apple-reports-fourth-quarter-results/" },
  MSFT: { perQuarter: 0.98, asOf: "2026-12-02", source: "Microsoft's release", url: "https://news.microsoft.com/source/2026/12/02/microsoft-announces-quarterly-dividend-30/" },
  META: { perQuarter: 0.525, asOf: "2026-12-03", source: "Meta's release", url: "https://investor.atmeta.com/investor-news/press-release-details/2026/Meta-Announces-Quarterly-Cash-Dividend-f5cb64357/default.aspx" },
  NVDA: { perQuarter: 0.25, asOf: "2026-11-17", source: "NVIDIA's release", url: "https://nvidianews.nvidia.com/news/nvidia-announces-financial-results-for-third-quarter-fiscal-2027" },
  GOOGL: ALPHABET, GOOG: ALPHABET,
  // A company that says it pays none: a sourced zero. The page has no date, so `asOf` is the day it was read.
  TSLA: { perQuarter: 0, asOf: "2026-12-27", source: "Tesla's investor FAQ", url: "https://ir.tesla.com/node/16" },
};
// Looked for on December 27, 2026 and not found on an official page: QQQ (Invesco), NDX (Nasdaq)
// and AMZN (Amazon's investor FAQ gave no answer).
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
/** The company's declared dividend; null when none is read. */
export const declaredFor = (symbol: string | null | undefined): DeclaredDividend | null => (Object.hasOwn(DECLARED, root(symbol)) ? DECLARED[root(symbol)] : null);
/** Dividend yield for a chain's underlying (decimal) at the chain's price; 0 when none is read, or a company's price is missing. */
export function dividendYieldFor(symbol: string | null | undefined, spot: number | null | undefined): number {
  const y = yieldInputFor(symbol), d = declaredFor(symbol);
  if (y) return y.quotedPct / 100;
  return d && spot != null && spot > 0 ? (4 * d.perQuarter) / spot : 0;
}

/** False when 0 stands in for a yield that was not read (or a company's price is missing). */
export function yieldRead(symbol: string | null | undefined, spot: number | null | undefined): boolean {
  const d = declaredFor(symbol);
  return yieldInputFor(symbol) != null || (d != null && (d.perQuarter === 0 || (spot != null && spot > 0)));
}
/** "q 1.16%", or "q not read": never a bare 0% for a yield nobody read. */
export const yieldShort = (symbol: string | null | undefined, spot: number | null | undefined, q: number): string => (yieldRead(symbol, spot) ? `q ${(q * 100).toFixed(2)}%` : "q not read");

/** Whole days since the source's date. */
export const inputAgeDays = (i: { asOf: string }, nowMs: number): number => Math.max(0, Math.floor((nowMs - Date.parse(`${i.asOf}T00:00:00Z`)) / 86_400_000));
export const inputOld = (i: { asOf: string }, nowMs: number): boolean => inputAgeDays(i, nowMs) > INPUT_OLD_DAYS;

const oldNote = (i: { asOf: string }, nowMs: number) => (inputOld(i, nowMs) ? ` Old: ${inputAgeDays(i, nowMs)} days since that date (over ${INPUT_OLD_DAYS}).` : "");

/** One line for Details and Copy for AI: both inputs with their dates and sources. */
export function pricingInputsLine(symbol: string | null | undefined, nowMs: number, spot?: number | null): string {
  const y = yieldInputFor(symbol), d = declaredFor(symbol);
  const rate = `Interest rate ${(PRICING_RATE * 100).toFixed(2)}%, from ${RATE_INPUT.what} ${RATE_INPUT.quotedPct.toFixed(2)}% on ${fullDate(RATE_INPUT.asOf)} (${RATE_INPUT.source}).${oldNote(RATE_INPUT, nowMs)}`;
  const div = y ? `Dividend yield ${y.quotedPct.toFixed(2)}%, the ${y.what} on ${fullDate(y.asOf)} (${y.source}).${oldNote(y, nowMs)}`
    : d && d.perQuarter === 0 ? `Dividend yield 0%: the company says it has never declared a dividend (${d.source}, read on ${fullDate(d.asOf)}).${oldNote(d, nowMs)}`
    : d ? `Dividend yield ${spot != null && spot > 0 ? `${(dividendYieldFor(symbol, spot) * 100).toFixed(2)}%` : "not worked out (no price)"}: four times the $${String(d.perQuarter).padEnd(4, "0")} quarterly dividend declared on ${fullDate(d.asOf)}, over the price (${d.source}).${oldNote(d, nowMs)}`
    : `Dividend yield not read for ${root(symbol) || "this ticker"}: 0 is used.`;
  return `${rate} ${div} Both are entered by hand.`;
}
