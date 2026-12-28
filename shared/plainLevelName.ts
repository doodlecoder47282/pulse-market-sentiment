// One set of level names on every tab (framework section 6: plain words, no
// contradiction between tabs). The option map and the level board keep their
// own stored labels, which tests and records are keyed on; this turns a label
// (or a line that joins several) into the words the reader sees.

import { levelCalcShort, levelCalcWord } from "./levelPlainName";

const NAMES: Array<[RegExp, string]> = [
  [/\bwall above\b/gi, `${levelCalcWord("net-calming-above")} above`],
  [/\bmagnet below\b/gi, `${levelCalcWord("net-calming-below")} below`],
  [/\bzero[- ]gamma flip\b/gi, levelCalcWord("net-zero")],
  [/\bgamma flip\b/gi, levelCalcWord("net-zero")],
  [/\bzero[- ]gamma\b/gi, levelCalcWord("net-zero")],
  [/\bmax pain, ([A-Z][a-z]{2} \d{1,2}(?:, \d{4})?) expiry\b/g, `${levelCalcWord("max-pain-expiry")}, $1`],
  [/\bstraddle high\b/gi, "top of the priced move"],
  [/\bstraddle low\b/gi, "bottom of the priced move"],
  [/\bstraddle range top\b/gi, "top of the priced move"],
  [/\bstraddle range bottom\b/gi, "bottom of the priced move"],
  [/([+-])1 sigma to the close\b/gi, "$1one typical move to the close"],
  // "call wall" and "put wall" pass through: they are the call-side and put-side counts, not a ceiling or a floor.
  [/\bpocket above\b/gi, "thin spot above"],
  [/\bpocket below\b/gi, "thin spot below"],
  [/\bpivot R1\b/g, "resistance from yesterday's pivot (R1)"],
  [/\bpivot S1\b/g, "support from yesterday's pivot (S1)"],
  [/\bpivot\b(?! (?:R|S)\d)/g, "yesterday's pivot (average of high, low and close)"],
  [/\bpin(?: level)?\b/g, levelCalcWord("pin-near-price")],
];

/** "pivot S1 7,152 + pin 7,150 + wall above 7,150" reads with the shared names. Works on a whole sentence too. */
export function plainLevelName(label: string | null | undefined): string {
  if (label == null) return "";
  // One pass over the original text: a rule never rewrites another rule's output.
  const src = String(label);
  const found: Array<{ at: number; len: number; to: string }> = [];
  for (const [re, to] of NAMES) {
    const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
    for (let m = g.exec(src); m; m = g.exec(src)) {
      if (m[0].length) found.push({ at: m.index, len: m[0].length, to: m[0].replace(new RegExp(re.source, re.flags.replace("g", "")), to) });
      else g.lastIndex++;
    }
  }
  // Where two matches overlap the longer phrase wins ("zero-gamma flip" is one name, not "zero-" plus a flip).
  found.sort((a, b) => b.len - a.len);
  const hits: typeof found = [];
  for (const f of found) if (!hits.some((h) => f.at < h.at + h.len && h.at < f.at + f.len)) hits.push(f);
  hits.sort((a, b) => b.at - a.at);
  let out = src;
  for (const h of hits) out = out.slice(0, h.at) + h.to + out.slice(h.at + h.len);
  return out;
}

/**
 * The same words where a sentence has one line to fit on (the level board's plain sentence): the table's short form for the
 * close magnet, and the ceiling and floor without the side their name already says.
 */
export function plainLevelNameTight(label: string | null | undefined): string {
  const up = levelCalcWord("net-calming-above"), down = levelCalcWord("net-calming-below");
  return plainLevelName(label).replaceAll(levelCalcWord("pin-near-price"), levelCalcShort("pin-near-price").toLowerCase()).replaceAll(`${up} above`, up).replaceAll(`${down} below`, down);
}
