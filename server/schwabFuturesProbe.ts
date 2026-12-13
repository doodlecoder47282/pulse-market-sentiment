// server/schwabFuturesProbe.ts
//
// A read-only look at what this Schwab connection answers for a futures root (/ES): the quote, the price history
// (daily and 5-minute, for the root and for the contract the quote resolved it to) and the option chain. It is
// run by hand from GET /api/schwab/futures-probe (docs/ES_FUTURES.md) and by nothing else.
//
// ISOLATION. This file does not import server/schwab.ts and keeps no reference to its cooldown map, its 403
// streak counter or its payload cache. Everything it needs comes in as `deps`: a token reader, a fetch, and a
// READ of the cooldown (how long an endpoint is still cooling). So a refusal here cannot cool, count against or
// store anything for the SPX and SPY reads. An endpoint that is already cooling is not called.
//
// PRIVACY. The answer carries statuses, key NAMES, a short list of price and time fields, and candle counts and
// times. No header, token or account value is returned or logged; text taken from a refusal is scrubbed first.

import { etFullLabel } from "../shared/etTime";
import { futuresContractKey, futuresQuoteEntry, invalidSymbolsOf } from "./schwabFutures";

export const FUTURES_PROBE_ROOTS: readonly string[] = ["/ES", "/MES"];
export const FUTURES_PROBE_HOLD_MS = 60_000;
export const FUTURES_PROBE_TIMEOUT_MS = 10_000;
const SCHWAB_BASE = "https://api.schwabapi.com";
const EP_QUOTES = "marketdata/v1/quotes";
const EP_HISTORY = "marketdata/v1/pricehistory";
const EP_CHAINS = "marketdata/v1/chains";

type FetchLike = (url: string, init: { signal?: AbortSignal; headers: Record<string, string> }) => Promise<{
  status: number;
  ok: boolean;
  text: () => Promise<string>;
}>;

export interface FuturesProbeDeps {
  /** True on the demo edition: nothing is asked for. */
  isDemo: () => boolean;
  /** The existing token handling (server/schwab.ts getAccessToken). Null when not connected. */
  getToken: () => Promise<string | null>;
  fetch: FetchLike;
  /** READ ONLY: milliseconds an endpoint ("marketdata/v1/pricehistory") is still cooling, 0 when it is not. */
  cooldownRemainingMs: (endpoint: string) => number;
  now?: () => number;
  log?: (line: string) => void;
  timeoutMs?: number;
}

export interface ProbeTime { ms: number; eastern: string }

export interface ProbeCall {
  call: string;
  endpoint: string;
  /** What was asked (symbols and bar sizes only). */
  asked: Record<string, string | number>;
  /** "ok" Schwab answered 2xx; "refused" another status; "skipped" no request was made; "failed" no answer came. */
  outcome: "ok" | "refused" | "skipped" | "failed";
  httpStatus: number | null;
  /** Why it was skipped, refused or failed. Null when ok. */
  reason: string | null;
  topLevelKeys: string[];
  contractKey: string | null;
  invalidSymbols: string[];
  quote?: {
    /** The key of the answer the entry was found under. */
    foundUnder: string;
    /** Field NAMES per block of the entry (quote, reference, ...), and the entry's own names under "entry". */
    fieldNames: Record<string, string[]>;
    /** The only values returned: last, mark, and any numeric field whose name says close or settle. */
    prices: Record<string, number>;
    quoteTime: ProbeTime | null;
    tradeTime: ProbeTime | null;
  } | null;
  candles?: {
    count: number;
    first: ProbeTime | null;
    last: ProbeTime | null;
    /** Candles whose start time is before 9:30 AM or at or after 4:00 PM Eastern. */
    outsideRegularHours: boolean;
    outsideRegularHoursCount: number;
    /** The earliest and latest clock time of day (Eastern) any candle starts at. */
    earliestClockEastern: string | null;
    latestClockEastern: string | null;
  } | null;
  chain?: {
    status: string | null;
    isDelayed: boolean | null;
    underlyingSymbol: string | null;
    callExpirations: number;
    putExpirations: number;
    contracts: number;
  } | null;
}

export interface FuturesProbeResult {
  probe: "schwab-futures";
  ran: boolean;
  /** True when this is the last result repeated because a run was made inside the hold window. */
  held: boolean;
  holdSecondsRemaining: number;
  root: string;
  ranAt: ProbeTime | null;
  note: string;
  contractKey: string | null;
  calls: ProbeCall[];
}

export type FuturesProbeReply = { httpStatus: 200 | 400; body: FuturesProbeResult | { error: string; allowedRoots: string[] } };

/** The root to probe from the query (?root=/ES), or null when it is not on the allow-list. Default /ES. */
export function probeRoot(raw: unknown): string | null {
  if (raw == null || raw === "") return "/ES";
  if (typeof raw !== "string") return null;
  const s = raw.trim().toUpperCase();
  return FUTURES_PROBE_ROOTS.includes(s) ? s : null;
}

/** Text from outside made safe to return: the token removed, then anything shaped like a credential, an email or an account number. */
export function scrubProbeText(text: unknown, secrets: Array<string | null | undefined> = [], max = 200): string {
  let s = typeof text === "string" ? text : "";
  for (const sec of secrets) if (sec && sec.length >= 4) s = s.split(sec).join("[removed]");
  s = s
    .replace(/Bearer\s+\S+/gi, "[removed]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[removed]")
    .replace(/[A-Za-z0-9_\-+/=]{24,}/g, "[removed]")
    .replace(/\d{7,}/g, "[removed]");
  return s.length > max ? `${s.slice(0, max)}...` : s;
}

const ET_CLOCK = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function etMinuteOfDay(ms: number): number {
  const parts = ET_CLOCK.formatToParts(new Date(ms));
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? "0") % 24;
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return h * 60 + m;
}
function clock12(min: number): string {
  const h = Math.floor(min / 60), m = min % 60;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
function probeTime(ms: unknown): ProbeTime | null {
  return typeof ms === "number" && Number.isFinite(ms) && ms > 0 ? { ms, eastern: etFullLabel(ms) } : null;
}

/** Count, first and last time, and whether any candle starts outside 9:30 AM to 4:00 PM Eastern. */
export function summarizeCandles(data: unknown): NonNullable<ProbeCall["candles"]> | null {
  const list = (data as any)?.candles;
  if (!Array.isArray(list)) return null;
  const times: number[] = list.map((c) => c?.datetime).filter((t) => typeof t === "number" && Number.isFinite(t) && t > 0);
  if (!times.length) return { count: list.length, first: null, last: null, outsideRegularHours: false, outsideRegularHoursCount: 0, earliestClockEastern: null, latestClockEastern: null };
  let lo = times[0], hi = times[0], outside = 0, minClock = 1440, maxClock = -1;
  for (const t of times) {
    if (t < lo) lo = t;
    if (t > hi) hi = t;
    const mod = etMinuteOfDay(t);
    if (mod < 570 || mod >= 960) outside++;
    if (mod < minClock) minClock = mod;
    if (mod > maxClock) maxClock = mod;
  }
  return {
    count: list.length, first: probeTime(lo), last: probeTime(hi),
    outsideRegularHours: outside > 0, outsideRegularHoursCount: outside,
    earliestClockEastern: clock12(minClock), latestClockEastern: clock12(maxClock),
  };
}

const KEY_NAME = /^[A-Za-z0-9_$/.\-]{1,40}$/;
function keyNames(obj: unknown, secrets: string[], cap = 60): string[] {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return [];
  return Object.keys(obj as object).slice(0, cap).map((k) => (KEY_NAME.test(k) ? scrubProbeText(k, secrets, 40) : "[removed]"));
}

/** Field names of a quote entry and the few values the probe returns. */
export function summarizeQuoteEntry(key: string, entry: any, secrets: string[] = []): NonNullable<ProbeCall["quote"]> {
  const fieldNames: Record<string, string[]> = { entry: keyNames(entry, secrets) };
  for (const [block, value] of Object.entries(entry ?? {})) {
    if (value && typeof value === "object" && !Array.isArray(value) && KEY_NAME.test(block)) fieldNames[block] = keyNames(value, secrets);
  }
  const qd = entry?.quote && typeof entry.quote === "object" ? entry.quote : {};
  const prices: Record<string, number> = {};
  for (const [name, value] of Object.entries(qd)) {
    if (typeof value !== "number" || !Number.isFinite(value) || !KEY_NAME.test(name)) continue;
    if (/time|date/i.test(name)) continue;
    if (name === "lastPrice" || name === "mark" || /close|settle/i.test(name)) prices[name] = value;
  }
  return { foundUnder: scrubProbeText(key, secrets, 40), fieldNames, prices, quoteTime: probeTime(qd.quoteTime), tradeTime: probeTime(qd.tradeTime) };
}

function summarizeChain(data: any): NonNullable<ProbeCall["chain"]> | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const count = (map: any) => {
    let exps = 0, contracts = 0;
    if (map && typeof map === "object") for (const strikes of Object.values(map)) {
      exps++;
      if (strikes && typeof strikes === "object") for (const rows of Object.values(strikes as object)) contracts += Array.isArray(rows) ? rows.length : 0;
    }
    return { exps, contracts };
  };
  const c = count(data.callExpDateMap), p = count(data.putExpDateMap);
  const und = typeof data.underlying?.symbol === "string" ? data.underlying.symbol : typeof data.symbol === "string" ? data.symbol : null;
  return {
    status: typeof data.status === "string" ? scrubProbeText(data.status, [], 40) : null,
    isDelayed: typeof data.isDelayed === "boolean" ? data.isDelayed : null,
    underlyingSymbol: und != null && KEY_NAME.test(und) ? und : null,
    callExpirations: c.exps, putExpirations: p.exps, contracts: c.contracts + p.contracts,
  };
}

/** The reason a refusal body gives, from the fields Schwab uses for it. Scrubbed; never the whole body. */
function refusalReason(status: number, data: any, raw: string, secrets: string[]): string {
  const parts: string[] = [];
  const add = (v: unknown) => { if (typeof v === "string" && v.trim() && parts.length < 3) parts.push(v.trim()); };
  if (data && typeof data === "object") {
    add(data.message); add(data.error_description); if (typeof data.error === "string") add(data.error);
    const errs = Array.isArray(data.errors) ? data.errors : [];
    for (const e of errs) { add(e?.title); add(e?.detail); add(e?.message); }
  } else if (raw && raw.length < 300 && !/[<{]/.test(raw)) add(raw);
  const said = scrubProbeText(parts.join("; "), secrets);
  return said ? `HTTP ${status}: ${said}` : `HTTP ${status} with no reason in the answer`;
}

interface Plan { call: string; endpoint: string; params: Record<string, string | number> }

/**
 * A probe with its own hold window. `run(rawRoot)` makes at most six requests, one after another, and answers
 * with what came back. A second run inside the hold window repeats the last result, marked held.
 */
export function createFuturesProbe(deps: FuturesProbeDeps) {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((line: string) => console.log(line));
  const timeoutMs = deps.timeoutMs ?? FUTURES_PROBE_TIMEOUT_MS;
  let last: { at: number; result: FuturesProbeResult } | null = null;
  let running: Promise<FuturesProbeResult> | null = null;

  const base = (root: string): FuturesProbeResult => ({
    probe: "schwab-futures", ran: false, held: false, holdSecondsRemaining: 0, root, ranAt: null, note: "", contractKey: null, calls: [],
  });

  async function one(plan: Plan, token: string, refused429: Set<string>): Promise<{ row: ProbeCall; data: any }> {
    const secrets = [token];
    const row: ProbeCall = {
      call: plan.call, endpoint: plan.endpoint, asked: plan.params, outcome: "skipped", httpStatus: null, reason: null,
      topLevelKeys: [], contractKey: null, invalidSymbols: [],
    };
    let cooling = 0;
    try { cooling = Number(deps.cooldownRemainingMs(plan.endpoint)) || 0; } catch { cooling = 0; }
    if (cooling > 0) {
      row.reason = `skipped: cooling (this endpoint is resting for about ${Math.ceil(cooling / 1000)} more seconds after an earlier refusal; no request was made)`;
      return { row, data: null };
    }
    if (refused429.has(plan.endpoint)) {
      row.reason = "skipped: an earlier call in this run was answered 429 (too many requests) on this endpoint; no further request was made";
      return { row, data: null };
    }
    const url = new URL(`${SCHWAB_BASE}/${plan.endpoint}`);
    for (const [k, v] of Object.entries(plan.params)) url.searchParams.set(k, String(v));
    let status = 0, text = "";
    try {
      const res = await deps.fetch(url.toString(), {
        signal: AbortSignal.timeout(timeoutMs),
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      });
      status = res.status;
      text = await res.text();
    } catch (e: any) {
      const name = e?.name === "TimeoutError" || e?.name === "AbortError" ? `no answer within ${Math.round(timeoutMs / 1000)} seconds` : "the request did not complete";
      row.outcome = "failed";
      row.httpStatus = status || null;
      row.reason = name;
      return { row, data: null };
    }
    row.httpStatus = status;
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    row.topLevelKeys = keyNames(data, secrets, 30);
    row.invalidSymbols = invalidSymbolsOf(data).slice(0, 10).map((s) => scrubProbeText(s, secrets, 40));
    if (status === 429) refused429.add(plan.endpoint);
    if (status < 200 || status >= 300) {
      row.outcome = "refused";
      row.reason = refusalReason(status, data, text, secrets);
      return { row, data: null };
    }
    row.outcome = "ok";
    if (data == null) row.reason = "the answer was not JSON";
    else if (row.invalidSymbols.length) row.reason = `Schwab named these as symbols it does not recognise: ${row.invalidSymbols.join(", ")}`;
    return { row, data };
  }

  async function runOnce(root: string): Promise<FuturesProbeResult> {
    const out = base(root);
    const token = await deps.getToken();
    if (!token) {
      out.note = "Schwab is not connected, so no request was made.";
      return out;
    }
    const startedAt = now();
    out.ran = true;
    out.ranAt = probeTime(startedAt);
    const refused429 = new Set<string>();
    const secrets = [token];

    // 1. The quote, which also names the contract the root resolves to.
    const q = await one({ call: "quote", endpoint: EP_QUOTES, params: { symbols: root } }, token, refused429);
    let contractKey: string | null = null;
    if (q.data) {
      const found = futuresQuoteEntry(q.data, root);
      if (found) {
        contractKey = futuresContractKey(root, found.key, found.entry);
        q.row.quote = summarizeQuoteEntry(found.key, found.entry, secrets);
      } else {
        q.row.quote = null;
        if (!q.row.reason) q.row.reason = `the answer has no single entry for ${root}`;
      }
    }
    q.row.contractKey = contractKey;
    out.contractKey = contractKey;
    out.calls.push(q.row);

    // 2-5. Price history: daily and 5-minute, for the root and for the contract.
    const daily = (symbol: string) => ({ symbol, periodType: "month", period: 1, frequencyType: "daily", frequency: 1 });
    const fiveMin = (symbol: string) => ({ symbol, periodType: "day", period: 2, frequencyType: "minute", frequency: 5, needExtendedHoursData: "true", endDate: startedAt });
    const history: Array<{ call: string; symbol: string | null; params: (s: string) => Record<string, string | number> }> = [
      { call: "history_daily_root", symbol: root, params: daily },
      { call: "history_5min_root", symbol: root, params: fiveMin },
      { call: "history_daily_contract", symbol: contractKey, params: daily },
      { call: "history_5min_contract", symbol: contractKey, params: fiveMin },
    ];
    for (const h of history) {
      if (!h.symbol || (h.symbol === root && h.call.endsWith("_contract"))) {
        out.calls.push({
          call: h.call, endpoint: EP_HISTORY, asked: {}, outcome: "skipped", httpStatus: null,
          reason: "skipped: the quote did not name a dated contract, so there is no contract key to ask with",
          topLevelKeys: [], contractKey: null, invalidSymbols: [],
        });
        continue;
      }
      const r = await one({ call: h.call, endpoint: EP_HISTORY, params: h.params(h.symbol) }, token, refused429);
      r.row.contractKey = h.symbol === root ? null : h.symbol;
      if (r.data) {
        r.row.candles = summarizeCandles(r.data);
        if (!r.row.candles && !r.row.reason) r.row.reason = "the answer has no candles list";
        else if (r.row.candles && r.row.candles.count === 0 && !r.row.reason) r.row.reason = "Schwab answered with an empty candles list";
      }
      out.calls.push(r.row);
    }

    // 6. The option chain, two strikes only.
    const c = await one({ call: "chain", endpoint: EP_CHAINS, params: { symbol: root, contractType: "ALL", strikeCount: 2, includeUnderlyingQuote: "true" } }, token, refused429);
    if (c.data) c.row.chain = summarizeChain(c.data);
    out.calls.push(c.row);

    out.note = "Read-only check. Nothing here is stored, and a refusal here does not rest any endpoint for the rest of the app.";
    log(`[schwab] futures-probe ${out.calls.map((r) => `${r.call}=${r.httpStatus ?? r.outcome}`).join(" ")}`);
    return out;
  }

  async function run(rawRoot?: unknown): Promise<FuturesProbeReply> {
    const root = probeRoot(rawRoot);
    if (!root) return { httpStatus: 400, body: { error: "root is not on the allow-list", allowedRoots: [...FUTURES_PROBE_ROOTS] } };
    if (deps.isDemo()) {
      const out = base(root);
      out.note = "Not run on the demo. The demo uses simulated sample data and never calls Schwab.";
      return { httpStatus: 200, body: out };
    }
    const t = now();
    if (last && t - last.at < FUTURES_PROBE_HOLD_MS) {
      return { httpStatus: 200, body: { ...last.result, held: true, holdSecondsRemaining: Math.ceil((FUTURES_PROBE_HOLD_MS - (t - last.at)) / 1000) } };
    }
    if (running) {
      const shared = await running;
      return { httpStatus: 200, body: { ...shared, held: true, holdSecondsRemaining: Math.ceil(FUTURES_PROBE_HOLD_MS / 1000) } };
    }
    running = runOnce(root);
    try {
      const result = await running;
      // A run that made no request (not connected) is not held: the next one may run as soon as Schwab is connected.
      if (result.ran) last = { at: now(), result };
      return { httpStatus: 200, body: result };
    } finally {
      running = null;
    }
  }

  return { run };
}
