// shared/flowRowTicker.ts
//
// The ticker a flow row's menu (HMDI-4) gives a Workspace board: the row's symbol in the board's spelling
// (shared/workspacePanels.ts normalizeTicker). Index names take their "$" ("SPX" is "$SPX", shared/tickerFlow.ts
// tickerSpelling); a share class keeps its dot ("BRK.B"), since tickerSpelling writes it with a slash for the Chart tab
// and a board ticker has no slash. Null for anything that is not a ticker.
import { tickerSpelling } from "./tickerFlow";
import { normalizeTicker } from "./workspacePanels";

export function boardTickerOf(raw: string | null | undefined): string | null {
  const r = String(raw ?? "").trim();
  if (!r) return null;
  const spelled = tickerSpelling(r);
  return normalizeTicker(spelled) ?? normalizeTicker(spelled.replace(/\//g, ".")) ?? normalizeTicker(r);
}
