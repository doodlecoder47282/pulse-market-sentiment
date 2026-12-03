// Which sector fund a ticker is read against in the direction call.
//
// A hand-kept list: the fund is the sector's exchange-traded fund (the semiconductor names use SMH, which
// follows them more closely than the broad technology fund). A ticker not listed has no sector here, and
// the card says so; nothing is guessed from a name. Funds and indexes themselves have none. Pure, no I/O.

export interface SectorFund { fund: string; name: string }

const GROUPS: Array<{ fund: string; name: string; tickers: string }> = [
  { fund: "SMH", name: "semiconductors", tickers: "NVDA AMD AVGO MU INTC QCOM SNDK WDC STX TSM ASML AMAT LRCX KLAC ARM SMCI MRVL ON TXN ENTG NXPI ADI MCHP TER" },
  { fund: "XLK", name: "technology", tickers: "AAPL MSFT ORCL CRM ADBE PLTR NOW CSCO IBM ACN INTU PANW CRWD SNOW DELL HPQ ANET SHOP NET DDOG" },
  { fund: "XLC", name: "communication services", tickers: "META GOOGL GOOG NFLX TMUS DIS CMCSA WBD CHTR T VZ EA TTWO RBLX SPOT" },
  { fund: "XLY", name: "consumer discretionary", tickers: "AMZN TSLA HD MCD LOW NKE SBUX BKNG CMG ABNB MAR F GM RIVN LCID DKNG LULU ROST TJX" },
  { fund: "XLP", name: "consumer staples", tickers: "COST WMT PG KO PEP PM MDLZ MO CL KMB TGT KR" },
  { fund: "XLF", name: "financials", tickers: "JPM BRK.B BRK/B V MA BAC WFC GS MS C AXP SCHW BLK COIN HOOD SOFI AFRM PYPL" },
  { fund: "XLV", name: "health care", tickers: "LLY UNH JNJ ABBV MRK TMO ABT PFE DHR BMY AMGN GILD VRTX ISRG MRNA CVS" },
  { fund: "XLI", name: "industrials", tickers: "GE CAT RTX HON UBER UNP ETN BA LMT DE UPS FDX NOC GD MMM" },
  { fund: "XLE", name: "energy", tickers: "XOM CVX COP SLB EOG PSX MPC OXY VLO FANG HAL DVN" },
  { fund: "XLU", name: "utilities", tickers: "NEE SO DUK CEG VST AEP D EXC SRE XEL PCG ED" },
  { fund: "XLB", name: "materials", tickers: "LIN SHW APD ECL FCX NEM DOW DD NUE CTVA MLM VMC" },
  { fund: "XLRE", name: "real estate", tickers: "PLD AMT EQIX WELL SPG O PSA CCI DLR VICI EXR AVB" },
];
const BY_TICKER = new Map<string, SectorFund>();
for (const g of GROUPS) for (const t of g.tickers.split(" ")) BY_TICKER.set(t, { fund: g.fund, name: g.name });

/** The sector fund for a ticker, or null when the ticker is not on the list. */
export function sectorFundOf(ticker: string): SectorFund | null {
  return BY_TICKER.get(String(ticker ?? "").toUpperCase().replace(/^\$/, "")) ?? null;
}
