// server/secEdgar.ts
//
// The SEC EDGAR insider-filings reader (Chart tab card "Insider filings (SEC Form 4)"). Source approved by the owner
// on 2026-12-12 for insider filings only (AGENTS.md). SEC fair access
// (https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data):
//   - every request carries the declared User-Agent from env SEC_USER_AGENT ("Batcave name@domain"), set by the owner
//     in Railway. Without it the reader answers "not_connected" and makes no request at all. Never hard-coded, never
//     logged, never sent to the page.
//   - at most 10 requests in any one second, through one queue (SecRateLimiter) shared by every SEC request the
//     server makes (server/sources/official.ts goes through it too).
// Caches: the ticker-to-CIK list for a day, each issuer's filings list for 15 minutes, and each parsed Form 4 for
// good by accession number (a filed document does not change; an amendment is a new accession). The store is
// injected: SQLite in the app (server/insiderStore.ts), memory in tests and in the sample edition.
// No database or network package is imported here, so the unit tests load it as is.
import { etDate } from "../shared/exchangeCalendar";
import { windowStartFor, type InsiderResponse } from "../shared/insiders";
import {
  buildRows, digestSubmissions, mergeOlder, notFilerReason, parseForm4, xmlUrl,
  type Form4Doc, type Form4Entry, type ParsedFiling, type SubmissionsDigest,
} from "./secForm4";

// ── Rate limit ─────────────────────────────────────────────────────────────

/** A queue that starts at most `perSecond` tasks in any 1,000 ms window, in the order they were asked. */
export class SecRateLimiter {
  private stamps: number[] = [];
  private tail: Promise<void> = Promise.resolve();
  private waiting = 0;
  constructor(
    readonly perSecond = 10,
    private now: () => number = () => Date.now(),
    private sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}
  get queued(): number { return this.waiting; }
  schedule<T>(task: () => Promise<T>): Promise<T> {
    this.waiting++;
    const slot = this.tail.then(() => this.acquire());
    this.tail = slot.catch(() => undefined);
    return slot.then(() => { this.waiting--; return task(); });
  }
  private async acquire(): Promise<void> {
    for (;;) {
      const t = this.now();
      this.stamps = this.stamps.filter((s) => t - s < 1000);
      if (this.stamps.length < this.perSecond) { this.stamps.push(t); return; }
      await this.sleep(Math.max(1, 1000 - (t - this.stamps[0])));
    }
  }
}

/** The one queue every SEC request in this server goes through. */
export const secLimiter = new SecRateLimiter(10);

/** The declared SEC contact, or null when unset or without a contact email. */
export function secContact(env: Record<string, string | undefined> = process.env): string | null {
  const v = (env.SEC_USER_AGENT ?? "").trim();
  if (!v || !/@/.test(v) || v.length > 200 || /[\r\n]/.test(v)) return null;
  return v;
}

// ── Store ──────────────────────────────────────────────────────────────────

export interface TickerRow { cik: string; title: string }
export interface InsiderStore {
  getTickers(): { atMs: number; map: Record<string, TickerRow> } | null;
  putTickers(atMs: number, map: Record<string, TickerRow>): void;
  getList(cik: string): { atMs: number; digest: SubmissionsDigest } | null;
  putList(cik: string, atMs: number, digest: SubmissionsDigest): void;
  getFiling(accession: string): ParsedFiling | null;
  putFiling(accession: string, f: ParsedFiling): void;
}

export function memoryStore(): InsiderStore {
  let tickers: { atMs: number; map: Record<string, TickerRow> } | null = null;
  const lists = new Map<string, { atMs: number; digest: SubmissionsDigest }>();
  const filings = new Map<string, ParsedFiling>();
  return {
    getTickers: () => tickers,
    putTickers: (atMs, map) => { tickers = { atMs, map }; },
    getList: (cik) => lists.get(cik) ?? null,
    putList: (cik, atMs, digest) => { lists.set(cik, { atMs, digest }); },
    getFiling: (a) => filings.get(a) ?? null,
    putFiling: (a, f) => { filings.set(a, f); },
  };
}

export const TICKERS_TTL_MS = 24 * 60 * 60_000;
export const LIST_TTL_MS = 15 * 60_000;
/** The most filings one read fetches (the newest first); a window with more says so. */
export const MAX_FILINGS_PER_READ = 600;

// ── Symbols that are not Form 4 issuers, known without a request ──────────

// Funds registered under the Investment Company Act only. Commodity and crypto trusts (GLD, SLV, USO, IBIT, GBTC and
// the like) file 10-K reports and can have Section 16 filers, so they are left to SEC's own list to answer.
const KNOWN_ETFS = new Set(("SPY QQQ IWM DIA VOO VTI IVV EEM EFA TLT HYG LQD XLF XLE XLK XLV XLY XLP XLI XLU XLB XLRE XLC " +
  "SMH SOXX ARKK SQQQ TQQQ SPXL SPXS SOXL SOXS KRE XBI GDX GDXJ SPLG RSP " +
  "IEF SHY AGG BND VEA VWO VNQ SCHD JEPI JEPQ TNA TZA LABU UPRO SPXU QLD SSO TMF IJR IJH MDY EWZ EWJ FXI KWEB").split(/\s+/));

/** Why a symbol is not a US Form 4 issuer, when that is known from the symbol alone; null otherwise. */
export function nonIssuerReason(symbol: string): string | null {
  const s = symbol.trim().toUpperCase();
  if (!s) return "no symbol";
  if (/^[$^]/.test(s) || /^(SPX|NDX|RUT|VIX|DJX|XSP|VIX9D|VVIX)$/.test(s)) return `${s} is an index: an index has no issuer and no insiders filing Form 4`;
  if (s.startsWith("/")) return `${s} is a futures contract: no issuer files Form 4 for it`;
  if (/-USD$|^(BTC|ETH|SOL|DOGE)$/.test(s)) return `${s} is crypto: no SEC issuer files Form 4 for it`;
  if (KNOWN_ETFS.has(s)) return `${s} is an ETF (exchange-traded fund): a fund has no Section 16 insiders filing Form 4 for it`;
  return null;
}

/** "BRK.B" as the SEC list writes it ("BRK-B"). */
export function secTicker(symbol: string): string {
  return symbol.trim().toUpperCase().replace(/[./]/g, "-");
}

// ── Reader ─────────────────────────────────────────────────────────────────

export type FetchLike = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

export interface ReaderDeps {
  fetch: FetchLike;
  /** The declared contact, read at each request; null means never call SEC. */
  contact: () => string | null;
  store: InsiderStore;
  now?: () => number;
  limiter?: SecRateLimiter;
  /** How many filing documents to ask for at once (each still waits for a slot in the queue). */
  parallel?: number;
  timeoutMs?: number;
}

function emptyResponse(symbol: string, months: 12 | 24, windowStart: string, state: InsiderResponse["state"], reason: string | null): InsiderResponse {
  return {
    symbol, state, reason, months, windowStart, issuer: null, readAtMs: null,
    filingsInWindow: 0, filingsRead: 0, failed: [], trades: [], derivatives: [], footnotes: [], amendments: [],
    totals: { P: { count: 0, shares: 0, value: null, n: 0, unpriced: 0 }, S: { count: 0, shares: 0, value: null, n: 0, unpriced: 0 } },
    byCode: {}, plan: { sales: 0, checked: 0, unchecked: 0, notStated: 0 }, lastFiled: null, progress: null, capped: null,
  };
}

function errText(e: unknown): string {
  const m = String((e as Error)?.message ?? e).replace(/\s+/g, " ").trim();
  return m.length > 160 ? `${m.slice(0, 157)}...` : m;
}

export function createInsiderReader(deps: ReaderDeps) {
  const now = deps.now ?? (() => Date.now());
  const limiter = deps.limiter ?? secLimiter;
  const parallel = Math.max(1, deps.parallel ?? 4);
  const timeoutMs = deps.timeoutMs ?? 15_000;

  async function get(url: string, accept: string): Promise<string> {
    const ua = deps.contact();
    if (!ua) throw new Error("SEC contact not set");
    return limiter.schedule(async () => {
      const r = await deps.fetch(url, { headers: { "User-Agent": ua, Accept: accept, "Accept-Encoding": "gzip, deflate" }, signal: AbortSignal.timeout(timeoutMs) });
      if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
      return r.text();
    });
  }

  async function tickers(): Promise<{ map: Record<string, TickerRow> }> {
    const c = deps.store.getTickers();
    if (c && now() - c.atMs < TICKERS_TTL_MS) return c;
    try {
      const j = JSON.parse(await get("https://www.sec.gov/files/company_tickers.json", "application/json"));
      const map: Record<string, TickerRow> = {};
      for (const v of Object.values(j ?? {}) as Array<{ cik_str?: number | string; ticker?: string; title?: string }>) {
        if (!v?.ticker || v.cik_str == null) continue;
        const t = String(v.ticker).toUpperCase();
        if (!map[t]) map[t] = { cik: String(v.cik_str).padStart(10, "0"), title: String(v.title ?? "") };
      }
      if (!Object.keys(map).length) throw new Error("the SEC ticker list came back empty");
      deps.store.putTickers(now(), map);
      return { map };
    } catch (e) {
      // A day-old list still maps tickers correctly; an error with no list at all is "not read".
      if (c) return c;
      throw new Error(`ticker list not read: ${errText(e)}`);
    }
  }

  async function filingsList(cik: string, needFrom: string): Promise<{ atMs: number; digest: SubmissionsDigest; stale: string | null }> {
    const c = deps.store.getList(cik);
    // Each read of the list reaches back 24 months, so a fresh list serves either window.
    if (c && now() - c.atMs < LIST_TTL_MS) return { ...c, stale: null };
    try {
      const j = JSON.parse(await get(`https://data.sec.gov/submissions/CIK${cik}.json`, "application/json"));
      let { digest, olderFiles } = digestSubmissions(j);
      // The recent block holds about a year or 1,000 filings: reach back with the older files when the window needs it.
      for (const f of olderFiles) {
        if (digest.coveredFrom && digest.coveredFrom <= needFrom) break;
        if (f.to && f.to < needFrom) continue;
        digest = mergeOlder(digest, JSON.parse(await get(`https://data.sec.gov/submissions/${f.name}`, "application/json")));
      }
      const at = now();
      deps.store.putList(cik, at, digest);
      return { atMs: at, digest, stale: null };
    } catch (e) {
      if (c) return { ...c, stale: errText(e) };
      throw e;
    }
  }

  async function filing(cik: string, e: Form4Entry): Promise<ParsedFiling> {
    const kept = deps.store.getFiling(e.accession);
    if (kept) return kept;
    const xml = await get(xmlUrl(cik, e), "application/xml, text/xml");
    let doc: Form4Doc;
    try { doc = parseForm4(xml); } catch (err) { throw new Error(`not parsed: ${errText(err)}`); }
    const f = { entry: e, doc };
    deps.store.putFiling(e.accession, f);
    return f;
  }

  /** Read one symbol's insider filings for the last `months`. `onProgress` reports filings read so far. */
  async function read(symbolIn: string, months: 12 | 24, onProgress?: (done: number, total: number) => void): Promise<InsiderResponse> {
    const symbol = symbolIn.trim().toUpperCase();
    const windowStart = windowStartFor(etDate(now()), months);
    const known = nonIssuerReason(symbol);
    if (known) return emptyResponse(symbol, months, windowStart, "not_filer", known);
    // No declared contact: say so and call nothing.
    if (!deps.contact()) return emptyResponse(symbol, months, windowStart, "not_connected", "SEC_USER_AGENT is not set on the server");
    let map: Record<string, TickerRow>;
    try { ({ map } = await tickers()); } catch (e) { return emptyResponse(symbol, months, windowStart, "not_read", errText(e)); }
    const row = map[secTicker(symbol)];
    if (!row) return emptyResponse(symbol, months, windowStart, "not_filer", `${symbol} is not in the SEC's company list: a fund, an index, a listing outside the US, or a symbol the SEC does not map`);
    let list: { atMs: number; digest: SubmissionsDigest; stale: string | null };
    try { list = await filingsList(row.cik, windowStartFor(etDate(now()), 24)); }
    catch (e) { return { ...emptyResponse(symbol, months, windowStart, "not_read", `filings list not read: ${errText(e)}`), issuer: { cik: row.cik, name: row.title } }; }
    const base = { ...emptyResponse(symbol, months, windowStart, "none", null), issuer: { cik: list.digest.cik || row.cik, name: list.digest.name || row.title }, readAtMs: list.atMs };
    const staleNote = list.stale ? `the filings list could not be refreshed (${list.stale}); this is the list read at the time shown` : null;
    const inWindow = list.digest.form4.filter((e) => e.filedDate >= windowStart).sort((a, b) => (a.filedDate < b.filedDate ? 1 : a.filedDate > b.filedDate ? -1 : 0));
    if (!inWindow.length) {
      const nf = notFilerReason(list.digest);
      if (nf) return { ...base, state: "not_filer", reason: nf };
      return { ...base, state: "none", reason: staleNote };
    }
    const todo = inWindow.slice(0, MAX_FILINGS_PER_READ);
    const parsed: ParsedFiling[] = [];
    const failed: Array<{ accession: string; reason: string }> = [];
    let done = 0;
    onProgress?.(0, todo.length);
    let next = 0;
    const worker = async () => {
      while (next < todo.length) {
        const e = todo[next++];
        try { parsed.push(await filing(list.digest.cik || row.cik, e)); }
        catch (err) { failed.push({ accession: e.accession, reason: errText(err) }); }
        onProgress?.(++done, todo.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(parallel, todo.length) }, worker));
    const rows = buildRows(list.digest.cik || row.cik, parsed, windowStart);
    const capped = inWindow.length > todo.length ? { read: todo.length, total: inWindow.length } : null;
    const reasons = [staleNote, failed.length ? `${failed.length} of ${todo.length} filings could not be read or parsed` : null].filter(Boolean).join("; ") || null;
    const state: InsiderResponse["state"] = !parsed.length ? "not_read" : failed.length ? "partial" : "ok";
    return {
      ...base, ...rows, state,
      reason: state === "not_read" ? `none of the ${todo.length} filings in the window could be read (${failed[0]?.reason ?? "no reason given"})` : reasons,
      filingsInWindow: todo.length, filingsRead: parsed.length, failed, capped,
    };
  }

  return { read, get };
}
