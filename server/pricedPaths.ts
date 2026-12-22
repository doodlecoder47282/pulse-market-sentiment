// server/pricedPaths.ts
//
// The Upper, Base and Lower priced paths for SPX, SPY, QQQ, IWM, NDX and VIX (shared/pricedPaths.ts), for the Models
// tab's projection card. Schwab option chains only. One refresh at a time, for every screen; each symbol is one chain read
// (the same request the ticker projection makes, so a fresh copy of it costs nothing), made as a background request after
// the screens' own and one after another. A reader is given the last read while the next is made.
import { getOptionChain, requestsLastMinute, schwabRequestContext } from "./schwab";
import { buildTickerProjection } from "./tickerProjection";
import { etDate, isRegularSessionOpen } from "../shared/exchangeCalendar";
import {
  NO_OPTIONS_WHY, PATHS_COST, PATH_HOLD_CLOSED_MS, PATH_HOLD_MS, PATH_SESSIONS, PATH_SYMBOLS, PATH_YIELD_AT,
  marksFromBands, marksFromExpiries, notReadPath, type PricedPath, type PricedPathsReply,
} from "../shared/pricedPaths";
import type { StrikeQuote } from "../shared/impliedRange";

/** VIX expiries read: the weeklies and the monthly inside about two months. */
const VIX_DTE = 45;

/** Two-sided middles by strike for each expiry of a chain, non-standard contracts left out. */
export function expiryQuotes(chain: any): Array<{ expiry: string; quotes: StrikeQuote[] }> {
  const out = new Map<string, Map<number, StrikeQuote>>();
  for (const [side, map] of [["callMid", chain?.callExpDateMap], ["putMid", chain?.putExpDateMap]] as const) {
    for (const [key, strikes] of Object.entries<any>(map ?? {})) {
      const by = out.get(key.split(":")[0]) ?? new Map<number, StrikeQuote>();
      out.set(key.split(":")[0], by);
      for (const [sk, list] of Object.entries<any>(strikes ?? {})) for (const c of list ?? []) {
        const strike = Number(sk), bid = Number(c?.bid), ask = Number(c?.ask);
        if (c?.nonStandard === true || !(strike > 0) || !(bid > 0) || !(ask >= bid)) continue;
        const q = by.get(strike) ?? { strike, callMid: null, putMid: null };
        q[side] = (bid + ask) / 2; by.set(strike, q);
      }
    }
  }
  return [...out].map(([expiry, by]) => ({ expiry, quotes: [...by.values()] }));
}

async function vixPath(nowMs: number): Promise<PricedPath> {
  const chain: any = await getOptionChain("$VIX", VIX_DTE);
  if ("error" in chain) return notReadPath("VIX", chain.reason ?? NO_OPTIONS_WHY);
  const spot = Number(chain.underlying?.last);
  if (!(spot > 0)) return notReadPath("VIX", "no VIX price came with its option chain");
  const today = etDate(nowMs);
  // They settle at the open of their last day: that morning's expiry has settled already.
  const { marks, why } = marksFromExpiries(spot, expiryQuotes(chain).filter((e) => e.expiry > today), today);
  if (!marks.length) return notReadPath("VIX", why ?? NO_OPTIONS_WHY, spot);
  return { name: "VIX", state: "ok", reason: null, spot, priceAsOfMs: chain.asOfMs ?? null, stale: !!chain.stale, marks, from: "each expiry's option prices" };
}
async function conePath(key: string, name: string): Promise<PricedPath> {
  const r = await buildTickerProjection(key, PATH_SESSIONS);
  // A width from past trading is not a priced one: it is not shown as if options gave it.
  if (r.sigmaSource !== "atm_iv_term") return notReadPath(name, NO_OPTIONS_WHY, r.spot > 0 ? r.spot : null);
  const marks = marksFromBands(r.bands);
  return marks.length ? { name, state: "ok", reason: null, spot: r.spot, priceAsOfMs: r.asOfTs < 1e12 ? r.asOfTs * 1000 : r.asOfTs, stale: false, marks, from: "each session's option volatility" } : notReadPath(name, NO_OPTIONS_WHY, r.spot);
}

let held: { at: number; paths: PricedPath[] } | null = null;
let running: Promise<void> | null = null;
/** How long a first reader waits for the six; what is not in by then says so and arrives on the next ask. */
const FIRST_WAIT_MS = 12_000;
const pending = (): PricedPath[] => PATH_SYMBOLS.map((s) => notReadPath(s.name, "being read now"));

function refresh(nowMs: number): Promise<void> {
  if (running) return running;
  // Out of the asking screen's own request: the screens are served first.
  running = schwabRequestContext.run({ interactive: false, route: "priced-paths" }, async () => {
    const paths = held ? held.paths.slice() : pending();
    for (let k = 0; k < PATH_SYMBOLS.length; k++) {
      const s = PATH_SYMBOLS[k];
      try { paths[k] = s.name === "VIX" ? await vixPath(nowMs) : await conePath(s.key, s.name); }
      catch (e: any) { paths[k] = notReadPath(s.name, String(e?.reason ?? e?.message ?? NO_OPTIONS_WHY).slice(0, 160)); }
      partial = paths.slice();
      await new Promise<void>((r) => setImmediate(r));
    }
    held = { at: Date.now(), paths };
  }).finally(() => { running = null; partial = null; });
  return running;
}
let partial: PricedPath[] | null = null;

export async function buildPricedPaths(nowMs: number = Date.now()): Promise<PricedPathsReply> {
  const hold = isRegularSessionOpen(nowMs) ? PATH_HOLD_MS : PATH_HOLD_CLOSED_MS;
  const due = !held || nowMs - held.at >= (held.paths.some((p) => p.state !== "ok") ? Math.min(hold, PATH_HOLD_MS) : hold);
  const putOff = due && !running && !!held && requestsLastMinute() > PATH_YIELD_AT;
  if (due && !putOff) {
    const run = refresh(nowMs);
    if (!held) await Promise.race([run, new Promise((r) => setTimeout(r, FIRST_WAIT_MS))]);
    else run.catch(() => {});
  }
  return { asOfMs: held?.at ?? nowMs, paths: held?.paths ?? partial ?? pending(), putOff, cost: PATHS_COST };
}
