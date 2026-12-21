// The words and sizes of a card's picture (owner, Sunday, December 13, 2026: "models tab needs to be able to be copied
// into a pic to paste", and Flow Tide's Copy for AI arriving in Discord as a .txt file). The capture itself is in the
// browser (client/src/lib/cardImage.ts); what it writes around the card, how large it draws and what it names the file
// are here, so the quant tests check the same rules the picture uses.
import { etTimeLabel } from "./etTime";
import { fullDate } from "./fullDate";

/** The terminal's dark palette for the picture's frame (client/src/lib/weekBoardImage.ts uses the same). */
export const CARD_IMAGE_COLORS = { bg: "#060a12", panel: "#0d1422", line: "#1e293b", text: "#e8ebf1", muted: "#9aa4b6", faint: "#6b7588", call: "#60a5fa", put: "#fcd34d" } as const;

/** The wordmark at the footer's left, and the notice at its right after the data's source. */
export const CARD_IMAGE_MARK = "Batcave";
export const CARD_IMAGE_NOTICE = "Not financial advice.";
/** The ribbon on a picture taken on the demo edition (its figures are the sample server's, not Schwab's). */
export const CARD_IMAGE_SAMPLE = "Sample data";

/** Where a card's figures come from, by card key, where it is not Schwab (AGENTS.md: the owner's approved exceptions). */
const SOURCES: Record<string, string> = {
  "chart-insiders": "SEC EDGAR filings",
  "chart-active-flow": "Schwab and FINRA data",
  "off-exchange": "Schwab and FINRA data",
};
/** The footer's right side: "Schwab data · Not financial advice." (the sample edition says "Sample data"). */
export function cardImageFooter(opts: { key?: string | null; sample?: boolean }): string {
  const src = opts.sample ? CARD_IMAGE_SAMPLE : (opts.key && SOURCES[opts.key]) || "Schwab data";
  return `${src} · ${CARD_IMAGE_NOTICE}`;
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
  saved: "Image saved",
  shown: "Image ready: press and hold it to copy",
  failed: "Image not made",
} as const;
