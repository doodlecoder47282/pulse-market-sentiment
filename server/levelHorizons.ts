// Option levels by horizon for one ticker (R-C6; words and shapes in shared/levelHorizons.ts). Day, week and month are
// counted from one 45-day chain read (the read every ticker card already makes, so it is usually cached); the year set
// is one wider ladder read (up to six requests), made only when asked for and held 15 minutes. It runs as a background
// read, so it waits behind the screens' own reads, and it is kept out of the five-minute volume record: far-dated
// contracts recorded once would change that ticker's net premium.
import type { Express } from "express";
import { expiryFromChain, horizonFromChain, notRead, pickableExpiries } from "./levelHorizonMath";
import { pickedExpirySet } from "../shared/levelBook";
export { horizonFromChain };
import { getOptionChain, getOptionChainLadder, heldSpyChain, schwabRequestContext } from "./schwab";
import { tickerSpelling } from "../shared/tickerFlow";
import { HORIZON_DTE, type HorizonKey, type HorizonLevels, type LevelHorizonsResponse, type PickedExpiryResponse } from "../shared/levelHorizons";

const INDEX = new Set(["SPX", "NDX", "RUT", "VIX", "DJX", "OEX", "XSP"]);
/** The wider read, worked out once: the year set, and each expiry alone, so a later date picked costs no second read. */
interface Wide { at: number; year: HorizonLevels; byExpiry: Map<string, HorizonLevels>; spot: number | null; readAtMs: number | null; state?: "stale" | "last_session" }
const yearHeld = new Map<string, Wide>();
const YEAR_HOLD_MS = 15 * 60_000;
/** A year read that failed is not tried again for this long. */
const YEAR_FAIL_HOLD_MS = 3 * 60_000;

/** A chain that Schwab did not serve as current says so; the chip carries it (near and far reads alike). */
export const chainState = (chain: any): "stale" | "last_session" | undefined => (chain?.stale === true ? "stale" : chain?.lastSession === true ? "last_session" : undefined);
const chainTime = (chain: any): number | null => (Number.isFinite(chain?.asOfMs) ? chain.asOfMs : null);

/** The chain up to a year out, held: one read of up to six requests, in the background, kept out of the volume record. */
async function wideRead(t: string, wire: string, nowMs: number): Promise<Wide> {
  const hit = yearHeld.get(t);
  if (hit && nowMs - hit.at < (hit.year.state === "ok" ? YEAR_HOLD_MS : YEAR_FAIL_HOLD_MS)) return hit;
  let w: Omit<Wide, "at">;
  try {
    const chain: any = await schwabRequestContext.run({ interactive: false }, () => getOptionChainLadder(wire, HORIZON_DTE.year, { unrecorded: true }));
    w = !chain || "error" in chain
      ? { year: notRead("year", String(chain?.reason ?? "the wider Schwab read was not available")), byExpiry: new Map(), spot: null, readAtMs: null }
      : { year: horizonFromChain(chain, "year", nowMs), byExpiry: new Map(pickableExpiries(chain, nowMs).map((e) => [e, expiryFromChain(chain, e, nowMs)])), spot: Number(chain?.underlying?.last) || null, readAtMs: chainTime(chain), state: chainState(chain) };
  } catch (e: any) { w = { year: notRead("year", `the wider Schwab read failed (${String(e?.message ?? e).slice(0, 80)})`), byExpiry: new Map(), spot: null, readAtMs: null }; }
  if (yearHeld.size > 100) yearHeld.clear();
  const kept = { at: Date.now(), ...w };
  yearHeld.set(t, kept);
  return kept;
}

const wireOf = (raw: string) => { const t = tickerSpelling(raw).replace(/^\$/, ""); return { t, wire: INDEX.has(t) ? `$${t}` : t }; };

export async function levelHorizons(raw: string, withYear: boolean, nowMs: number = Date.now()): Promise<LevelHorizonsResponse> {
  const { t, wire } = wireOf(raw);
  const fail = (reason: string): LevelHorizonsResponse => ({ symbol: t, state: "not_read", reason, spot: null, readAtMs: null, horizons: [], expiries: [] });
  if (!t) return fail("no ticker given");
  let chain: any;
  try { chain = await getOptionChain(wire, 45); } catch (e: any) { return fail(`Schwab option chain failed (${String(e?.message ?? e).slice(0, 80)})`); }
  if (!chain || "error" in chain) return fail(String(chain?.reason ?? "Schwab option chain not available"));
  const spot = Number(chain?.underlying?.last) || null;
  const horizons: HorizonLevels[] = (["day", "week", "month"] as const).map((k) => horizonFromChain(chain, k, nowMs));
  const expiries = new Set(pickableExpiries(chain, nowMs));
  let far: Wide | null = null;
  if (withYear) { const w = far = await wideRead(t, wire, nowMs); horizons.push(w.year); for (const e of w.byExpiry.keys()) expiries.add(e); }
  return { symbol: t, state: "ok", reason: null, spot, readAtMs: chainTime(chain), readState: chainState(chain), ...(far ? { yearReadAtMs: far.readAtMs, yearState: far.state } : {}), horizons, expiries: Array.from(expiries).sort() };
}

/**
 * The level book's set for one expiry the reader picked (R-C23): from the 45-day chain every ticker card already reads
 * when it lists that date, else from the wider read, held. That expiry's contracts only.
 */
export async function pickedExpiry(raw: string, expiry: string, nowMs: number = Date.now()): Promise<PickedExpiryResponse> {
  const { t, wire } = wireOf(raw);
  const answer = (levels: HorizonLevels, spot: number | null, readAtMs: number | null, state?: "stale" | "last_session"): PickedExpiryResponse => ({ symbol: t, expiry, levels, set: pickedExpirySet({ symbol: t, expiry, levels, spot, readAtMs, state, nowMs }) });
  let chain: any = null, why = "Schwab option chain not available";
  try { chain = await getOptionChain(wire, 45); } catch (e: any) { why = `Schwab option chain failed (${String(e?.message ?? e).slice(0, 80)})`; }
  if (!chain || "error" in chain) return answer(notRead("expiry", String(chain?.reason ?? why)), null, null);
  if (pickableExpiries(chain, nowMs).includes(expiry)) return answer(expiryFromChain(chain, expiry, nowMs), Number(chain?.underlying?.last) || null, chainTime(chain), chainState(chain));
  const w = await wideRead(t, wire, nowMs);
  if (w.year.state !== "ok" && !w.byExpiry.size) return answer(notRead("expiry", w.year.reason ?? "the wider Schwab read was not available"), null, null);
  return answer(w.byExpiry.get(expiry) ?? notRead("expiry", "Schwab lists no options for that date with time left"), w.spot, w.readAtMs, w.state);
}

/**
 * One of SPY's horizons for the morning record, from what is already held: same day and 1 week from the chain the Chart
 * banner was just counted from, 1 year from the wider read when somebody picked it. Never asks Schwab.
 */
export function heldHorizon(key: "day" | "week" | "year", nowMs: number = Date.now()): { levels: HorizonLevels; spot: number | null; readAtMs: number | null; readState?: "stale" | "last_session" } {
  if (key === "year") {
    const w = yearHeld.get("SPY");
    return w ? { levels: w.year, spot: w.spot, readAtMs: w.readAtMs, readState: w.state } : { levels: notRead("year", "the 1 year set was not read this morning"), spot: null, readAtMs: null };
  }
  const chain = heldSpyChain();
  return chain ? { levels: horizonFromChain(chain, key, nowMs), spot: Number(chain.underlying?.last) || null, readAtMs: chainTime(chain), readState: chainState(chain) } : { levels: notRead(key, "no SPY option chain is held"), spot: null, readAtMs: null };
}

export function registerLevelHorizonRoutes(app: Express): void {
  // The level book for one expiry the reader picked (R-C23): the same address with `expiry`; without it the request goes
  // on to the whole book (server/routes.ts), so this is registered before that route.
  app.get("/api/level-book", async (req, res, next) => {
    if (req.query.expiry == null) return next();
    res.setHeader("Cache-Control", "no-store");
    const symbol = tickerSpelling(String(req.query.symbol ?? "")), expiry = String(req.query.expiry);
    if (!symbol || !/^\$?[A-Z][A-Z0-9./]{0,9}$/.test(symbol)) return res.status(400).json({ error: "bad_symbol", message: "symbol must be a ticker such as NVDA or SPX" });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiry) || Number.isNaN(Date.parse(`${expiry}T12:00:00Z`))) return res.status(400).json({ error: "bad_expiry", message: "expiry must be a date such as 2027-01-15" });
    try { return res.json(await pickedExpiry(symbol, expiry)); }
    catch (e: any) { return res.status(500).json({ error: "picked_expiry_failed", message: String(e?.message ?? e).slice(0, 200) }); }
  });
  app.get("/api/level-horizons", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const symbol = tickerSpelling(String(req.query.symbol ?? ""));
    if (!symbol || !/^\$?[A-Z][A-Z0-9./]{0,9}$/.test(symbol)) return res.status(400).json({ error: "bad_symbol", message: "symbol must be a ticker such as NVDA or SPX" });
    try { res.json(await levelHorizons(symbol, req.query.year === "1")); }
    catch (e: any) { res.status(500).json({ error: "level_horizons_failed", message: String(e?.message ?? e).slice(0, 200) }); }
  });
}
