// server/finraOffExchange.ts
//
// FINRA's free off-exchange volume, for the Chart tab's dark pool levels (shared/activeFlow.ts darkPoolLevels).
// Approved by the owner on 2026-12-13 for the dark pool section only (AGENTS.md); everything else stays Schwab only.
//
// 1. Daily (keyless): the consolidated NMS Reg SHO file, https://cdn.finra.org/equity/regsho/daily/CNMSshvolYYYYMMDD.txt,
//    pipe-delimited "Date|Symbol|ShortVolume|ShortExemptVolume|TotalVolume|Market". TotalVolume is every regular-session
//    trade in the symbol reported to a FINRA trade reporting facility (the TRFs, the ADF and the ORF): off-exchange
//    volume, dark pools and broker internalization together. Posted by 6:00 PM ET on the trade date. No prices.
//    Each file is read once (a few hundred kilobytes) and every symbol in it kept, so any ticker is answered from
//    SQLite with no request on the page's path. A background pass fills the last 30 days and then each new day.
// 2. Weekly (keyed): OTC Transparency, api.finra.org/data/group/otcMarket/name/weeklySummary. Since June 1, 2022 every
//    FINRA API request needs credentials: a free FINRA API account's client ID and secret, set by the owner in Railway
//    as FINRA_API_CLIENT_ID and FINRA_API_CLIENT_SECRET (never asked for in chat, never in code). Without both nothing
//    is called and the section says "not connected". Tier 1 names are published about two weeks late, the rest about
//    four. Read on demand, held 12 hours per symbol.
// Off in the demo edition (the sample builds its own; server/activeFlowSample.ts).
import { sqlite } from "./storage";
import { etDate, isTradingDay, prevTradingDay } from "./exchangeCalendar";
import { expectedFinraDay, finraSymbol, DARK_KEEP_DAYS, DARK_WINDOW_DAYS, type DarkWeekly } from "../shared/activeFlow";
import { readCapped, type FetchReply } from "./secEdgar";
import { fullDate } from "../shared/fullDate";
import { parseFinraDaily, weeklyFromRows, weeklyNotConnected } from "./finraParse";
export { parseFinraDaily, weeklyFromRows, weeklyNotConnected };

export const FINRA_DAILY_URL = (day: string) => `https://cdn.finra.org/equity/regsho/daily/CNMSshvol${day.replace(/-/g, "")}.txt`;
const KEEP_DAYS = DARK_KEEP_DAYS;
const USER_AGENT = "Batcave market terminal (FINRA public files reader)";

let ready = false;
try {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS finra_offex_daily (
      day TEXT NOT NULL,
      symbol TEXT NOT NULL,
      short_vol INTEGER NOT NULL,
      short_exempt_vol INTEGER NOT NULL,
      total_vol INTEGER NOT NULL,
      PRIMARY KEY (day, symbol)
    );
    CREATE INDEX IF NOT EXISTS idx_finra_offex_symbol_day ON finra_offex_daily(symbol, day);
    CREATE TABLE IF NOT EXISTS finra_files (
      day TEXT PRIMARY KEY,
      status TEXT NOT NULL,       -- 'ok' | 'missing' (404: not posted, or no file that day) | 'error'
      rows INTEGER NOT NULL,
      read_ms INTEGER NOT NULL,
      note TEXT
    );
  `);
  ready = true;
} catch (e) {
  console.warn("[finra] init failed:", (e as Error).message);
}

type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<FetchReply>;
/** Every FINRA request stops after this long (the abort lands in the caller's catch, so the pass and the weekly read end). */
export const FETCH_TIMEOUT_MS = 30_000;
/** Reply size caps: a daily file is a few hundred kilobytes; the weekly reply and the token are small. */
export const DAILY_MAX_BYTES = 16 * 1024 * 1024;
export const WEEKLY_MAX_BYTES = 2 * 1024 * 1024;
export const TOKEN_MAX_BYTES = 64 * 1024;
let lastError: string | null = null;

/** The trading days of the window, newest first, up to the file that should be posted by now. */
export function windowDays(nowMs: number): string[] {
  const end = expectedFinraDay(nowMs);
  const start = new Date(Date.parse(`${end}T12:00:00Z`) - DARK_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
  const out: string[] = [];
  for (let d = end; d > start; d = prevTradingDay(d)) if (isTradingDay(d)) out.push(d);
  return out;
}

/** Read one day's file into the table. */
export async function readDay(day: string, fetchFn: Fetch = fetch as unknown as Fetch, nowMs: number = Date.now()): Promise<"ok" | "missing" | "error"> {
  if (!ready) return "error";
  try {
    const r = await fetchFn(FINRA_DAILY_URL(day), { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (r.status === 404 || r.status === 403) {
      sqlite.prepare(`INSERT INTO finra_files (day, status, rows, read_ms, note) VALUES (?, 'missing', 0, ?, ?) ON CONFLICT(day) DO UPDATE SET status='missing', read_ms=excluded.read_ms, note=excluded.note`).run(day, nowMs, `HTTP ${r.status}`);
      return "missing";
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const { rows } = parseFinraDaily(await readCapped(r, DAILY_MAX_BYTES, "cdn.finra.org"));
    if (!rows.length) throw new Error("file had no rows");
    const ins = sqlite.prepare(`INSERT INTO finra_offex_daily (day, symbol, short_vol, short_exempt_vol, total_vol) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(day, symbol) DO UPDATE SET short_vol = excluded.short_vol, short_exempt_vol = excluded.short_exempt_vol, total_vol = excluded.total_vol`);
    sqlite.transaction(() => { for (const x of rows) ins.run(day, finraSymbol(x.symbol), Math.round(x.shortVol), Math.round(x.shortExemptVol), x.totalVol); })();
    sqlite.prepare(`INSERT INTO finra_files (day, status, rows, read_ms, note) VALUES (?, 'ok', ?, ?, NULL) ON CONFLICT(day) DO UPDATE SET status='ok', rows=excluded.rows, read_ms=excluded.read_ms, note=NULL`).run(day, rows.length, nowMs);
    lastError = null;
    return "ok";
  } catch (e) {
    lastError = `FINRA daily file for ${fullDate(day)}: ${(e as Error).message}`.replace(/\s+/g, " ").slice(0, 160);
    try { sqlite.prepare(`INSERT INTO finra_files (day, status, rows, read_ms, note) VALUES (?, 'error', 0, ?, ?) ON CONFLICT(day) DO UPDATE SET status='error', read_ms=excluded.read_ms, note=excluded.note`).run(day, nowMs, lastError); } catch { /* noted in memory */ }
    return "error";
  }
}

/** Fill the window: every day without a good file, newest first, at most `max` requests a pass. A missing day is retried after 2 hours. */
export async function fillWindow(nowMs: number = Date.now(), fetchFn?: Fetch, max = 25): Promise<number> {
  if (!ready) return 0;
  let n = 0;
  for (const day of windowDays(nowMs)) {
    if (n >= max) break;
    const f = sqlite.prepare(`SELECT status, read_ms FROM finra_files WHERE day = ?`).get(day) as { status: string; read_ms: number } | undefined;
    if (f?.status === "ok") continue;
    if (f && nowMs - f.read_ms < 2 * 3600_000) continue;
    await readDay(day, fetchFn, nowMs);
    n++;
  }
  try {
    const cutoff = new Date(nowMs - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
    sqlite.prepare(`DELETE FROM finra_offex_daily WHERE day < ?`).run(cutoff);
    sqlite.prepare(`DELETE FROM finra_files WHERE day < ?`).run(cutoff);
  } catch { /* pruning is housekeeping */ }
  return n;
}

let timer: ReturnType<typeof setInterval> | null = null;
let filling = false;
export function startFinraDaily(): void {
  if (timer) return;
  const run = () => { if (filling) return; filling = true; void fillWindow().catch((e) => { lastError = String(e?.message ?? e); }).finally(() => { filling = false; }); };
  setTimeout(run, 20_000).unref?.();
  timer = setInterval(run, 30 * 60_000);
  timer.unref?.();
}

export interface OffExRead { days: Array<{ day: string; totalVol: number }>; through: string | null; filesOk: number; lastError: string | null }
/** The symbol's off-exchange volume per day over the window (from SQLite). Null when the read failed. */
export function offExchangeFor(symbol: string, nowMs: number = Date.now()): OffExRead | null {
  if (!ready) return null;
  try {
    const days = windowDays(nowMs);
    const from = days[days.length - 1] ?? etDate(nowMs);
    const rows = sqlite.prepare(`SELECT day, total_vol AS totalVol FROM finra_offex_daily WHERE symbol = ? AND day >= ? ORDER BY day ASC`).all(finraSymbol(symbol), from) as Array<{ day: string; totalVol: number }>;
    const files = sqlite.prepare(`SELECT day FROM finra_files WHERE status = 'ok' AND day >= ? ORDER BY day DESC`).all(from) as Array<{ day: string }>;
    return { days: rows, through: files[0]?.day ?? null, filesOk: files.length, lastError };
  } catch (e) {
    console.warn("[finra] read failed:", (e as Error).message);
    return null;
  }
}

/** When a day's file was read here, or null. */
export function finraFileReadMs(day: string): number | null {
  try { return (sqlite.prepare(`SELECT read_ms FROM finra_files WHERE day = ? AND status = 'ok'`).get(day) as { read_ms: number } | undefined)?.read_ms ?? null; } catch { return null; }
}

// ── Weekly (keyed) ──────────────────────────────────────────────────────────────────────────────────────────────

let token: { value: string; until: number } | null = null;
async function finraToken(fetchFn: Fetch, nowMs: number): Promise<string> {
  if (token && nowMs < token.until) return token.value;
  const id = process.env.FINRA_API_CLIENT_ID ?? "", secret = process.env.FINRA_API_CLIENT_SECRET ?? "";
  const r = await fetchFn("https://ews.fip.finra.org/fip/rest/ews/oauth2/access_token?grant_type=client_credentials", {
    method: "POST", headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}` }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`FINRA sign-in answered HTTP ${r.status}`);
  const j = JSON.parse(await readCapped(r, TOKEN_MAX_BYTES, "ews.fip.finra.org"));
  if (!j?.access_token) throw new Error("FINRA sign-in gave no token");
  token = { value: String(j.access_token), until: nowMs + Math.max(60, Number(j.expires_in) || 3600) * 1000 - 60_000 };
  return token.value;
}

const weeklyHeld = new Map<string, { at: number; v: DarkWeekly }>();
const weeklyRunning = new Map<string, Promise<DarkWeekly>>();
const WEEKLY_KEEP_MS = 12 * 3600_000;

async function readWeekly(symbol: string, fetchFn: Fetch, nowMs: number): Promise<DarkWeekly> {
  try {
    const t = await finraToken(fetchFn, nowMs);
    const rows: any[] = [];
    for (const code of ["ATS_W_SMBL", "OTC_W_SMBL"]) {
      const r = await fetchFn("https://api.finra.org/data/group/otcMarket/name/weeklySummary", {
        method: "POST",
        headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ limit: 12, sortFields: ["-weekStartDate"], compareFilters: [
          { compareType: "EQUAL", fieldName: "issueSymbolIdentifier", fieldValue: finraSymbol(symbol) },
          { compareType: "EQUAL", fieldName: "summaryTypeCode", fieldValue: code },
        ] }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!r.ok) throw new Error(`FINRA weekly answered HTTP ${r.status}`);
      const body = await readCapped(r, WEEKLY_MAX_BYTES, "api.finra.org");
      const j = body.trim() ? JSON.parse(body) : [];
      if (Array.isArray(j)) rows.push(...j);
    }
    const w = weeklyFromRows(rows);
    return w.weekOf ? { state: "ok", reason: null, ...w } : { state: "not_read", reason: `FINRA weekly has no rows for ${symbol}`, ...w };
  } catch (e) {
    return { state: "not_read", reason: String((e as Error).message).slice(0, 160), weekOf: null, atsShares: null, otcShares: null, atsShare: null, tier: null };
  }
}

/** The weekly view: not connected without both keys (nothing called); else held, or "reading" while the first read runs. */
export function weeklyFor(symbol: string, nowMs: number = Date.now(), fetchFn: Fetch = fetch as unknown as Fetch): DarkWeekly {
  const blank = { weekOf: null, atsShares: null, otcShares: null, atsShare: null, tier: null };
  // No key: say so and call nothing (not the token endpoint, not the data endpoint).
  const off = weeklyNotConnected(process.env);
  if (off) return off;
  const hit = weeklyHeld.get(symbol);
  if (hit && nowMs - hit.at < (hit.v.state === "ok" ? WEEKLY_KEEP_MS : 15 * 60_000)) return hit.v;
  if (!weeklyRunning.has(symbol)) {
    const p = readWeekly(symbol, fetchFn, nowMs).then((v) => { weeklyHeld.set(symbol, { at: Date.now(), v }); if (weeklyHeld.size > 300) weeklyHeld.delete(weeklyHeld.keys().next().value as string); return v; }).finally(() => weeklyRunning.delete(symbol));
    weeklyRunning.set(symbol, p);
  }
  return hit?.v ?? { state: "reading", reason: "the first FINRA weekly read for this ticker is running", ...blank };
}
