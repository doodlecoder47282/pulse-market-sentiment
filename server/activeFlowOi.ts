// server/activeFlowOi.ts
//
// Posted open interest, one figure per session, for every whale contract still being followed: what the Chart tab's
// Active Flow section reads %LEFT from (shared/activeFlow.ts readOi). No extra requests: it is a second observer of the
// fresh chains the terminal already reads (schwab.ts setChainObserver), and it keeps a figure only from a chain the
// open-interest hold judged posted for today (oiHold.ts `posted`), skipping any contract whose figure was carried
// forward (`_oiHeldFrom`), the same rule as contractVolume.ts recordOiNext. Fail-soft: errors are logged, the chain
// read is never affected.
import { sqlite } from "./storage";
import { etDate, isTradingDay } from "./exchangeCalendar";
import { flattenSchwabChain } from "./schwabChainRows";
import type { OiRecord } from "../shared/activeFlow";

const KEEP_DAYS = 60;
let ready = false;
try {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS whale_oi_daily (
      occ TEXT NOT NULL,          -- OCC symbol without spaces
      day TEXT NOT NULL,          -- New York session the posted figure was read in (it counts positions at the prior close)
      oi INTEGER NOT NULL,
      read_ms INTEGER NOT NULL,
      PRIMARY KEY (occ, day)
    );
  `);
  ready = true;
} catch (e) {
  console.warn("[activeFlowOi] init failed:", (e as Error).message);
}

/** OCC symbol without padding ("SPXW  261215C06800000" -> "SPXW261215C06800000"). */
export const normOcc = (occ: string) => String(occ ?? "").replace(/\s+/g, "");
/** The whale engine's symbol for a chain symbol: "$SPX" -> "SPX". */
export const whaleSymbolOf = (s: string) => String(s ?? "").replace(/^\$/, "").toUpperCase();

// The whale contracts being followed, per symbol, refreshed from whale_follows at most once a minute.
let tracked = new Map<string, Set<string>>();
let trackedAt = 0;
let lastPrune = "";
function trackedFor(symbol: string, nowMs: number): Set<string> | null {
  if (nowMs - trackedAt > 60_000) {
    trackedAt = nowMs;
    const next = new Map<string, Set<string>>();
    try {
      const today = etDate(nowMs);
      const rows = sqlite.prepare(`SELECT occ, symbol FROM whale_follows WHERE expiration >= ?`).all(today) as Array<{ occ: string; symbol: string }>;
      for (const r of rows) {
        const k = whaleSymbolOf(r.symbol);
        const s = next.get(k) ?? new Set<string>();
        s.add(normOcc(r.occ)); next.set(k, s);
      }
      tracked = next;
    } catch { /* keep the last set */ }
  }
  return tracked.get(whaleSymbolOf(symbol)) ?? null;
}

/** Start following a contract at once (a whale just registered), without waiting for the minute's refresh. */
export function trackWhaleOi(symbol: string, occ: string): void {
  const k = whaleSymbolOf(symbol);
  const s = tracked.get(k) ?? new Set<string>();
  s.add(normOcc(occ)); tracked.set(k, s);
}

/** Chain observer: keep today's posted open interest of the followed whale contracts in this chain. */
export function recordWhaleOi(symbol: string, chain: unknown, asOfMs: number, oiPosted: boolean): number {
  if (!ready || !oiPosted || !Number.isFinite(asOfMs)) return 0;
  const day = etDate(asOfMs);
  if (!isTradingDay(day)) return 0;
  const want = trackedFor(symbol, Date.now());
  if (!want || !want.size) return 0;
  let n = 0;
  try {
    const stmt = sqlite.prepare(`INSERT INTO whale_oi_daily (occ, day, oi, read_ms) VALUES (?, ?, ?, ?)
      ON CONFLICT(occ, day) DO UPDATE SET oi = excluded.oi, read_ms = excluded.read_ms`);
    const tx = sqlite.transaction(() => {
      for (const r of flattenSchwabChain(chain as any)) {
        if (!want.has(r.occ) || r.oiHeld || r.openInterest == null || r.openInterest < 0) continue;
        stmt.run(r.occ, day, Math.round(r.openInterest), asOfMs);
        n++;
      }
    });
    tx();
    if (lastPrune !== day) {
      lastPrune = day;
      const cutoff = new Date(Date.parse(`${day}T12:00:00Z`) - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
      sqlite.prepare(`DELETE FROM whale_oi_daily WHERE day < ?`).run(cutoff);
    }
  } catch (e) {
    console.warn("[activeFlowOi] record failed:", (e as Error).message);
  }
  return n;
}

/**
 * Posted open interest per contract: this table first, then the next-session figures contractVolume.ts keeps for any
 * contract that traded 1,000 or more (contract_oi_next: the figure read on `day`, from a posted chain too). Its
 * `prev_oi` is not used: it is what the chain carried during the busy session, which can be a held figure.
 * Null when the read failed (not "none").
 */
export function oiRecordsFor(occs: readonly string[]): Map<string, OiRecord[]> | null {
  const out = new Map<string, OiRecord[]>();
  if (!ready) return null;
  const keys = Array.from(new Set(occs.map(normOcc))).filter(Boolean);
  if (!keys.length) return out;
  try {
    const put = (occ: string, day: string, oi: number | null) => {
      if (oi == null || !Number.isFinite(oi)) return;
      const a = out.get(occ) ?? [];
      if (!a.some((r) => r.day === day)) a.push({ day, oi });
      out.set(occ, a);
    };
    const qs = keys.map(() => "?").join(",");
    for (const r of sqlite.prepare(`SELECT occ, day, oi FROM whale_oi_daily WHERE occ IN (${qs})`).all(...keys) as Array<{ occ: string; day: string; oi: number }>) put(r.occ, r.day, r.oi);
    try {
      for (const r of sqlite.prepare(`SELECT occ, day, oi FROM contract_oi_next WHERE occ IN (${qs})`).all(...keys) as Array<{ occ: string; day: string; oi: number }>) {
        put(r.occ, r.day, r.oi);
      }
    } catch { /* that table may not exist yet */ }
    return out;
  } catch (e) {
    console.warn("[activeFlowOi] read failed:", (e as Error).message);
    return null;
  }
}

/** Test hook. */
export function _resetTracked(): void { tracked = new Map(); trackedAt = 0; }
