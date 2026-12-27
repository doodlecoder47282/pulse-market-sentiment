// server/chainReads.ts
//
// One row per chain read for each busy contract of the flow-scan tickers (owner, Dec 14, 2026: "Save every chain
// read"). contract_vol_5m keeps a five-minute step with the step's last read; this keeps every read Schwab already sends
// the terminal, so the structures reader (shared/structures.ts) can pair two legs by the read in which each one's
// running day volume rose, with the volume added in that read as the leg's size.
//
// No extra Schwab request: rows come from the chain observer (server/contractVolume.ts recordChainVolumes), which sees
// every fresh chain something already read. Bounded:
//   - only contracts already past the 250-contract day gate (shared/contractBuild.ts KEEP_MIN_VOLUME: the observer
//     hands over only the reads in which such a contract's running volume rose), only reads that added at least
//     READ_MIN_ADDED contracts, and only the flow-scan tickers;
//   - prices as whole cents and delta in thousandths (integers are 1 to 4 bytes in SQLite, a REAL is 8);
//   - rows older than READ_KEEP_TRADING_DAYS sessions are pruned once a day at a quiet time, in chunks by row id with a
//     pause between chunks, so the shared database is never held for long;
//   - the table and its two indexes are created together in one transaction, while the table is empty, so no index is
//     ever built over a large table (an index build over contract_vol_5m once held the server for about 7 s).
// Every insert of one read is one transaction. Pure of the server: the database is passed in, so the tests run it on an
// in-memory database.

/** The few database calls used here: better-sqlite3 and node:sqlite both have them. */
export interface Db {
  exec(sql: string): unknown;
  prepare(sql: string): { run(...a: unknown[]): { changes: number | bigint }; all(...a: unknown[]): unknown[]; get(...a: unknown[]): unknown };
}

/** Sessions of per-read rows kept. */
export const READ_KEEP_TRADING_DAYS = 3;
/**
 * A read is kept for a contract only when it added at least this many contracts. The structures reader pairs legs of
 * 250 or more a read, so a smaller rise is never a leg; the five-minute steps still hold every rise. Without this floor
 * a live session was estimated at about 0.9 million rows (115 MB); most reads add a handful of contracts.
 */
export const READ_MIN_ADDED = 50;
/** Rows deleted per prune chunk, and the pause between chunks. */
export const PRUNE_CHUNK = 5_000;
export const PRUNE_PAUSE_MS = 50;

export const CHAIN_READS_SQL = [
  `CREATE TABLE IF NOT EXISTS contract_reads (
     id INTEGER PRIMARY KEY,     -- insertion order: reads arrive in time order, so ids follow read_ms
     read_ms INTEGER NOT NULL,   -- when Schwab produced the chain (epoch ms)
     symbol TEXT NOT NULL,       -- underlying as requested from Schwab
     occ TEXT NOT NULL,          -- OCC symbol, spaces removed (expiry, type and strike are read from it)
     cum INTEGER NOT NULL,       -- running day volume at this read
     added INTEGER NOT NULL,     -- contracts added since the read before
     last_c INTEGER,             -- last trade, cents
     bid_c INTEGER,
     ask_c INTEGER,
     trade_ms INTEGER,           -- the last trade's time at this read
     delta_m INTEGER,            -- delta, thousandths
     spot_c INTEGER              -- the underlying at this read, cents
   )`,
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_contract_reads_occ_read ON contract_reads(occ, read_ms)",
  "CREATE INDEX IF NOT EXISTS idx_contract_reads_symbol_read ON contract_reads(symbol, read_ms)",
];

/** Create the table and its indexes; safe to call any number of times. */
export function initChainReads(db: Db): boolean {
  try {
    db.exec("BEGIN");
    try { for (const q of CHAIN_READS_SQL) db.exec(q); db.exec("COMMIT"); }
    catch (e) { try { db.exec("ROLLBACK"); } catch { /* nothing open */ } throw e; }
    return true;
  } catch (e) {
    console.warn("[chainReads] init failed:", (e as Error).message);
    return false;
  }
}

export interface ReadDelta { occ: string; added: number; cum: number; last: number | null; bid: number | null; ask: number | null; tradeMs: number | null; delta: number | null }

const cents = (x: number | null | undefined) => (x != null && Number.isFinite(x) && x >= 0 ? Math.round(x * 100) : null);
const milli = (x: number | null | undefined) => (x != null && Number.isFinite(x) && Math.abs(x) <= 1.5 ? Math.round(x * 1000) : null);

/** Store one chain read's rises (contracts whose running volume rose), in one transaction. Returns the rows written. */
export function recordReads(db: Db, symbol: string, readMs: number, spot: number | null, rows: readonly ReadDelta[]): number {
  const keep = rows.filter((r) => r.occ && Number.isFinite(r.added) && r.added >= READ_MIN_ADDED && Number.isFinite(r.cum));
  if (!keep.length || !Number.isFinite(readMs)) return 0;
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO contract_reads (read_ms, symbol, occ, cum, added, last_c, bid_c, ask_c, trade_ms, delta_m, spot_c) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  let n = 0;
  db.exec("BEGIN");
  try {
    const sp = cents(spot);
    for (const r of keep) {
      const res = stmt.run(Math.round(readMs), symbol, r.occ.replace(/\s+/g, ""), Math.round(r.cum), Math.round(r.added), cents(r.last), cents(r.bid), cents(r.ask),
        r.tradeMs != null && Number.isFinite(r.tradeMs) ? Math.round(r.tradeMs) : null, milli(r.delta), sp);
      n += Number(res.changes);
    }
    db.exec("COMMIT");
  } catch (e) {
    try { db.exec("ROLLBACK"); } catch { /* nothing open */ }
    throw e;
  }
  return n;
}

/** The first row id at or after `cutoffMs` (rows before it are older), found by binary search on the row id: each probe is one primary-key lookup, never a scan. Null when the table is empty. */
export function firstIdFrom(db: Db, cutoffMs: number): number | null {
  const ends = db.prepare("SELECT MIN(id) AS lo, MAX(id) AS hi FROM contract_reads").get() as { lo: number | null; hi: number | null } | undefined;
  if (!ends || ends.lo == null || ends.hi == null) return null;
  const at = db.prepare("SELECT id, read_ms FROM contract_reads WHERE id >= ? ORDER BY id LIMIT 1");
  let lo = Number(ends.lo), hi = Number(ends.hi) + 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const r = at.get(mid) as { id: number; read_ms: number } | undefined;
    if (!r) { hi = mid; continue; }
    if (Number(r.read_ms) < cutoffMs) lo = Number(r.id) + 1; else hi = mid;
  }
  return lo;
}

/** Delete at most `limit` rows older than `cutoffMs`. Returns how many went (0: done). */
export function pruneChunk(db: Db, cutoffMs: number, limit: number = PRUNE_CHUNK): number {
  const first = firstIdFrom(db, cutoffMs);
  if (first == null) return 0;
  const lo = (db.prepare("SELECT MIN(id) AS lo FROM contract_reads").get() as { lo: number | null }).lo;
  if (lo == null || Number(lo) >= first) return 0;
  const upTo = Math.min(first, Number(lo) + limit);
  return Number(db.prepare("DELETE FROM contract_reads WHERE id >= ? AND id < ?").run(Number(lo), upTo).changes);
}

/** Prune in chunks with a pause between them; `done` gets the total. */
export function pruneInChunks(db: Db, cutoffMs: number, done?: (n: number) => void, pauseMs: number = PRUNE_PAUSE_MS): void {
  let total = 0;
  const tick = () => {
    let n = 0;
    try { n = pruneChunk(db, cutoffMs); } catch (e) { console.warn("[chainReads] prune failed:", (e as Error).message); }
    total += n;
    // The server's prune does not hold the process open (unref); a test's pause of 0 runs to the end.
    if (n > 0) { const t = setTimeout(tick, pauseMs); if (pauseMs > 0) t.unref?.(); }
    else done?.(total);
  };
  tick();
}

/** expiry, type and strike from an OCC symbol with its spaces removed ("SPY261219C00740000"). */
export function parseOcc(occ: string): { root: string; expiry: string; type: "C" | "P"; strike: number } | null {
  const m = /^([A-Z0-9.$^\/]+?)(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/.exec(String(occ ?? "").replace(/\s+/g, ""));
  if (!m) return null;
  return { root: m[1], expiry: `20${m[2]}-${m[3]}-${m[4]}`, type: m[5] as "C" | "P", strike: Number(m[6]) / 1000 };
}

export interface StoredRead { occ: string; read_ms: number; expiry: string; strike: number; side: "C" | "P"; added: number; last: number | null; bid: number | null; ask: number | null; trade_ms: number | null; delta: number | null; spot: number | null }

/** The reads of `symbol` since `fromMs` that added at least `minAdded` contracts, and how many distinct reads there were. */
export function readsFor(db: Db, symbol: string, fromMs: number, minAdded: number): { reads: StoredRead[]; readsRead: number } {
  const readsRead = Number((db.prepare("SELECT COUNT(DISTINCT read_ms) AS n FROM contract_reads WHERE symbol = ? AND read_ms >= ?").get(symbol, fromMs) as { n: number }).n);
  const rows = db.prepare(
    `SELECT occ, read_ms, added, last_c, bid_c, ask_c, trade_ms, delta_m, spot_c FROM contract_reads
     WHERE symbol = ? AND read_ms >= ? AND added >= ? ORDER BY read_ms DESC LIMIT 5000`).all(symbol, fromMs, minAdded) as Array<Record<string, number | string | null>>;
  const c = (x: unknown) => (x == null ? null : Number(x) / 100);
  const reads: StoredRead[] = [];
  for (const r of rows) {
    const o = parseOcc(String(r.occ));
    if (!o) continue;
    reads.push({ occ: String(r.occ), read_ms: Number(r.read_ms), expiry: o.expiry, strike: o.strike, side: o.type, added: Number(r.added), last: c(r.last_c), bid: c(r.bid_c), ask: c(r.ask_c),
      trade_ms: r.trade_ms == null ? null : Number(r.trade_ms), delta: r.delta_m == null ? null : Number(r.delta_m) / 1000, spot: c(r.spot_c) });
  }
  return { reads, readsRead };
}

/** Rows and their share of the database file, for the report and the health line. */
export function readsStats(db: Db): { rows: number; reads: number } {
  const r = db.prepare("SELECT COUNT(*) AS rows, COUNT(DISTINCT read_ms) AS reads FROM contract_reads").get() as { rows: number; reads: number };
  return { rows: Number(r.rows), reads: Number(r.reads) };
}
