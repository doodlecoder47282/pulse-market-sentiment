// server/volRecord.ts
//
// The upkeep of contract_vol_5m (server/contractVolume.ts), kept off the hot path and pure of the server: the database
// is passed in, so the tests run it on an in-memory database.
//
//   - Which reads are written (recordPolicy): a read the Big orders scanner made alone writes no five-minute step and no
//     per-read row, unless its ticker is on screen or on the flow scan. Its flags (big_orders) are still kept. Without
//     this the scanner's 231 tickers were estimated at about 0.85 million rows (about 265 MB) a session, kept 20 days.
//   - What an unwritten read leaves (noteGaps / foldGaps): a scan-only read still moves the running day volume, so the
//     next written read of that contract carries the volume traded in between as untimed (baseline) volume, never as a
//     step it did not see and never twice.
//   - The daily prune (pruneVolInChunks): rows older than the cutoff go in chunks of VOL_PRUNE_CHUNK with a pause between,
//     at a quiet time, then the WAL is checkpointed so the file shrinks back (one DELETE of 200,000 rows held the
//     server for about 1.3 s, and it ran on the first chain read of the day at 9:30 AM ET).
//   - The restart (restoreSeenInChunks): the day's last running volumes load by contract in chunks, one turn of the
//     event loop each, so the first read after a restart is not held by a whole-day GROUP BY.

import type { Db } from "./chainReads";

/** Rows deleted per prune chunk, the pause between chunks, and contracts loaded per restore chunk. */
export const VOL_PRUNE_CHUNK = 5_000;
export const VOL_PRUNE_PAUSE_MS = 50;
export const RESTORE_CHUNK = 500;

/** Whether this read's five-minute steps and per-read rows are written. */
export function recordPolicy(x: { scanOnly: boolean; onScreen: boolean; onFlowScan: boolean }): boolean {
  return !x.scanOnly || x.onScreen || x.onFlowScan;
}

type GapStep = { occ: string; volume: number; baseline: number };
/** A scan-only read that is not written: what it moved each contract's running volume by, kept until a written read. */
export function noteGaps(steps: readonly GapStep[], gaps: Map<string, number>): void {
  for (const s of steps) {
    const n = (s.volume > 0 ? s.volume : 0) + (s.baseline > 0 ? s.baseline : 0);
    if (n > 0) gaps.set(s.occ, (gaps.get(s.occ) ?? 0) + n);
  }
}
/** A written read: each contract's untimed volume from unwritten reads goes into this step's baseline, once. */
export function foldGaps<S extends GapStep>(steps: S[], gaps: Map<string, number>): S[] {
  if (!gaps.size) return steps;
  for (const s of steps) {
    const g = gaps.get(s.occ);
    if (g == null) continue;
    s.baseline = (s.baseline > 0 ? s.baseline : 0) + g;
    gaps.delete(s.occ);
  }
  return steps;
}

/** Delete at most `limit` rows of days before `cutoffDay` (the primary key's day prefix finds them; no scan). Returns how many went. */
export function pruneVolChunk(db: Db, cutoffDay: string, limit: number = VOL_PRUNE_CHUNK): number {
  return Number(db.prepare("DELETE FROM contract_vol_5m WHERE rowid IN (SELECT rowid FROM contract_vol_5m WHERE day < ? LIMIT ?)").run(cutoffDay, limit).changes);
}

/** Truncate the WAL after a large delete so the file shrinks (journal_size_limit caps what is left). Never throws. */
export function checkpointWal(db: Db): boolean {
  try { db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get(); return true; } catch { return false; }
}

/** Prune in chunks with a pause between them, then checkpoint; `done` gets the total. */
export function pruneVolInChunks(db: Db, cutoffDay: string, done?: (n: number) => void, pauseMs: number = VOL_PRUNE_PAUSE_MS, chunk: number = VOL_PRUNE_CHUNK): void {
  let total = 0;
  const tick = () => {
    let n = 0;
    try { n = pruneVolChunk(db, cutoffDay, chunk); } catch (e) { console.warn("[contractVolume] prune failed:", (e as Error).message); }
    total += n;
    if (n > 0) { const t = setTimeout(tick, pauseMs); if (pauseMs > 0) t.unref?.(); return; }
    if (total > 0) checkpointWal(db);
    done?.(total);
  };
  tick();
}

/** One restore chunk: the last running volume of up to `limit` contracts after `afterOcc` on `day`. Null `last`: done. */
export function restoreSeenChunk(db: Db, day: string, afterOcc: string, limit: number, into: Map<string, number>): { last: string | null; n: number } {
  const rows = db.prepare("SELECT occ, MAX(cum) AS cum FROM contract_vol_5m WHERE day = ? AND occ > ? GROUP BY occ ORDER BY occ LIMIT ?").all(day, afterOcc, limit) as Array<{ occ: string; cum: number }>;
  for (const r of rows) into.set(String(r.occ), Math.max(into.get(String(r.occ)) ?? 0, Number(r.cum)));
  return { last: rows.length === limit ? String(rows[rows.length - 1].occ) : null, n: rows.length };
}

/** Load the day's running volumes in chunks, one turn each; `done` gets the contracts loaded (or -1 when a chunk failed). */
export function restoreSeenInChunks(db: Db, day: string, into: Map<string, number>, done: (n: number) => void, chunk: number = RESTORE_CHUNK): void {
  let after = "", total = 0;
  const tick = () => {
    try {
      const r = restoreSeenChunk(db, day, after, chunk, into);
      total += r.n;
      if (r.last == null) { done(total); return; }
      after = r.last;
      setImmediate(tick);
    } catch { done(-1); }
  };
  tick();
}
