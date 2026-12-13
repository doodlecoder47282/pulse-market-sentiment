// server/insiderStore.ts
//
// The SEC insider-filings cache in the main SQLite database (server/secEdgar.ts InsiderStore), so it survives a
// redeploy: the ticker-to-CIK list (kept a day), each issuer's Form 4 list (15 minutes), and each parsed Form 4 by
// accession number, kept for good (a filed document does not change; a 4/A is a new accession). Best effort: a
// failed read or write leaves the reader to fetch again.
import { sqlite } from "./storage";
import type { InsiderStore, TickerRow } from "./secEdgar";
import type { ParsedFiling, SubmissionsDigest } from "./secForm4";
import type { AiRecord, AiSummaryStore } from "./insiderSummaryAi";

let ready = false;
function ensure(): void {
  if (ready) return;
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS sec_insider_meta (k TEXT PRIMARY KEY, at_ms INTEGER NOT NULL, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sec_form4_list (cik TEXT PRIMARY KEY, at_ms INTEGER NOT NULL, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sec_form4_doc (accession TEXT PRIMARY KEY, parsed_at_ms INTEGER NOT NULL, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sec_insider_ai (k TEXT PRIMARY KEY, started_ms INTEGER NOT NULL, at_ms INTEGER NOT NULL, payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sec_insider_ai_calls (at_ms INTEGER NOT NULL);
  `);
  ready = true;
}

function safe<T>(f: () => T, fallback: T): T {
  try { ensure(); return f(); } catch { return fallback; }
}

export function sqliteInsiderStore(): InsiderStore {
  return {
    getTickers: () => safe(() => {
      const r = sqlite.prepare("SELECT at_ms, payload FROM sec_insider_meta WHERE k = 'company_tickers'").get() as { at_ms: number; payload: string } | undefined;
      return r ? { atMs: r.at_ms, map: JSON.parse(r.payload) as Record<string, TickerRow> } : null;
    }, null),
    putTickers: (atMs, map) => safe(() => { sqlite.prepare("INSERT OR REPLACE INTO sec_insider_meta (k, at_ms, payload) VALUES ('company_tickers', ?, ?)").run(atMs, JSON.stringify(map)); }, undefined),
    getList: (cik) => safe(() => {
      const r = sqlite.prepare("SELECT at_ms, payload FROM sec_form4_list WHERE cik = ?").get(cik) as { at_ms: number; payload: string } | undefined;
      return r ? { atMs: r.at_ms, digest: JSON.parse(r.payload) as SubmissionsDigest } : null;
    }, null),
    putList: (cik, atMs, digest) => safe(() => { sqlite.prepare("INSERT OR REPLACE INTO sec_form4_list (cik, at_ms, payload) VALUES (?, ?, ?)").run(cik, atMs, JSON.stringify(digest)); }, undefined),
    getFiling: (accession) => safe(() => {
      const r = sqlite.prepare("SELECT payload FROM sec_form4_doc WHERE accession = ?").get(accession) as { payload: string } | undefined;
      return r ? (JSON.parse(r.payload) as ParsedFiling) : null;
    }, null),
    putFiling: (accession, f) => safe(() => { sqlite.prepare("INSERT OR REPLACE INTO sec_form4_doc (accession, parsed_at_ms, payload) VALUES (?, ?, ?)").run(accession, Date.now(), JSON.stringify(f)); }, undefined),
  };
}

/**
 * The AI summary cache (server/insiderSummaryAi.ts), beside the insider cache: one row per ticker and facts hash, kept
 * 24 hours (older rows are dropped on write), and one row per AI call for the hourly cap. A failed read here answers
 * "no record", and a failed count answers the cap (so an unreadable cache never spends calls).
 */
export function sqliteAiSummaryStore(): AiSummaryStore {
  return {
    get: (k) => safe(() => {
      const r = sqlite.prepare("SELECT payload FROM sec_insider_ai WHERE k = ?").get(k) as { payload: string } | undefined;
      return r ? (JSON.parse(r.payload) as AiRecord) : null;
    }, null),
    put: (k, rec) => safe(() => {
      sqlite.prepare("DELETE FROM sec_insider_ai WHERE at_ms < ?").run(Date.now() - 2 * 24 * 60 * 60_000);
      sqlite.prepare("INSERT OR REPLACE INTO sec_insider_ai (k, started_ms, at_ms, payload) VALUES (?, ?, ?, ?)").run(k, rec.atMs, rec.atMs, JSON.stringify(rec));
    }, undefined),
    noteCall: (ms) => safe(() => {
      sqlite.prepare("DELETE FROM sec_insider_ai_calls WHERE at_ms < ?").run(ms - 2 * 60 * 60_000);
      sqlite.prepare("INSERT INTO sec_insider_ai_calls (at_ms) VALUES (?)").run(ms);
    }, undefined),
    callsSince: (ms) => safe(() => (sqlite.prepare("SELECT COUNT(*) AS n FROM sec_insider_ai_calls WHERE at_ms >= ?").get(ms) as { n: number }).n, Number.MAX_SAFE_INTEGER),
  };
}
