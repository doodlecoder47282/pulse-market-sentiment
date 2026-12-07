// shared/phoneLayout.ts
//
// Layout rules for rows on a phone (owner's iPhone, 2026-12-07: on the Chart tab each "Unusual option
// activity" row was three columns, the middle one a single word wide, the dollar badge printed over it, and
// the row 800 px tall). Pure: the measuring is done in a browser (tests/ux/phone-layout-scan.mjs, run by CI
// on the sample edition); these functions only judge the numbers, so every rule is tested.
//
//   wordCount      words in a piece of text (a lone "·" or "/" is not a word)
//   isStarvedText  a text element too narrow for what it holds: under 80 px wide with more than 3 words
//   boxesOverlap   two drawn boxes that cover each other
//   judgeRow       one list row: no starved text, no text over other text, not taller than the limit

/** A text element narrower than this (px) may hold at most STARVED_MAX_WORDS words. */
export const STARVED_MIN_WIDTH_PX = 80;
export const STARVED_MAX_WORDS = 3;
/** A list row on a phone is at most this tall (px). */
export const ROW_MAX_HEIGHT_PX = 160;

export function wordCount(text: string | null | undefined): number {
  return String(text ?? "").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

export function isStarvedText(widthPx: number, text: string | null | undefined, minWidth: number = STARVED_MIN_WIDTH_PX, maxWords: number = STARVED_MAX_WORDS): boolean {
  return Number.isFinite(widthPx) && widthPx > 0 && widthPx < minWidth && wordCount(text) > maxWords;
}

export interface Box { left: number; top: number; right: number; bottom: number }

/** True when the two boxes share more than `slack` px in both directions (touching edges do not count). */
export function boxesOverlap(a: Box, b: Box, slack = 1): boolean {
  return Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack;
}

export interface RowText { text: string; /** Width of the element that holds the text. */ width: number; /** One box per drawn line of the text. */ boxes: Box[] }
export interface RowIn { height: number; texts: RowText[] }
export interface RowVerdict { ok: boolean; tooTall: boolean; starved: string[]; overlaps: string[] }

export function judgeRow(row: RowIn, maxHeight: number = ROW_MAX_HEIGHT_PX): RowVerdict {
  const short = (s: string) => s.trim().replace(/\s+/g, " ").slice(0, 40);
  const starved = row.texts.filter((t) => isStarvedText(t.width, t.text)).map((t) => `${Math.round(t.width)}px "${short(t.text)}"`);
  const overlaps: string[] = [];
  for (let i = 0; i < row.texts.length; i++) {
    for (let j = i + 1; j < row.texts.length; j++) {
      if (row.texts[i].boxes.some((a) => row.texts[j].boxes.some((b) => boxesOverlap(a, b)))) overlaps.push(`"${short(row.texts[i].text)}" x "${short(row.texts[j].text)}"`);
    }
  }
  const tooTall = !(row.height < maxHeight);
  return { ok: !tooTall && starved.length === 0 && overlaps.length === 0, tooTall, starved, overlaps };
}
