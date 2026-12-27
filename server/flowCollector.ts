// server/flowCollector.ts
//
// Reads the full option chain of a short list of symbols every five minutes of the regular session, so the
// per-contract volume record (contractVolume.ts, fed by every fresh chain) covers expirations out to 1,200 days (the last listed)
// and strikes far from the price. It keeps nothing itself and decides nothing: the chain observer does the
// recording. Rules: shared/flowCollect.ts. Off in the demo edition. Read-only: no message, no order.
//
// Every window is read with the widest strike band ("flow" coverage), the near ones too: the panels read the
// same expirations only near the price, and a put 30% below the price three months out is inside 100 days.
// Cost: eight requests per symbol per pass (the ladder's five in parallel, then the three far windows, the last to
// 1,200 days so SPY is read to its last listed expiry), symbols one after another: 24 requests every five minutes
// against 100 a minute.

import { etDate, isTradingDay, sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";
import { FLOW_FAR_WINDOWS, FLOW_NEAR_DTE, FLOW_SYMBOLS, flowPassDue } from "../shared/flowCollect";
import { getOptionChain, getOptionChainLadder, isDemoEdition } from "./schwab";
import { inPass } from "./enginePasses";

let lastStartMs: number | null = null;
let running = false;
let timer: ReturnType<typeof setInterval> | null = null;
const lastError = new Map<string, string>();

async function pass(): Promise<void> {
  for (const symbol of FLOW_SYMBOLS) {
    try {
      const near = await getOptionChainLadder(symbol, FLOW_NEAR_DTE, { coverage: "flow" });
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
    // The Big orders scanner waits while this pass runs (server/enginePasses.ts).
    void inPass("collector", pass).finally(() => { running = false; });
  }, 30_000);
  timer.unref?.();
}
