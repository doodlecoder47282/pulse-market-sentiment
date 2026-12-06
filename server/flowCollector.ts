// server/flowCollector.ts
//
// Reads the full option chain of a short list of symbols every five minutes of the regular session, so the
// per-contract volume record (contractVolume.ts, fed by every fresh chain) covers expirations out to 400 days
// and strikes far from the price. It keeps nothing itself and decides nothing: the chain observer does the
// recording. Rules: shared/flowCollect.ts. Off in the demo edition. Read-only: no message, no order.
//
// Cost: the near ladder is mostly already cached by the panels; the far windows are two requests per symbol
// per pass. Symbols are read one after another so a pass never bursts against the per-minute budget.

import { etDate, isTradingDay, sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";
import { FLOW_FAR_WINDOWS, FLOW_NEAR_DTE, FLOW_SYMBOLS, flowPassDue } from "../shared/flowCollect";
import { getOptionChain, getOptionChainLadder, isDemoEdition } from "./schwab";

let lastStartMs: number | null = null;
let running = false;
let timer: ReturnType<typeof setInterval> | null = null;
const lastError = new Map<string, string>();

async function pass(): Promise<void> {
  for (const symbol of FLOW_SYMBOLS) {
    try {
      const near = await getOptionChainLadder(symbol, FLOW_NEAR_DTE);
      if ("error" in near) { noteError(symbol, `near: ${near.reason ?? near.error}`); if (near.error === "schwab_required") return; continue; }
      let bad: string | null = null;
      for (const w of FLOW_FAR_WINDOWS) {
        const far = await getOptionChain(symbol, w.toDte, { fromDte: w.fromDte, coverage: "flow" });
        if ("error" in far) bad = `${w.fromDte}-${w.toDte} days: ${far.reason ?? far.error}`;
      }
      if (bad) noteError(symbol, bad); else lastError.delete(symbol);
    } catch (e) {
      noteError(symbol, (e as Error)?.message ?? String(e));
    }
  }
}

function noteError(symbol: string, msg: string): void {
  // Logged when it changes, not every five minutes.
  if (lastError.get(symbol) !== msg) console.warn(`[flowCollector] ${symbol}: ${msg}`);
  lastError.set(symbol, msg);
}

export function startFlowCollector(): void {
  if (timer || isDemoEdition()) return;
  timer = setInterval(() => {
    const now = Date.now(), day = etDate(now);
    if (running || !isTradingDay(day) || !flowPassDue(now, lastStartMs, sessionOpenMs(day), sessionCloseMs(day))) return;
    running = true; lastStartMs = now;
    void pass().finally(() => { running = false; });
  }, 30_000);
  timer.unref?.();
}
