// The words and sizes of a card's picture (owner, Sunday, December 13, 2026: "models tab needs to be able to be copied
// into a pic to paste", and Flow Tide's Copy for AI arriving in Discord as a .txt file). The capture itself is in the
// browser (client/src/lib/cardImage.ts); what it writes around the card, how large it draws and what it names the file
// are here, so the quant tests check the same rules the picture uses.
import { etTimeLabel } from "./etTime";
import { fullDate } from "./fullDate";

/** The terminal's dark palette for the picture's frame (client/src/lib/shareCardImage.ts uses the same). */
export const CARD_IMAGE_COLORS = { bg: "#060a12", panel: "#0d1422", line: "#1e293b", text: "#e8ebf1", muted: "#9aa4b6", faint: "#6b7588", call: "#60a5fa", put: "#fcd34d" } as const;

/** The wordmark at the footer's left, and the notice at its right after the data's source. */
export const CARD_IMAGE_MARK = "Batcave";
export const CARD_IMAGE_NOTICE = "Not financial advice.";
/** The ribbon on a picture taken on the demo edition (its figures are the sample server's, not Schwab's). */
export const CARD_IMAGE_SAMPLE = "Sample data";

// Where a card's figures come from, said in the footer (AGENTS.md: Schwab for equities and options, FINRA for dark
// pool, SEC EDGAR for insiders). Decided per registered card key from what the card reads (its /api reads and the
// server modules behind them), and per tab for the tabs with no Customize stack. A card or tab with no decided source
// prints "Not financial advice." alone: the footer never names a source a card does not read.
const SCHWAB = "Schwab data";
/** Schwab's prices and chains with a published release calendar (CPI, jobs, FOMC; shared/macroCalendar.ts, server/econWeek.ts). */
const SCHWAB_CAL = "Schwab data and economic calendars";
/** The cards whose every figure is Schwab's (prices, chains, the desk's own records built from them). */
export const CARD_IMAGE_SCHWAB_ONLY: readonly string[] = [
  "whale-flow", "tracked-signals", "pc-flow", "mag7", "canary", "thermal-heatmap", "order-flow", "regime-panel", "depth-skew-flow", "odte-tracker", "ml-accuracy",
  "outlook-header", "outlook-stretch", "outlook-levels", "outlook-expiries", "chart-market",
  // The ticker box: /api/scan (server/tickerScan.ts: Schwab's instrument, quote, daily bars and option chain).
  "ticker-scan",
  "models-lead", "models-opening", "models-game-plan", "models-scorecard", "models-engine", "models-record", "models-longer", "models-chain-audit",
  "models-week-vix", "models-week-trend", "models-week-levels", "models-week-range", "models-week-expiries", "models-week-dayodds",
  "heat-header", "heat-grid", "heat-odds", "heat-bands", "heat-profile", "heat-sticky", "odte-forward",
  "desk-close", "desk-board", "desk-intraday", "desk-vix", "desk-gamma", "desk-level-record", "desk-odte-map", "desk-chart-levels", "desk-regime-ahead", "desk-edge", "desk-sizer",
  "gex-heatmap", "greek-map", "game-plan", "levels-near-price", "options-flow", "ticker-flow", "flow-alerts", "net-premium", "flow-tide", "contract-chart", "watchlist",
  // PR #384: Mag 7 flow (/api/flow-tide?set=mag7), Structures (/api/flow/structures, the stored Schwab chain reads) and
  // Big orders (the Schwab flow record).
  "mag7-flow", "flow-structures", "flow-big-orders",
  // Long-dated positions (/api/flow/long-dated): the same Schwab chain reads, kept day by day.
  "flow-long-dated",
  // PR #382: the 0DTE, Month and 3 Months boards' Schwab-only cards (trend, levels and odds, range, expiries' walls and
  // max pain, the VIX strip and the years zoom from Schwab's daily closes), the ML lab and the forward cone.
  ...["today", "month", "quarter"].flatMap((h) => ["trend", "levels", "range", "expiries", "strip"].map((k) => `models-${h}-${k}`)),
  "models-ml-lab", "models-cone",
];
/** Cards that read Schwab and another source, each naming every source it draws (the footer says all of them). */
const MIXED: Record<string, string> = {
  // Whale alerts and FINRA's inferred off-exchange levels (/api/active-flow), with Schwab's sampled levels.
  "chart-active-flow": "Schwab and FINRA data",
  "off-exchange": "Schwab and FINRA data",
  // The workspace price chart's overlays: FINRA's inferred levels and Schwab's sampled ones (chartOverlays.tsx).
  "price-chart": "Schwab and FINRA data",
  // The Flow summary (R-W9) counts what Active flow reads: the Schwab-built records and FINRA's inferred levels.
  "flow-summary": "Schwab and FINRA data",
  // The weekly record counts every tab's rows: the play card's triggers can be FINRA off-exchange prices, the rest are Schwab's.
  "models-weekly-record": "Schwab and FINRA data",
  // The chart: overlays (FINRA), insider markers (SEC EDGAR), the earnings date (Nasdaq calendar), the news overlay.
  "chart-price": "Schwab, FINRA, SEC EDGAR, Nasdaq and news data",
  // One ticker: its read with the earnings date (/api/ticker-calendar, Nasdaq) and its off-exchange card (FINRA).
  "chart-ticker": "Schwab, FINRA and Nasdaq data",
  // The model view's event band (/api/econ-week) and the week board's days list the week's releases.
  "models-view": SCHWAB_CAL,
  "models-week-days": SCHWAB_CAL,
  // PR #382: each board's events card and its period cards (each step's event line) list the releases.
  "models-today-events": SCHWAB_CAL, "models-month-events": SCHWAB_CAL, "models-quarter-events": SCHWAB_CAL,
  "models-today-periods": SCHWAB_CAL, "models-month-periods": SCHWAB_CAL, "models-quarter-periods": SCHWAB_CAL,
  // Windows ahead: FOMC, CPI and jobs dates (/api/vol-calendar); release replay, setups and protocols read the tier-1 calendar.
  "outlook-windows": SCHWAB_CAL,
  // Price and time draws the next releases on its chart ("Next: Jobs report Jan 8 · CPI Jan 13", useOutlook's calendar).
  "outlook-chart": SCHWAB_CAL,
  // The playbook lists the day's releases (playbook.newsPlaybook, from the release calendars; server/playbook.ts).
  "desk-playbook": SCHWAB_CAL,
  "desk-events": SCHWAB_CAL,
  "desk-setups": SCHWAB_CAL,
  "desk-protocols": SCHWAB_CAL,
};
/** Every registered card key's source (null: none decided, the notice alone). */
export const CARD_IMAGE_SOURCES: Readonly<Record<string, string | null>> = {
  ...Object.fromEntries(CARD_IMAGE_SCHWAB_ONLY.map((k) => [k, SCHWAB])),
  ...MIXED,
  // Insider filings: SEC EDGAR Form 4 only.
  "chart-insiders": "SEC EDGAR filings",
};
/** The tabs with no Customize stack (TabImageBar): one source for every card the tab lists. */
export const CARD_IMAGE_TAB_SOURCES: Readonly<Record<string, string | null>> = {
  // server/cosmos.ts: NOAA's space weather and the sky positions worked out on the server.
  cosmos: "NOAA and sky tables",
  // /api/news (news feeds), /api/earnings (Nasdaq calendar), /api/earnings-iv (Schwab chains).
  news: "News feeds, Nasdaq and Schwab data",
  // Take Five reads no market data.
  takefive: null,
  // /api/edgelab/brief, /api/fred, /api/cot and the Schwab reads (skew, IV against RV, gamma curve).
  edgelab: "Schwab, FRED and CFTC data",
  // Coinbase and Kraken candles, pump.fun launches, DEX and on-chain readers (server/crypto*.ts).
  crypto: "Coinbase, Kraken, pump.fun and public crypto data",
};
/** A card's source: by its key when it has one, else by its tab; null when none is decided. */
export function cardImageSource(opts: { key?: string | null; tab?: string | null }): string | null {
  if (opts.key) return Object.prototype.hasOwnProperty.call(CARD_IMAGE_SOURCES, opts.key) ? CARD_IMAGE_SOURCES[opts.key] : null;
  if (opts.tab) return Object.prototype.hasOwnProperty.call(CARD_IMAGE_TAB_SOURCES, opts.tab) ? CARD_IMAGE_TAB_SOURCES[opts.tab] : null;
  return null;
}
/** The footer's right side: "Schwab data · Not financial advice." (the sample edition says "Sample data"; no source: the notice alone). */
export function cardImageFooter(opts: { key?: string | null; tab?: string | null; sample?: boolean }): string {
  const src = opts.sample ? CARD_IMAGE_SAMPLE : cardImageSource(opts);
  return src ? `${src} · ${CARD_IMAGE_NOTICE}` : CARD_IMAGE_NOTICE;
}
/** Said under a card cut at the height cap. */
export const CARD_IMAGE_CUT = "Continues in the app";
/** Said on a picture made from the card's text because its capture did not work. */
export const CARD_IMAGE_AS_TEXT = "The card as text (its picture could not be made)";

/** The tallest card drawn, in layout px: below it the picture stops and says it continues in the app. */
export const CARD_IMAGE_MAX_H = 2400;
/** The widest card drawn (a table's sideways scroll is opened up to this). */
export const CARD_IMAGE_MAX_W = 1600;
/**
 * The tallest a card `w` layout px wide is drawn: about three and a half of its widths, between 1,400 and 2,400 px. A
 * chat shows a picture about 550 px wide (Discord), so a phone card's picture stays readable there and a very long card
 * shows its top (its read and its key numbers) and says it continues in the app.
 */
export function cardImageMaxH(w: number): number {
  if (!(w > 0)) return CARD_IMAGE_MAX_H;
  return Math.min(CARD_IMAGE_MAX_H, Math.max(1400, Math.round(w * 3.5)));
}
/**
 * Whether a box that scrolls inside a card is opened in the picture: when what it hides is small (up to half its own
 * size again, and at most 1,000 px down or 480 px across). A larger one (the thermal map's strike grid, a wide table on
 * a phone) is drawn as it stands on the screen, at its own scroll position (the app keeps the price in view there), and
 * the picture says the card continues in the app.
 */
export function cardImageOpens(axis: "x" | "y", client: number, scroll: number): boolean {
  if (!(scroll > client)) return false;
  const hidden = scroll - client;
  return scroll <= client * 1.5 && hidden <= (axis === "y" ? 1000 : 480);
}
/** A card wider than this is drawn at this width in the picture (its device px per layout px raised to keep its text). */
export const CARD_IMAGE_DRAW_W = 1400;
/** The picture's width in device px that a narrow card is drawn to at least (more px per layout px, never wider layout). */
export const CARD_IMAGE_MIN_PX_W = 1100;
/** Discord's upload limit without Nitro is 8 MB (8,388,608 bytes); the picture stays under 7.5 MB. */
export const CARD_IMAGE_MAX_BYTES = 7.5 * 1024 * 1024;
/** The most pixels one canvas is given (iOS Safari refuses a canvas over 16.7 million). */
export const CARD_IMAGE_MAX_PIXELS = 14_000_000;

/** The header's time line: "As of 12:04 AM ET, Dec 14, 2026" (the time in Eastern and the full date with the year). */
export function cardImageAsOf(ms: number): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
  return `As of ${etTimeLabel(ms)}, ${fullDate(day)}`;
}

/** The header's title: the card's name and, when it shows one, its ticker. */
export function cardImageTitle(title: string, ticker?: string | null): string {
  const t = String(title || "Card").replace(/\s+/g, " ").trim();
  const k = ticker ? String(ticker).trim().toUpperCase() : "";
  return k && !t.toUpperCase().includes(k) ? `${t} · ${k}` : t;
}

/** The file name: "batcave-flow-tide-2026-12-14-0004.png" (the date and time in Eastern). */
export function cardImageFile(title: string, ms: number, ext: "png" | "jpg" = "png"): string {
  const slug = String(title || "card").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "card";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `batcave-${slug}-${p.year}-${p.month}-${p.day}-${p.hour}${p.minute}.${ext}`;
}

/**
 * How many device px each layout px gets: 2, less where the picture would pass the pixel cap, never under 1 unless the
 * picture is so large that even 1 passes it. `w` and `h` are the whole picture's layout size (card and frame).
 */
export function cardImageScale(w: number, h: number, want = 2, maxPixels = CARD_IMAGE_MAX_PIXELS): number {
  if (!(w > 0) || !(h > 0)) return 1;
  const fit = Math.sqrt(maxPixels / (w * h));
  // At least 2, and up to 3 for a narrow card so the picture is CARD_IMAGE_MIN_PX_W px wide.
  const s = Math.min(Math.max(want, Math.min(3, CARD_IMAGE_MIN_PX_W / w)), fit);
  return Math.max(0.25, Math.floor(s * 100) / 100);
}

/** The next try when an encoded picture is over the byte limit: three quarters of the size, or null once it is small. */
export function cardImageSmaller(scale: number): number | null {
  const next = Math.floor(scale * 0.75 * 100) / 100;
  return next >= 0.5 ? next : null;
}

/** The text a fallback picture draws, as lines that fit `cols` characters (a long word is cut, never dropped). */
export function cardImageTextLines(text: string, cols: number, maxLines: number): { lines: string[]; cut: boolean } {
  const out: string[] = [];
  for (const para of String(text || "").replace(/\r/g, "").split("\n")) {
    if (!para.trim()) { if (out.length && out[out.length - 1] !== "") out.push(""); continue; }
    let line = "";
    for (let word of para.trim().split(/\s+/)) {
      while (word.length > cols) { if (line) { out.push(line); line = ""; } out.push(word.slice(0, cols)); word = word.slice(cols); }
      const next = line ? `${line} ${word}` : word;
      if (next.length > cols) { out.push(line); line = word; } else line = next;
    }
    if (line) out.push(line);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.length > maxLines ? { lines: out.slice(0, maxLines), cut: true } : { lines: out, cut: false };
}

/** What the person is told after each way the picture was handed over (the week board's words). */
export const CARD_IMAGE_SAID = {
  copied: "Image copied",
  shared: "Image ready to share",
  /** The share sheet was closed without sharing: nothing was handed over. */
  closed: "Share closed",
  saved: "Image saved",
  shown: "Image ready: press and hold it to copy",
  failed: "Image not made",
} as const;
