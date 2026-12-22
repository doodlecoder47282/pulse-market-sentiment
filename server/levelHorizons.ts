// Option levels by horizon for one ticker (R-C6; words and shapes in shared/levelHorizons.ts). Day, week and month are
// counted from one 45-day chain read (the read every ticker card already makes, so it is usually cached); the year set
// is one wider ladder read (up to six requests), made only when asked for and held 15 minutes. It runs as a background
// read, so it waits behind the screens' own reads, and it is kept out of the five-minute volume record: far-dated
// contracts recorded once would change that ticker's net premium.
import type { Express } from "express";
import { horizonFromChain, notRead } from "./levelHorizonMath";
export { horizonFromChain };
import { getOptionChain, getOptionChainLadder, schwabRequestContext } from "./schwab";
import { tickerSpelling } from "../shared/tickerFlow";
import { HORIZON_DTE, type HorizonKey, type HorizonLevels, type LevelHorizonsResponse } from "../shared/levelHorizons";

const INDEX = new Set(["SPX", "NDX", "RUT", "VIX", "DJX", "OEX", "XSP"]);
const yearHeld = new Map<string, { at: number; v: HorizonLevels }>();
const YEAR_HOLD_MS = 15 * 60_000;
/** A year read that failed is not tried again for this long. */
const YEAR_FAIL_HOLD_MS = 3 * 60_000;

export async function levelHorizons(raw: string, withYear: boolean, nowMs: number = Date.now()): Promise<LevelHorizonsResponse> {
  const t = tickerSpelling(raw).replace(/^\$/, "");
  const wire = INDEX.has(t) ? `$${t}` : t;
  const fail = (reason: string): LevelHorizonsResponse => ({ symbol: t, state: "not_read", reason, spot: null, readAtMs: null, horizons: [] });
  if (!t) return fail("no ticker given");
  let chain: any;
  try { chain = await getOptionChain(wire, 45); } catch (e: any) { return fail(`Schwab option chain failed (${String(e?.message ?? e).slice(0, 80)})`); }
  if (!chain || "error" in chain) return fail(String(chain?.reason ?? "Schwab option chain not available"));
  const spot = Number(chain?.underlying?.last) || null;
  const horizons: HorizonLevels[] = (["day", "week", "month"] as const).map((k) => horizonFromChain(chain, k, nowMs));
  if (withYear) {
    const hit = yearHeld.get(t);
    if (hit && nowMs - hit.at < (hit.v.state === "ok" ? YEAR_HOLD_MS : YEAR_FAIL_HOLD_MS)) horizons.push(hit.v);
    else {
      let y: HorizonLevels;
      try {
        const wide: any = await schwabRequestContext.run({ interactive: false }, () => getOptionChainLadder(wire, HORIZON_DTE.year, { unrecorded: true }));
        y = !wide || "error" in wide ? notRead("year", String(wide?.reason ?? "the wider Schwab read was not available")) : horizonFromChain(wide, "year", nowMs);
      } catch (e: any) { y = notRead("year", `the wider Schwab read failed (${String(e?.message ?? e).slice(0, 80)})`); }
      if (yearHeld.size > 100) yearHeld.clear();
      yearHeld.set(t, { at: Date.now(), v: y });
      horizons.push(y);
    }
  }
  return { symbol: t, state: "ok", reason: null, spot, readAtMs: Number.isFinite(chain.asOfMs) ? chain.asOfMs : null, horizons };
}

export function registerLevelHorizonRoutes(app: Express): void {
  app.get("/api/level-horizons", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const symbol = tickerSpelling(String(req.query.symbol ?? ""));
    if (!symbol || !/^\$?[A-Z][A-Z0-9./]{0,9}$/.test(symbol)) return res.status(400).json({ error: "bad_symbol", message: "symbol must be a ticker such as NVDA or SPX" });
    try { res.json(await levelHorizons(symbol, req.query.year === "1")); }
    catch (e: any) { res.status(500).json({ error: "level_horizons_failed", message: String(e?.message ?? e).slice(0, 200) }); }
  });
}
