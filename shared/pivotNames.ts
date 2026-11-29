// The pivot chart's level codes in whole words (owner, 2026-11-24: "A plus, Q-S1, VN2: what does that mean").
// The server keeps the codes as keys (history and selection are keyed on them); this is what the reader sees.

/** "Q-S1" -> "Quarterly support 1", "VN2" -> "Busy price 2", "callWall" -> "Ceiling". Unknown codes pass through. */
export function pivotName(code: string): string {
  const m = /^([MQ])-(PP|R|S)(\d)?$/.exec(code);
  if (m) {
    const span = m[1] === "M" ? "Monthly" : "Quarterly";
    return m[2] === "PP" ? `${span} pivot` : `${span} ${m[2] === "R" ? "resistance" : "support"} ${m[3] ?? ""}`.trim();
  }
  const vn = /^VN(\d+)$/.exec(code);
  if (vn) return `Busy price ${vn[1]}`;
  const sma = /^SMA(\d+)$/.exec(code);
  if (sma) return `${sma[1]}-day average`;
  if (code === "callWall") return "Ceiling";
  if (code === "putWall") return "Floor";
  if (code === "gammaFlip" || code === "zeroGamma") return "Turning point";
  return code;
}

/** One sentence per family of level, for the list under the chart. */
export const PIVOT_FAMILIES: Array<{ name: string; means: string }> = [
  { name: "Monthly pivot, resistance, support", means: "worked out from last month's high, low and close. Resistance 1 to 3 sit above the pivot, support 1 to 3 below." },
  { name: "Quarterly pivot, resistance, support", means: "the same idea from last quarter's high, low and close, spaced by fixed ratios of that range." },
  { name: "Busy price", means: "a price where an unusually large share of past trading took place. 1 is the busiest." },
  { name: "20-, 50- and 200-day average", means: "the average closing price over that many sessions." },
  { name: "Ceiling, floor, turning point", means: "the option levels, the same names as on the other tabs." },
];
