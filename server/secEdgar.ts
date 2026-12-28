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
import { secContactMissing, windowStartFor, type InsiderResponse, type SecContactGap } from "../shared/insiders";
import {
  buildRows, digestSubmissions, listCovers, mergeOlder, notFilerReason, parseForm4, validCik, xmlUrl,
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

/** The declared SEC contact (SEC_USER_AGENT, else the news feeds' BATCAVE_SEC_USER_AGENT), or null when neither is set with a contact email. */
export function secContact(env: Record<string, string | undefined> = process.env): string | null {
  return secContactGap(env) ? null : secValue(env).value;
}
function secValue(env: Record<string, string | undefined>): { name: string; value: string } {
  const own = (env.SEC_USER_AGENT ?? "").trim();
  return own ? { name: "SEC_USER_AGENT", value: own } : { name: "BATCAVE_SEC_USER_AGENT", value: (env.BATCAVE_SEC_USER_AGENT ?? "").trim() };
}
/**
 * What is wrong with the declared contact, or null when it can be used. A value with no email address used to be
 * reported as "not set" (owner review 2026-12-20, R-C10). Names the variable, never its value.
 */
export function secContactGap(env: Record<string, string | undefined> = process.env): SecContactGap | null {
  const { name, value: v } = secValue(env);
  if (!v) return { kind: "not_set", variable: null };
  if (!/@/.test(v)) return { kind: "no_email", variable: name };
  if (v.length > 200 || /[\r\n]/.test(v)) return { kind: "bad_form", variable: name };
  return null;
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
/** The most bytes read from one reply: a Form 4 XML is a few KB, the largest submissions JSON a few MB. */
export const MAX_XML_BYTES = 2 * 1024 * 1024;
export const MAX_JSON_BYTES = 16 * 1024 * 1024;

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

export interface FetchReply {
  ok: boolean;
  status: number;
  headers?: { get(name: string): string | null };
  body?: { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }>; cancel(reason?: unknown): Promise<void> } } | null;
  text(): Promise<string>;
}
export type FetchLike = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<FetchReply>;

/** A reply's text, read through a byte counter: past `maxBytes` the read stops and the request is cancelled. */
export async function readCapped(r: FetchReply, maxBytes: number, host: string): Promise<string> {
  const tooBig = () => new Error(`reply from ${host} larger than ${Math.round(maxBytes / 1024 / 1024)} MB; not read`);
  const declared = Number(r.headers?.get("content-length") ?? NaN);
  if (Number.isFinite(declared) && declared > maxBytes) { await r.body?.getReader().cancel().catch(() => undefined); throw tooBig(); }
  if (!r.body || typeof r.body.getReader !== "function") {
    const t = await r.text();
    if (t.length > maxBytes) throw tooBig();
    return t;
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let n = 0, out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value?.byteLength ?? 0;
    if (n > maxBytes) { await reader.cancel().catch(() => undefined); throw tooBig(); }
    if (value) out += dec.decode(value, { stream: true });
  }
  return out + dec.decode();
}

export interface ReaderDeps {
  fetch: FetchLike;
  /** The declared contact, read at each request; null means never call SEC. */
  contact: () => string | null;
  /** Why `contact` is null, for the message. */
  contactGap?: () => SecContactGap | null;
  store: InsiderStore;
  now?: () => number;
  limiter?: SecRateLimiter;
  /** How many filing documents to ask for at once (each still waits for a slot in the queue). */
  parallel?: number;
  /** The most filings one read fetches (MAX_FILINGS_PER_READ; lower in tests). */
  maxFilings?: number;
  timeoutMs?: number;
}

function emptyResponse(symbol: string, months: 12 | 24, windowStart: string, state: InsiderResponse["state"], reason: string | null): InsiderResponse {
  return {
    symbol, state, reason, months, windowStart, issuer: null, readAtMs: null,
    filingsInWindow: 0, filingsRead: 0, failed: [], trades: [], derivatives: [], footnotes: [], amendments: [],
    totals: { P: { count: 0, shares: 0, value: null, n: 0, unpriced: 0 }, S: { count: 0, shares: 0, value: null, n: 0, unpriced: 0 } },
    byCode: {}, plan: { sales: 0, checked: 0, unchecked: 0, notStated: 0 }, lastFiled: null, progress: null, capped: null, coverage: null,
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

  const maxFilings = Math.max(1, deps.maxFilings ?? MAX_FILINGS_PER_READ);

  async function get(url: string, accept: string, maxBytes: number = /json/.test(accept) ? MAX_JSON_BYTES : MAX_XML_BYTES): Promise<string> {
    const ua = deps.contact();
    if (!ua) throw new Error("SEC contact not set");
    return limiter.schedule(async () => {
      const host = new URL(url).host;
      const r = await deps.fetch(url, { headers: { "User-Agent": ua, Accept: accept, "Accept-Encoding": "gzip, deflate" }, signal: AbortSignal.timeout(timeoutMs) });
      if (!r.ok) { await r.body?.getReader().cancel().catch(() => undefined); throw new Error(`HTTP ${r.status} from ${host}`); }
      return readCapped(r, maxBytes, host);
    });
  }

  async function tickers(): Promise<{ map: Record<string, TickerRow> }> {
    const c = deps.store.getTickers();
    if (c && now() - c.atMs < TICKERS_TTL_MS) return c;
    try {
      const j = JSON.parse(await get("https://www.sec.gov/files/company_tickers.json", "application/json"));
      const map: Record<string, TickerRow> = {};
      for (const v of Object.values(j ?? {}) as Array<{ cik_str?: number | string; ticker?: string; title?: string }>) {
        const cik = validCik(v?.cik_str);
        if (!v?.ticker || !cik) continue;
        const t = String(v.ticker).toUpperCase();
        if (!map[t]) map[t] = { cik, title: String(v.title ?? "") };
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

  /**
   * The issuer's Form 4 list, covering filings from `needFrom` (the requested window's start). The recent block holds
   * about a year or 1,000 filings; SEC's older files are read only as far back as the window needs, and kept. An
   * older file that fails leaves `gap` set (the rows then cover a shorter span, said as partial), never "not read".
   */
  async function filingsList(cik: string, needFrom: string): Promise<{ atMs: number; digest: SubmissionsDigest; stale: string | null; gap: string | null }> {
    if (!/^\d{10}$/.test(cik)) throw new Error("not a SEC CIK");
    const c = deps.store.getList(cik);
    let digest: SubmissionsDigest, atMs: number, stale: string | null = null;
    if (c && now() - c.atMs < LIST_TTL_MS) ({ digest, atMs } = c);
    else {
      try {
        digest = digestSubmissions(JSON.parse(await get(`https://data.sec.gov/submissions/CIK${cik}.json`, "application/json"))).digest;
        atMs = now();
      } catch (e) {
        if (!c) throw e;
        ({ digest, atMs } = c);
        stale = errText(e);
      }
    }
    let gap: string | null = null;
    let grew = !c || digest !== c.digest;
    for (const f of digest.olderFiles ?? []) {
      if (listCovers(digest, needFrom)) break;
      if ((digest.olderRead ?? []).includes(f.name) || (f.to && f.to < needFrom)) continue;
      try { digest = mergeOlder(digest, JSON.parse(await get(`https://data.sec.gov/submissions/${f.name}`, "application/json")), f.name); grew = true; }
      catch (e) { gap = `an older SEC filings list (${f.name}) was not read: ${errText(e)}`; break; }
    }
    if (grew && !stale) deps.store.putList(cik, atMs, digest);
    return { atMs, digest, stale, gap };
  }

  async function filing(cik: string, e: Form4Entry): Promise<ParsedFiling> {
    // A kept document is read with the list entry as it is now (the acceptance time came later than some kept rows).
    const kept = deps.store.getFiling(e.accession);
    // A document kept before its holding lines were parsed is read again once (the full holding needs them).
    if (kept && Array.isArray(kept.doc.holdings)) return { entry: { ...kept.entry, ...e }, doc: kept.doc };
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
    if (!deps.contact()) {
      const contactGap = deps.contactGap?.() ?? { kind: "not_set" as const, variable: null };
      return { ...emptyResponse(symbol, months, windowStart, "not_connected", secContactMissing(contactGap)), contactGap };
    }
    let map: Record<string, TickerRow>;
    try { ({ map } = await tickers()); } catch (e) { return emptyResponse(symbol, months, windowStart, "not_read", errText(e)); }
    const row = map[secTicker(symbol)];
    if (!row) return emptyResponse(symbol, months, windowStart, "not_filer", `${symbol} is not in the SEC's company list: a fund, an index, a listing outside the US, or a symbol the SEC does not map`);
    let list: { atMs: number; digest: SubmissionsDigest; stale: string | null; gap: string | null };
    try { list = await filingsList(row.cik, windowStart); }
    catch (e) { return { ...emptyResponse(symbol, months, windowStart, "not_read", `filings list not read: ${errText(e)}`), issuer: { cik: row.cik, name: row.title } }; }
    const base = { ...emptyResponse(symbol, months, windowStart, "none", null), issuer: { cik: list.digest.cik || row.cik, name: list.digest.name || row.title }, readAtMs: list.atMs };
    const staleNote = list.stale ? `the filings list could not be refreshed (${list.stale}); this is the list read at the time shown` : null;
    const dayAfter = (iso: string) => new Date(Date.parse(`${iso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    // An older list that failed: every trade dated after the oldest filing read is covered, nothing before it.
    const gapFrom = list.gap && list.digest.coveredFrom && list.digest.coveredFrom > windowStart ? dayAfter(list.digest.coveredFrom) : null;
    const inWindow = list.digest.form4.filter((e) => e.filedDate >= windowStart).sort((a, b) => (a.filedDate < b.filedDate ? 1 : a.filedDate > b.filedDate ? -1 : 0));
    if (!inWindow.length) {
      const nf = list.gap ? null : notFilerReason(list.digest);
      if (nf) return { ...base, state: "not_filer", reason: nf };
      if (gapFrom) return { ...base, state: "partial", reason: list.gap, coverage: { from: gapFrom, note: list.gap! } };
      return { ...base, state: "none", reason: staleNote };
    }
    // Over the cap: the newest filings, cut at a filing date so that every trade after the cut is covered in full
    // (a filing not read was filed on or before the cut, so it holds no trade dated after it).
    let todo = inWindow.slice(0, maxFilings);
    let capFrom: string | null = null;
    if (inWindow.length > todo.length) {
      const cut = inWindow[todo.length].filedDate;
      const after = todo.filter((e) => e.filedDate > cut);
      if (after.length) todo = after;
      capFrom = dayAfter(cut);
    }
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
    const from = [windowStart, capFrom, gapFrom].filter((x): x is string => !!x).sort().pop()!;
    const rows = buildRows(list.digest.cik || row.cik, parsed, from);
    const capped = capFrom ? { read: todo.length, total: inWindow.length, from: capFrom } : null;
    const coverNote = [capFrom ? `the window holds ${inWindow.length} Form 4 filings and the newest ${todo.length} were read` : null, gapFrom ? list.gap : null].filter(Boolean).join("; ");
    const coverage = from > windowStart ? { from, note: coverNote } : null;
    const reasons = [staleNote, failed.length ? `${failed.length} of ${todo.length} filings could not be read or parsed` : null, gapFrom ? list.gap : null].filter(Boolean).join("; ") || null;
    const state: InsiderResponse["state"] = !parsed.length ? "not_read" : failed.length || gapFrom ? "partial" : "ok";
    return {
      ...base, ...rows, state,
      reason: state === "not_read" ? `none of the ${todo.length} filings in the window could be read (${failed[0]?.reason ?? "no reason given"})` : reasons,
      filingsInWindow: todo.length, filingsRead: parsed.length, failed, capped, coverage,
    };
  }

  return { read, get };
}
