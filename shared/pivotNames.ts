// The pivot chart's level codes in whole words (owner, 2026-11-24: "A plus, Q-S1, VN2: what does that mean").
// The server keeps the codes as keys (history and selection are keyed on them); this is what the reader sees.

/** "Q-S1" -> "Quarterly support 1", "VN2" -> "Busy price 2", "callWall" -> "45-day ceiling". Unknown codes pass through. */
export function pivotName(code: string, side?: "above" | "below" | "at" | null): string {
  // A "floor" above the price, or a "ceiling" below it, is a contradiction to the reader (seen live
  // 2026-11-30: "Drifting toward 45-day floor (7314.32, +0.23%)"). The wall is picked below the SPY price at
  // the time the chain was read (server/gammaProfile.ts); that night SPY was 731.30 after hours, so the 730
  // strike was below it, while the chart's index price was the 7,297 close. On the wrong side of the chart's
  // price the level is named for what it is, not for a job it is not doing there.
  if (code === "putWall" && side === "above") return "45-day put level";
  if (code === "callWall" && side === "below") return "45-day call level";
  const m = /^([MQ])-(PP|R|S)(\d)?$/.exec(code);
  if (m) {
    const span = m[1] === "M" ? "Monthly" : "Quarterly";
    return m[2] === "PP" ? `${span} pivot` : `${span} ${m[2] === "R" ? "resistance" : "support"} ${m[3] ?? ""}`.trim();
  }
  const vn = /^VN(\d+)$/.exec(code);
  if (vn) return `Busy price ${vn[1]}`;
  const sma = /^SMA(\d+)$/.exec(code);
  if (sma) return `${sma[1]}-day average`;
  // These four come from a 45-day option chain (SPY's on the Models pivot chart, the ticker's own on the Chart
  // tab's outlook card), not the nearest-expiry map behind the
  // Signals card, so they carry that in the name: the same word must not sit on two different prices.
  if (code === "callWall") return "45-day ceiling";
  if (code === "putWall") return "45-day floor";
  if (code === "gammaFlip") return "45-day turning point";
  if (code === "zeroGamma") return "45-day running-total flip";
  return code;
}

/** A sentence that carries level codes ("Drifting toward putWall ... stacked with M-S2, Q-S2"), with each code in whole words. */
export function pivotWords(text: string, sideOf?: (code: string) => "above" | "below" | "at" | null | undefined): string {
  return text.replace(/\b(?:[MQ]-(?:PP|[RS]\d)|VN\d+|SMA\d+|callWall|putWall|gammaFlip|zeroGamma)\b/g, (code) => pivotName(code, sideOf?.(code) ?? null));
}

/** One sentence per family of level, for the list under the chart. */
export const PIVOT_FAMILIES: Array<{ name: string; means: string }> = [
  { name: "Monthly pivot, resistance, support", means: "worked out from last month's high, low and close. Resistance 1 to 3 sit above the pivot, support 1 to 3 below." },
  { name: "Quarterly pivot, resistance, support", means: "the same idea from last quarter's high, low and close, spaced by fixed ratios of that range." },
  { name: "Busy price", means: "a price where an unusually large share of past trading took place. 1 is the busiest." },
  { name: "20-, 50- and 200-day average", means: "the average closing price over that many sessions." },
  { name: "45-day ceiling, floor, turning point", means: "option levels from all SPY expiries inside 45 days; on the SPX chart they are converted to SPX points at the current SPX-to-SPY price ratio. They are not the Today levels on the Signals card, which use one SPX expiry, so the numbers differ. The floor is the put strike carrying the most dealer gamma below the SPY price when the options were read, and the ceiling the call strike carrying the most at or above it. If this chart's price is on the other side of that strike (the price has moved since, or SPY has traded after hours while the index stood still), it is shown as the put level or call level: it is not acting as a floor or ceiling there." },
];
