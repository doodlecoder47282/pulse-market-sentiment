// server/tickerPlayRecord.ts
//
// The play card's record (rules: shared/playRecord.ts). The card is composed in the browser from four
// requests; a record has to be kept by the server, so the same composition is done here from the same
// builders: the gamma map's levels, the chart levels, off-exchange levels and the average daily range, merged
// and laid out by the same shared functions. The first in-session read of a ticker each day saves both
// sides; each is graded after that session's close from the session's 5-minute bars. Off in the demo edition.
// Read-only: no message, no order.

import { MAP_LEVEL_WORDS } from "../shared/tickerHeatmap";
import { sqlite } from "./storage";
import { editionFromEnv } from "../shared/edition";
import { etDate } from "../shared/exchangeCalendar";
import { tickerSpelling, hasListedOptions } from "../shared/tickerFlow";
import { OFF_EXCHANGE_MIN_PRINTS } from "../shared/offExchange";
import { mergeLevels, type SourcedLevel } from "../shared/tickerRead";
import { playCard } from "../shared/tickerPlay";
import { gradePlay, livePlayRead, playGradeDue, playTooOld, summarizePlays, validPlan, type Bar5, type PlayOutcome, type PlayRecordSummary } from "../shared/playRecord";
import { getOptionChainLadder, getPriceHistory } from "./schwab";
import { buildThermalHeatmap } from "./thermalHeatmap";
import { getOffExchangeView } from "./offExchangeStore";
import { buildTickerContext } from "./tickerContext";
import { buildTickerRange } from "./tickerRange";

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS play_plans (
    ticker TEXT NOT NULL,
    day TEXT NOT NULL,
    side TEXT NOT NULL,
    read_ms INTEGER NOT NULL,
    spot REAL NOT NULL,
    trigger_px REAL NOT NULL,
    stop_px REAL NOT NULL,
    target_px REAL NOT NULL,
    trigger_what TEXT,
    rules INTEGER NOT NULL DEFAULT 1,
    outcome TEXT,
    graded_ms INTEGER,
    PRIMARY KEY (ticker, day, side)
  );
`);

/** Bumped when the play card's rules change, so a record is never read across two rule sets. */
export const PLAY_RULES_VERSION = 1;
const KEY_OK = /^\$?[A-Z][A-Z0-9.\/]{0,9}$/;

export interface PlayRecordResponse {
  state: "ok" | "demo" | "unsupported";
  symbol: string;
  /** Today's saved plans for this ticker, when there are any. */
  saved: Array<{ side: "up" | "down"; readMs: number; spot: number; trigger: number; stop: number; target: number; outcome: PlayOutcome | null }>;
  record: { ticker: PlayRecordSummary; all: PlayRecordSummary } | null;
}

type Row = { ticker: string; day: string; side: "up" | "down"; read_ms: number; spot: number; trigger_px: number; stop_px: number; target_px: number; outcome: PlayOutcome | null };
const rows = (key: string | null): Row[] => (key == null
  ? sqlite.prepare("SELECT * FROM play_plans WHERE rules = ? ORDER BY day").all(PLAY_RULES_VERSION)
  : sqlite.prepare("SELECT * FROM play_plans WHERE rules = ? AND ticker = ? ORDER BY day").all(PLAY_RULES_VERSION, key)) as Row[];

/** The same levels the card lists, from the same builders. */
async function levelsFor(key: string, spot: number): Promise<{ levels: SourcedLevel[]; step: number | null }> {
  const levels: SourcedLevel[] = [];
  let step: number | null = null;
  if (hasListedOptions(key)) {
    try {
      const chain = await getOptionChainLadder(key, 45);
      const chainSpot = !("error" in chain) ? chain.underlying?.last : null;
      if (!("error" in chain) && chainSpot && chainSpot > 0) {
        const lv = buildThermalHeatmap(chain, key, chainSpot, "gex").levels;
        if (lv?.callWall) levels.push({ price: lv.callWall, name: MAP_LEVEL_WORDS.up, source: "gamma map" });
        if (lv?.putWall) levels.push({ price: lv.putWall, name: MAP_LEVEL_WORDS.down, source: "gamma map" });
        if (lv?.gammaFlip) levels.push({ price: lv.gammaFlip, name: MAP_LEVEL_WORDS.turn, source: "gamma map" });
      }
    } catch { /* the plan goes without the gamma map's levels, as the card does */ }
    try { const r = await buildTickerRange(key); if (r.state === "ok" && r.implied.state === "ok") step = r.implied.step; } catch { /* no step */ }
  }
  try {
    const v = getOffExchangeView(key, 30);
    if (v.state === "ok" && (v.sample?.offExchangePrints ?? 0) >= OFF_EXCHANGE_MIN_PRINTS) v.levels.forEach((l, k) => levels.push({ price: l.price, name: k === 0 ? "most-traded off-exchange price" : `#${k + 1} off-exchange price`, source: "off-exchange" }));
  } catch { /* none */ }
  return { levels, step };
}

async function gradeDue(key: string, nowMs: number): Promise<void> {
  const open = (sqlite.prepare("SELECT * FROM play_plans WHERE ticker = ? AND outcome IS NULL").all(key) as Row[]).filter((r) => playGradeDue(r.day, nowMs));
  if (!open.length) return;
  // Ten days of 5-minute bars covers a plan left ungraded over a long weekend.
  const resp: any = await getPriceHistory(key, "day", 10, "minute", 5);
  const dataMs = typeof resp?.asOfMs === "number" ? resp.asOfMs : 0;
  const bars: Bar5[] = (resp?.candles ?? []).map((c: any) => ({ t: Math.floor(Number(c.datetime) / 1000), high: Number(c.high), low: Number(c.low), close: Number(c.close) }));
  const set = sqlite.prepare("UPDATE play_plans SET outcome = ?, graded_ms = ? WHERE ticker = ? AND day = ? AND side = ? AND outcome IS NULL");
  for (const r of open) {
    // The bars themselves must have been read after that session settled.
    if (!playGradeDue(r.day, dataMs)) continue;
    const o = gradePlay({ side: r.side, trigger: r.trigger_px, stop: r.stop_px, target: r.target_px }, r.day, r.read_ms, bars);
    if (o != null) set.run(o, nowMs, key, r.day, r.side);
    // Too old for its bars to be served: said as that, never left "waiting".
    else if (playTooOld(r.day, nowMs)) set.run("not graded", nowMs, key, r.day, r.side);
  }
}

/** A ticker opened once would never be graded: each read also grades up to two other tickers with a plan due, at most once every ten minutes. */
let _lastSweepMs = 0;
async function sweepOthers(except: string, nowMs: number): Promise<void> {
  if (nowMs - _lastSweepMs < 10 * 60_000) return;
  _lastSweepMs = nowMs;
  try {
    const due = (sqlite.prepare("SELECT DISTINCT ticker, day FROM play_plans WHERE outcome IS NULL AND ticker != ? ORDER BY day").all(except) as { ticker: string; day: string }[]).filter((r) => playGradeDue(r.day, nowMs));
    for (const t of Array.from(new Set(due.map((r) => r.ticker))).slice(0, 2)) { try { await gradeDue(t, nowMs); } catch { /* next sweep */ } }
  } catch { /* never into the read */ }
}

export async function buildPlayRecord(raw: string, nowMs: number = Date.now()): Promise<PlayRecordResponse> {
  const key = tickerSpelling(raw);
  if (editionFromEnv() === "demo") return { state: "demo", symbol: key, saved: [], record: null };
  if (!KEY_OK.test(key)) return { state: "unsupported", symbol: key, saved: [], record: null };
  const today = etDate(nowMs);
  try {
    const have = sqlite.prepare("SELECT 1 FROM play_plans WHERE ticker = ? AND day = ? LIMIT 1").get(key, today);
    if (!have) {
      const ctx = await buildTickerContext(key, nowMs);
      if (ctx.state === "ok" && ctx.spot != null && ctx.priceDay === today && livePlayRead(ctx.priceTimeMs, nowMs)) {
        const { levels, step } = await levelsFor(key, ctx.spot);
        const card = playCard({ spot: ctx.spot, levels: mergeLevels(ctx.spot, [...levels, ...ctx.chartLevels], { step }), averageRange: ctx.averageRange });
        const ins = sqlite.prepare("INSERT OR IGNORE INTO play_plans (ticker, day, side, read_ms, spot, trigger_px, stop_px, target_px, trigger_what, rules) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        for (const s of [card.up, card.down]) {
          if (!s || s.stop == null || !s.targets.length) continue;
          const plan = { side: s.side, trigger: s.trigger.price, stop: s.stop, target: s.targets[0].price };
          if (validPlan(plan, ctx.spot)) ins.run(key, today, s.side, nowMs, ctx.spot, plan.trigger, plan.stop, plan.target, s.trigger.what, PLAY_RULES_VERSION);
        }
      }
    }
  } catch { /* saving never breaks the read */ }
  try { await gradeDue(key, nowMs); } catch { /* graded at a later read */ }
  void sweepOthers(key, nowMs);
  const mine = rows(key);
  return {
    state: "ok", symbol: key,
    saved: mine.filter((r) => r.day === today).map((r) => ({ side: r.side, readMs: r.read_ms, spot: r.spot, trigger: r.trigger_px, stop: r.stop_px, target: r.target_px, outcome: r.outcome })),
    record: { ticker: summarizePlays(mine, key.replace(/^\$/, "")), all: summarizePlays(rows(null), "every ticker read") },
  };
}
