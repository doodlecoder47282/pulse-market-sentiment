// ─────────────────────────────────────────────────────────────────────────────
// schwabFlow.ts — Schwab-native unusual options flow detector.
//
// The unusual-flow scanner (the CBOE-backed builder was removed). Why Schwab:
//   - No rate-limiting (we're authenticated)
//   - Real-time greeks (delta, gamma) — needed for delta-floor sanity check
//   - Mark price + bid/ask/last all in one payload
//   - Volume + OI native (no OCC parsing)
//
// Output shape mirrors UnusualFlowContract (drop-in compatible) plus a `delta`
// field so the BANGERS / whale gates can do delta-aware filtering.
// ─────────────────────────────────────────────────────────────────────────────

import type { UnusualFlowContract, FlowTag, FlowSentiment } from "./unusualFlow";
import { quoteTag } from "../shared/flowTag";
import { ACTIVE_FLOW_DAYS } from "../shared/tickerFlow";
import { LADDER_ETFS, type FlowExpiry, type FlowGates } from "../shared/flowGates";

/** At most this many near-dated contracts are kept beyond the size cut. */
const NEAR_EXTRA_MAX = 400;
import { schwabNum } from "./schwabChainRows";

export interface SchwabFlowContract extends UnusualFlowContract {
  delta: number;          // signed: calls 0..1, puts -1..0
  gamma: number;
  theta: number;
  vega: number;
  iv: number;             // Schwab `volatility`, in PERCENT (23.4 = 23.4%); 0 when not computed
  mark: number;           // theo mid from Schwab
  /** Schwab tradeTimeInLong / quoteTimeInLong (epoch ms); null when absent. Needed to attribute volume to prints (flowAttribution.ts). */
  tradeTimeMs: number | null;
  quoteTimeMs: number | null;
}

export interface SchwabFlowResponse {
  provider: "schwab";
  symbol: string;
  spot: number | null;
  contracts: SchwabFlowContract[];
  /** Contracts Schwab listed without volume or open interest (or with -999): not scanned, not "new strikes". */
  skippedMissingFields: number;
  /** Contracts with open interest 0 in a chain whose figures for today are not posted yet: not scanned. */
  skippedOiNotPosted: number;
  /** Each gate's count over the chain read (shared/flowGates.ts): an empty list says which gate emptied it. */
  gates: FlowGates;
  /** Every expiry the chain read held, soonest first, with its contracts read and flagged. */
  expiries: FlowExpiry[];
  /** Epoch ms: when Schwab produced the chain (was the time of this call). */
  asOf: number;
  /** true = a refresh failed and an older chain (within its max age) was scanned. */
  stale?: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function inRange(last: number, bid: number, ask: number): boolean {
  if (!last || last <= 0 || !bid || !ask || ask < bid) return false;
  const tol = 0.005;
  return last >= bid - tol && last <= ask + tol;
}

function calcMid(last: number, bid: number, ask: number, mark: number): number {
  // Prefer Schwab's mark when sane, else apply UnusualFlow.calcMid logic
  if (mark > 0 && bid > 0 && ask > 0 && mark >= bid && mark <= ask) return mark;
  const hasSpread = bid > 0 && ask > 0 && ask >= bid;
  if (hasSpread && inRange(last, bid, ask)) return last;
  if (hasSpread) return (bid + ask) / 2;
  if (last > 0) return last;
  return 0;
}


function deriveSentiment(type: "C" | "P", tag: FlowTag): FlowSentiment {
  // Calls bought aggressively = bullish; puts bought aggressively = bearish.
  if (type === "C") {
    if (tag === "ABOVE_ASK" || tag === "AT_ASK") return "BULLISH";
    if (tag === "BELOW_BID" || tag === "AT_BID") return "BEARISH";
  } else {
    if (tag === "ABOVE_ASK" || tag === "AT_ASK") return "BEARISH";
    if (tag === "BELOW_BID" || tag === "AT_BID") return "BULLISH";
  }
  return "NEUTRAL";
}

// ─── Main builder ────────────────────────────────────────────────────────────
export async function buildSchwabFlow(
  symbol: string,
  opts?: { minVolOi?: number; minVolume?: number; maxDte?: number; limit?: number; /** Tests: scan this chain instead of reading Schwab. */ chain?: any },
): Promise<SchwabFlowResponse | { error: string; symbol: string }> {
  const minVolOi = opts?.minVolOi ?? 2.0;
  const minVolume = opts?.minVolume ?? 100;
  const maxDte = opts?.maxDte ?? 90;
  const limit = opts?.limit ?? 200;

  // Schwab uses '$SPX.X' for the S&P 500 cash index options chain.
  // User passes 'SPX' — normalize here so the rest of the system stays clean.
  // Schwab cash indexes use "$" prefix WITHOUT ".X" suffix.
  const schwabSymbol = symbol === "SPX" ? "$SPX" : symbol;
  // One 0-90 DTE $SPX request (~70 expiries at 300 strikes) gets Schwab 502.
  // Only index chains are split into dated segments: splitting every
  // single-stock scan multiplied the background whale scanner's requests
  // past the 100/min budget and starved the Models tab.
  // SPY, QQQ and IWM list an expiry every weekday, so their 90-day chain is as large as an index's (about 20,000
  // contracts): it is read in the same dated segments. The whale scan reads 1 to 3 days, one request as before.
  // The Schwab client is loaded only to read a chain (a test hands one in and needs no client or database).
  const reader = opts?.chain ? null : await import("./schwab");
  const chain = opts?.chain ?? (maxDte > 14 && (schwabSymbol.startsWith("$") || LADDER_ETFS.has(schwabSymbol)) ? await reader!.getOptionChainLadder(schwabSymbol, maxDte, LADDER_ETFS.has(schwabSymbol) ? { sameBand: true } : undefined) : await reader!.getOptionChain(schwabSymbol, maxDte));
  if ("error" in chain) {
    return { error: chain.error, symbol };
  }

  const spot = chain.underlying?.last ?? null;
  const contracts: SchwabFlowContract[] = [];
  let skippedMissingFields = 0;
  let skippedOiNotPosted = 0;
  const gates: FlowGates = { read: 0, beyondDte: 0, missingFields: 0, belowVolume: 0, oiNotPosted: 0, belowVolOi: 0, noPrice: 0, flagged: 0, minVolume, minVolOi, maxDte };
  const perExp = new Map<string, FlowExpiry>();
  // A chain handed in by a test carries no open-interest state: its zeros are taken as given.
  const oiPosted = chain.oiState ? chain.oiState.posted === true : true;

  function processSide(map: Record<string, Record<string, any[]>>, type: "C" | "P") {
    for (const expKey of Object.keys(map)) {
      // Schwab returns "2026-05-16:11" — strip the colon-day-suffix
      const expDate = expKey.split(":")[0];
      const strikesObj = map[expKey];
      for (const strikeStr of Object.keys(strikesObj)) {
        const list = strikesObj[strikeStr];
        if (!Array.isArray(list)) continue;
        for (const c of list) {
          const strike = Number(c.strikePrice ?? strikeStr);
          if (!isFinite(strike)) continue;

          const dte = Number(c.daysToExpiration ?? 0);
          gates.read++;
          if (dte < 0 || dte > maxDte) { gates.beyondDte++; continue; }
          const ex = perExp.get(expDate) ?? { expiration: expDate, dte, contracts: 0, flagged: 0 };
          ex.contracts++;
          perExp.set(expDate, ex);

          // Missing is not zero: a contract Schwab reports without volume or
          // open interest (or with its -999 sentinel) is skipped and counted,
          // never read as a new strike with infinite volume/OI.
          const volumeN = schwabNum(c.totalVolume);
          const oiN = schwabNum(c.openInterest);
          if (volumeN == null || oiN == null) { skippedMissingFields++; gates.missingFields++; continue; }
          const volume = volumeN;
          if (volume < minVolume) { gates.belowVolume++; continue; }

          const openInterest = oiN;
          // Open interest of 0 is a new strike only once today's figures are posted. Before that most
          // contracts read 0 and are not new; they were being listed as infinitely unusual on a ticker with
          // no saved figures to fall back on (2026-12-06 audit). Not posted: skipped and counted.
          if (openInterest === 0 && !oiPosted) { skippedOiNotPosted++; gates.oiNotPosted++; continue; }
          const isNewStrike = openInterest === 0;
          const volOiRatio = isNewStrike ? Number.POSITIVE_INFINITY : volume / openInterest;
          if (!isNewStrike && volOiRatio < minVolOi) { gates.belowVolOi++; continue; }

          const bid = Number(c.bid ?? 0);
          const ask = Number(c.ask ?? 0);
          const last = Number(c.last ?? 0);
          const mark = Number(c.mark ?? 0);
          const mid = calcMid(last, bid, ask, mark);
          if (mid <= 0) { gates.noPrice++; continue; }
          gates.flagged++;
          ex.flagged++;

          const notional = volume * mid * 100;
          const side = quoteTag(last, bid, ask);
          const tag: FlowTag = side.tag;
          const sentiment = deriveSentiment(type, tag);

          // Schwab returns -999 / -0 sometimes when greeks aren't computed; clamp
          // Greeks: schwabNum drops -999 sentinels; 0 means "not computed" here.
          let delta = schwabNum(c.delta) ?? 0;
          if (Math.abs(delta) > 1.5) delta = 0;
          const gamma = schwabNum(c.gamma) ?? 0;
          const theta = schwabNum(c.theta) ?? 0;
          const vega = schwabNum(c.vega) ?? 0;
          // iv is Schwab's `volatility`: PERCENT (23.4 = 23.4%), never multiplied again on display.
          let iv = schwabNum(c.volatility) ?? 0;
          if (iv < 0 || iv >= 500) iv = 0;
          const tradeTimeMs = typeof c.tradeTimeInLong === "number" && c.tradeTimeInLong > 0 ? c.tradeTimeInLong : null;
          const quoteTimeMs = typeof c.quoteTimeInLong === "number" && c.quoteTimeInLong > 0 ? c.quoteTimeInLong : null;

          contracts.push({
            occ: String(c.symbol ?? `${symbol}_${expDate}_${type}_${strike}`),
            type,
            strike,
            expiration: expDate,
            dte,
            volume,
            openInterest,
            volOiRatio: isNewStrike ? 999 : volOiRatio,  // 999 sentinel for display
            isNewStrike,
            bid,
            ask,
            last,
            mid,
            notional,
            iv,
            tag,
            sideKnown: side.known,
            sentiment,
            // Extended fields
            delta,
            gamma,
            theta,
            vega,
            mark,
            tradeTimeMs,
            quoteTimeMs,
          });
        }
      }
    }
  }

  try {
    processSide(chain.callExpDateMap ?? {}, "C");
    processSide(chain.putExpDateMap ?? {}, "P");
  } catch (e: any) {
    return { error: `process_chain_failed: ${e?.message ?? e}`, symbol };
  }

  // The `limit` largest by dollars, plus every flagged contract inside the active-flow window: the flow
  // sentence and the direction call's vote add those up, and a cut by size over 90 days was dropping some
  // of them from the sum (2026-12-06 audit). The extra is bounded.
  contracts.sort((a, b) => b.notional - a.notional);
  const trimmed = contracts.filter((c, i) => i < limit || c.dte <= ACTIVE_FLOW_DAYS).slice(0, limit + NEAR_EXTRA_MAX);

  return {
    provider: "schwab",
    symbol,
    spot,
    contracts: trimmed,
    skippedMissingFields,
    skippedOiNotPosted,
    gates,
    expiries: Array.from(perExp.values()).sort((a, b) => a.expiration.localeCompare(b.expiration)),
    asOf: chain.asOfMs,
    stale: chain.stale,
  };
}

// One held scan per symbol, shared by the flow card's route and the direction call. Each caller says how old
// an answer it will take: the card a minute, the direction call five (its flow vote moves slowly, and a
// 90-day chain is the largest single request a ticker view makes). Only good scans are held.
const _heldFlow = new Map<string, { at: number; flow: Awaited<ReturnType<typeof buildSchwabFlow>> }>();
export async function heldSchwabFlow(symbol: string, maxAgeMs: number, nowMs: number = Date.now()): Promise<Awaited<ReturnType<typeof buildSchwabFlow>>> {
  const hit = _heldFlow.get(symbol);
  if (hit && nowMs - hit.at < maxAgeMs) return hit.flow;
  const flow = await buildSchwabFlow(symbol);
  if (flow && !("error" in (flow as object))) {
    _heldFlow.set(symbol, { at: nowMs, flow });
    if (_heldFlow.size > 300) _heldFlow.delete(_heldFlow.keys().next().value as string);
  }
  return flow;
}
