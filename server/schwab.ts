/**
 * server/schwab.ts
 * Charles Schwab API integration: OAuth token management + market data helpers.
 * Schwab is the only market-data source (user decision 2026-10-08): no CBOE,
 * no Yahoo. When Schwab cannot answer, callers get null / an error state.
 */

// Token row access goes through the encrypted store (AES-256-GCM, BATCAVE_TOKEN_KEY).
import { refreshExpiryAfterRefresh } from "../shared/refreshClock";
import { futuresContractKey, futuresQuoteEntry, invalidSymbolsOf, isFutureRoot } from "./schwabFutures";
import { regularFields } from "./schwabQuoteFields";
import { saveDailyPayload, restoreDailyPayloads } from "./schwabCacheStore";
import { AsyncLocalStorage } from "node:async_hooks";
import { applyOiHold, type ChainOiState } from "./oiHold";
import type { ChainSegmentLike } from "./schwabDataPolicy";
import { readSchwabTokens, writeSchwabTokens, deleteSchwabTokens, tokenStoreStatus, type TokenStoreStatus } from "./schwabTokenStore";
import { observeQuote } from "./quoteShield";
import { shareInflight } from "./inflightShare";
import { etDate, addDays, isRegularSessionOpen, lastSessionDate } from "./exchangeCalendar";
import { quoteFreshness } from "./quoteFreshness";
import { gexByStrikeFromChain } from "./gammaProfile";
import {
  FRESH_TTL_MS, freshTtlMs, schwabDataKind, staleServeDecision, freshFreshness, maxServeAgeMs, cacheEntryUnservable, lastSettledCloseMs,
  chainStrikePlan, strikeCoverage, inferStrikeCountSemantics, atmIvFromChain, chainIsDelayed, observedStrikeSpacing,
  chainAsOf, chainLadderSegments, ladderBandDte, mergeChainSegments,
  type SchwabDataKind, type SchwabFreshness, type StrikeCoverage, type StrikeCountSemantics,
  type ChainCoverage, type ChainAsOfBasis, schwabHistoryWindow, serveSettledDailyUnderPressure,
} from "./schwabDataPolicy";
import { streamEquityQuote } from "./streamStore";
import { parseStreamerInfo, startSchwabStream, streamConfigFromEnv, type StreamerInfo, type WebSocketLike } from "./schwabStream";
import { oauthErrorCode } from "./oauthError";
import { newOAuthState, schwabRedirectUri, type OAuthReturnTo } from "./schwabOAuth";
import { editionFromEnv } from "../shared/edition";
import { demoSchwabPayload } from "./demoMarket";
import { createSchwabInputValidator } from "./schwabInputValidation";

// Demo edition (BATCAVE_EDITION=demo): a simulated market answers every
// Schwab REST call (server/demoMarket.ts). Schwab is never called, sign-in is
// refused, stored tokens are ignored and the streamer stays off.
const DEMO_TOKEN = "demo-sample-data";
export function isDemoEdition(): boolean {
  return editionFromEnv() === "demo";
}
const DEMO_SIGN_IN_OFF = "This demo runs on simulated sample data; Schwab sign-in is turned off.";
import { makeEvidenceAcquisition, type EvidenceAcquisition } from "../shared/evidenceAcquisition";
import { createHash } from "node:crypto";
import { serialize, deserialize } from "node:v8";

// ─── Credentials from environment (read lazily to avoid import-order issues) ──
const getClientId = () => process.env.SCHWAB_CLIENT_ID ?? "";
const getClientSecret = () => process.env.SCHWAB_CLIENT_SECRET ?? "";
const getRedirectUri = () => schwabRedirectUri() || "https://127.0.0.1";

const SCHWAB_BASE = "https://api.schwabapi.com";
// Every Schwab request is bounded: a request that never answers used to hold
// its caller (and anything joining a shared build) for the undici default of
// five minutes. Data requests get 30 s per attempt (a 45-DTE SPY chain is a
// few MB), token calls 15 s, the self-test probes 10 s.
const SCHWAB_FETCH_TIMEOUT_MS = (() => { const n = Number(process.env.SCHWAB_FETCH_TIMEOUT_MS); return Number.isFinite(n) && n >= 1000 ? n : 30_000; })();
const SCHWAB_TOKEN_TIMEOUT_MS = 15_000;
/** "timed out after N s" for an AbortSignal.timeout abort, else the error's message. */
function fetchErrorText(e: unknown, timeoutMs: number): string {
  const x = e as { name?: unknown; message?: unknown } | null;
  if (x && (x.name === "TimeoutError" || x.name === "AbortError")) return `timed out after ${Math.round(timeoutMs / 1000)} s`;
  return typeof x?.message === "string" && x.message ? x.message : "network";
}
const TOKEN_URL = `${SCHWAB_BASE}/v1/oauth/token`;
const MARKET_BASE = `${SCHWAB_BASE}/marketdata/v1`;

// ─── Token management ─────────────────────────────────────────────────────────

// Refresh-storm guards: when a refresh fails, every caller used to retry on
// its own poll cycle (thousands of doomed refresh POSTs per day, which also
// trips Akamai 403s). One in-flight refresh is shared, failures back off 60s,
// and an invalid_grant response stops attempts until the user re-auths.
let _refreshInflight: Promise<string | null> | null = null;
let _refreshFailUntil = 0;
let _refreshDead = false; // invalid_grant: refresh token revoked/expired

export function clearRefreshBackoff(): void {
  _refreshFailUntil = 0;
  _refreshDead = false;
}

/** Retrieve a valid access token, auto-refreshing if needed. Returns null if not connected. */
export async function getAccessToken(lookaheadMs = 60_000): Promise<string | null> {
  if (isDemoEdition()) return DEMO_TOKEN;
  const CLIENT_ID = getClientId();
  const CLIENT_SECRET = getClientSecret();
  if (!CLIENT_ID || !CLIENT_SECRET) return null;
  const tok = readSchwabTokens(); // decrypts; null when none, locked or undecryptable
  if (tok.status !== "ok") return null;
  const row = tok.row;
  const now = Date.now();
  if (row.refreshExpiresAt < now) return null; // refresh token expired — needs full re-auth
  if (row.expiresAt > now + lookaheadMs) return row.accessToken; // still valid
  if (_refreshDead || now < _refreshFailUntil) return null; // backing off
  if (_refreshInflight) return _refreshInflight; // coalesce concurrent callers
  _refreshInflight = doRefresh(row, CLIENT_ID, CLIENT_SECRET).finally(() => {
    _refreshInflight = null;
  });
  return _refreshInflight;
}

async function doRefresh(
  row: { refreshToken: string; refreshExpiresAt: number },
  CLIENT_ID: string,
  CLIENT_SECRET: string,
): Promise<string | null> {
  const now = Date.now();
  try {
    const basic = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64");
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      signal: AbortSignal.timeout(SCHWAB_TOKEN_TIMEOUT_MS),
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: row.refreshToken,
      }),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      // Log and keep the HTTP status and OAuth error code only (RFC 6749 s5.2:
      // a short token like "invalid_grant"); never the raw response body.
      const errCode = oauthErrorCode(errTxt);
      console.warn("[schwab] token refresh failed:", res.status, errCode);
      _lastRefreshError = { at: now, status: res.status, message: errCode };
      if (/invalid_grant/i.test(errTxt)) {
        _refreshDead = true; // refresh token is gone; retrying is pointless until re-auth
      } else {
        _refreshFailUntil = Date.now() + 60_000;
      }
      return null;
    }
    const data = await res.json();
    const newExpiresAt = now + (data.expires_in ?? 1800) * 1000;
    // Only extend the 7-day refresh-token clock when Schwab actually issues a
    // NEW refresh token. Extending it on every access refresh hid the real
    // expiry: status showed days left while every refresh was 401'ing.
    // (shared/refreshClock.ts: the same token coming back does not restart its seven days.)
    const newRefreshExpiresAt = refreshExpiryAfterRefresh(row.refreshToken, row.refreshExpiresAt, data.refresh_token, now);
    const saved = writeSchwabTokens({
      accessToken: data.access_token,
      refreshToken: data.refresh_token || row.refreshToken,
      expiresAt: newExpiresAt,
      refreshExpiresAt: newRefreshExpiresAt,
      updatedAt: now,
    });
    if (!saved.ok) console.warn("[schwab] refreshed token not persisted:", saved.reason);
    console.log("[schwab] token refreshed successfully");
    _lastRefreshError = null;
    return data.access_token;
  } catch (e: any) {
    const why = fetchErrorText(e, SCHWAB_TOKEN_TIMEOUT_MS);
    console.warn("[schwab] token refresh exception:", why);
    _lastRefreshError = { at: Date.now(), status: 0, message: why };
    _refreshFailUntil = Date.now() + 60_000;
    return null;
  }
}

/** Exchange an authorization code for tokens and persist them. */
export async function exchangeCodeForTokens(code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (isDemoEdition()) return { ok: false, error: DEMO_SIGN_IN_OFF };
  const CLIENT_ID = getClientId();
  const CLIENT_SECRET = getClientSecret();
  const REDIRECT_URI = getRedirectUri();
  if (!CLIENT_ID || !CLIENT_SECRET) return { ok: false, error: "Schwab credentials not configured" };
  try {
    const basic = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64");
    const decodedCode = decodeURIComponent(code);
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      signal: AbortSignal.timeout(SCHWAB_TOKEN_TIMEOUT_MS),
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: decodedCode,
        redirect_uri: REDIRECT_URI,
      }),
    });
    if (!res.ok) {
      // Status + OAuth error code only (as the refresh path): the raw body is
      // never logged or returned to the caller.
      const errCode = oauthErrorCode(await res.text().catch(() => ""));
      console.error("[schwab] code exchange failed:", res.status, errCode);
      return { ok: false, error: `Token exchange failed (${res.status}): ${errCode}` };
    }
    const data = await res.json();
    const now = Date.now();
    const expiresAt = now + (data.expires_in ?? 1800) * 1000;
    const refreshExpiresAt = now + 7 * 24 * 60 * 60 * 1000;
    // Upsert row id=1, encrypted at rest (schwabTokenStore.ts); refuses to
    // store when the token key is missing on a reachable bind.
    const saved = writeSchwabTokens({ accessToken: data.access_token, refreshToken: data.refresh_token, expiresAt, refreshExpiresAt, updatedAt: now });
    if (!saved.ok) return { ok: false, error: `Token storage locked: ${saved.reason}` };
    console.log("[schwab] tokens persisted — connected!");
    clearRefreshBackoff(); // fresh tokens: forget any invalid_grant dead state
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: fetchErrorText(e, SCHWAB_TOKEN_TIMEOUT_MS) };
  }
}

// In-memory last-refresh-error tracker. Cleared on successful refresh.
let _lastRefreshError: { at: number; status: number; message: string } | null = null;
/** Last time Schwab answered 401 to a request even after a forced token refresh. */
let _lastUnauthorizedAt: number | null = null;
// A 401 forces at most one token refresh per minute across ALL callers: with
// the refresh endpoint working and market data answering 401 to every request
// (entitlement, Schwab-side invalidation), each distinct request would
// otherwise refresh, retry, 401 again, and the next poll would repeat it, up
// to the request cap. After that minute the 401 is recorded without a refresh.
let _forced401RefreshAt = 0;
const FORCED_401_REFRESH_MIN_GAP_MS = 60_000;

/** Returns the current Schwab connection status.
 *  needsReauth fires when:
 *    • no tokens stored, OR
 *    • refresh token expired, OR
 *    • last refresh attempt failed AND access token already expired
 *  The third case fixes the silent-death bug where the row sat with a valid
 *  refreshExpiresAt but every refresh attempt was 401’ing.
 */
export function getSchwabStatus(): {
  connected: boolean;
  expiresIn: number;
  refreshExpiresIn: number;
  needsReauth: boolean;
  staleAccessToken: boolean;
  lastRefreshError: { at: number; status: number; message: string } | null;
  /** Token storage at rest: mode (encrypted / plaintext-local / locked) and why. */
  tokenStore: TokenStoreStatus;
  /** Demo edition: "connected" to the simulated market, not to Schwab. */
  demo?: boolean;
  /** Schwab refused the token (401) after a forced refresh, and no request has succeeded since; null otherwise. */
  unauthorizedAt?: number | null;
} {
  if (isDemoEdition()) {
    return {
      connected: true, expiresIn: 1800, refreshExpiresIn: 7 * 86400, needsReauth: false,
      staleAccessToken: false, lastRefreshError: null, tokenStore: tokenStoreStatus(), demo: true,
    };
  }
  const tok = readSchwabTokens();
  if (tok.status !== "ok") {
    // none, locked (no key on a reachable bind) or decrypt_failed: not connected,
    // with tokenStore.reason saying which.
    return {
      connected: false,
      expiresIn: 0,
      refreshExpiresIn: 0,
      needsReauth: true,
      staleAccessToken: false,
      lastRefreshError: _lastRefreshError,
      tokenStore: tokenStoreStatus(),
    };
  }
  const row = tok.row;
  const now = Date.now();
  const refreshExpired = row.refreshExpiresAt < now;
  const accessExpired = row.expiresAt < now;
  // If access token is expired AND the most recent refresh attempt failed,
  // we're effectively dead even if refreshExpiresAt looks fine. This is the bug
  // that lets the dashboard sit silent for hours.
  const refreshKnownBad =
    _lastRefreshError != null &&
    _lastRefreshError.at > row.updatedAt &&
    accessExpired;
  // Schwab refused the token after a forced refresh and no request has
  // succeeded since (a success clears it): the connection is not usable,
  // whatever the expiry says. Time-bounded to 10 min unless the refresh token
  // is known dead (invalid_grant), when it holds until re-auth replaces the row.
  const unauthorizedRecently = _lastUnauthorizedAt != null && _lastUnauthorizedAt > row.updatedAt
    && (_refreshDead || now - _lastUnauthorizedAt < 10 * 60_000);
  const needsReauth = refreshExpired || refreshKnownBad || unauthorizedRecently;
  const connected = !needsReauth && row.expiresAt > 0;
  return {
    connected,
    unauthorizedAt: unauthorizedRecently ? _lastUnauthorizedAt : null,
    expiresIn: Math.max(0, Math.floor((row.expiresAt - now) / 1000)),
    refreshExpiresIn: Math.max(0, Math.floor((row.refreshExpiresAt - now) / 1000)),
    needsReauth,
    staleAccessToken: accessExpired && !refreshExpired,
    lastRefreshError: _lastRefreshError,
    tokenStore: tokenStoreStatus(),
  };
}

/** Returns the OAuth authorize URL to open in a new tab (website) or in the
 *  iOS app's Safari sheet (returnTo "app": the callback redirects to the
 *  app's URL scheme instead of the website). */
export function getAuthUrl(returnTo: OAuthReturnTo = "web"): string {
  if (isDemoEdition()) throw new Error(DEMO_SIGN_IN_OFF);
  const params = new URLSearchParams({
    response_type: "code",
    client_id: getClientId(),
    redirect_uri: getRedirectUri(),
    // One-time value checked by the automatic callback (login-CSRF guard);
    // harmless for the paste-back flow.
    state: newOAuthState(Date.now(), returnTo),
  });
  return `${SCHWAB_BASE}/v1/oauth/authorize?${params.toString()}`;
}

/** Clears stored tokens (disconnect). */
export function clearTokens(): void {
  deleteSchwabTokens();
}

// ─── Generic Schwab fetch with cache + 429 backoff + self-throttle ────────────
//
// Every cached payload keeps its real fetch time. A payload younger than its
// FRESH_TTL is reused as fresh. When a refresh fails (403/429/5xx/throttle/
// network) the cached payload is served only while it is younger than
// maxServeAgeMs(kind) and is marked stale with its age; past that the caller
// gets null (unavailable). Policy and limits: server/schwabDataPolicy.ts.

type CacheEntry = { data: any; fetchedAt: number; expiresAt: number; fingerprint?: string; kind: SchwabDataKind };
// Evidence receipts (Trade Brief): the successful body receipt is tied to the
// parsed payload. Opt-in readers verify the fingerprint and take an isolated copy;
// a missing fingerprint or a changed payload stays unverified.
const payloadFingerprint = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
function fingerprintPayload(data: any): string | undefined {
  try { return payloadFingerprint(serialize(data)); } catch { return undefined; }
}
/** SPY's last plain 45-day chain reply, for the morning record (server/morningReads.ts): the copy the Chart banner was just counted from. */
let _heldSpyChain: OptionChainOk | null = null;
export const heldSpyChain = (): OptionChainOk | null => _heldSpyChain;
/**
 * A symbol's daily bars from the replies already in the cache, the newest that reaches back to `fromMs`, with the time it
 * was fetched. Asks Schwab for nothing; null when none is held.
 */
export function heldDailyBars(symbol: string, fromMs: number): { candles: any[]; fetchedAtMs: number } | null {
  if (isDemoEdition()) return null;
  restoreDailyCacheOnce();
  const wire = _normalizeIndexSymbol(symbol);
  let best: { candles: any[]; fetchedAtMs: number } | null = null;
  for (const [key, e] of _cache) {
    if (e.kind !== "daily_bars" || !key.startsWith("marketdata/v1/pricehistory|")) continue;
    const p = new URLSearchParams(key.slice(key.indexOf("|") + 1).replace(/\+/g, "%2B"));
    if (p.get("symbol") !== wire || p.get("frequencyType") !== "daily" || p.get("frequency") !== "1") continue;
    const candles = Array.isArray(e.data?.candles) ? e.data.candles : [];
    if (!candles.length || !(Number(candles[0]?.datetime) <= fromMs) || (best && best.fetchedAtMs >= e.fetchedAt)) continue;
    best = { candles, fetchedAtMs: e.fetchedAt };
  }
  return best;
}
type SchwabFetchOpts = { skipCache?: boolean; onAcquisition?: (metadata: EvidenceAcquisition) => void;
  priority?: "interactive"; onBudgetBlocked?: () => void;
  /** Serve a cached copy only when it was fetched no longer ago than this (still within the kind's TTL). */
  maxAgeMs?: number };
const _cache = new Map<string, CacheEntry>();
// Eviction: an entry that can never be served again (schwabDataPolicy
// cacheEntryUnservable) leaves the map. Keys carry expiry windows and date
// ranges, so the map used to grow by every distinct request ever made.
const CACHE_SWEEP_MS = 5 * 60_000;
let _lastCacheSweep = 0;
let _cacheEvicted = 0;
export function sweepSchwabCache(nowMs: number = Date.now()): number {
  let n = 0;
  const settled = lastSettledCloseMs(nowMs); // once per sweep: Intl formatting per entry would block the loop
  for (const [k, e] of _cache) {
    if (cacheEntryUnservable(e.kind, e.fetchedAt, nowMs, settled)) { _cache.delete(k); n++; }
  }
  _cacheEvicted += n;
  _lastCacheSweep = nowMs;
  return n;
}

// After a restart: daily price-history payloads kept on disk go back into the cache once, with their real
// fetch time and original expiry, so the first page load does not ask Schwab for every panel's history at once.
// A restored entry carries no fingerprint: an evidence receipt for it stays unverified.
let _settledServedUnderPressure = 0;
let _dailyRestored = false;
let _dailyRestoredCount = 0;
function restoreDailyCacheOnce(): void {
  if (_dailyRestored) return;
  _dailyRestored = true;
  for (const e of restoreDailyPayloads()) {
    if (_cache.has(e.cacheKey)) continue;
    _cache.set(e.cacheKey, { data: e.data, fetchedAt: e.fetchedAt, expiresAt: e.expiresAt, kind: "daily_bars" });
    _dailyRestoredCount++;
  }
  if (_dailyRestoredCount) console.log(`[schwab] restored ${_dailyRestoredCount} daily price-history payloads kept from before the restart`);
}

// Self-throttle: track requests in last 60s. Schwab limit ~120/min on marketdata.
// We cap at 100/min to leave headroom.
const _reqLog: number[] = [];
// Who spends the budget: recent requests by caller (path + symbol + stack frame), diag only.
const _reqWho: Array<{ t: number; k: string }> = [];
const MAX_REQ_PER_MIN = 100;
// Keep manual, bounded stock research usable during collector startup bursts.
// This is a reservation inside the existing limit, never extra provider capacity.
const BACKGROUND_REQ_PER_MIN = 85;
/** Background cap for the first BOOT_RAMP_MS after start: the engines all warm
 *  their caches at once and would otherwise take the whole budget before the
 *  first screen asks for anything. */
const BOOT_BACKGROUND_REQ_PER_MIN = 60;
const BOOT_RAMP_MS = 180_000;
const _bootAt = Date.now();
/** Set for the life of an /api request: Schwab reads made while serving a
 *  screen are interactive; timers and engines run outside it (background). */
export const schwabRequestContext = new AsyncLocalStorage<{ interactive: boolean; route?: string }>();
/** Longest a request waits for a free slot before it reads unavailable. */
const SLOT_WAIT_MS = 15_000;

function _trimReqLog() {
  const cutoff = Date.now() - 60_000;
  while (_reqLog.length && _reqLog[0] < cutoff) _reqLog.shift();
  while (_reqWho.length && _reqWho[0].t < cutoff) _reqWho.shift();
}

// Per-endpoint cooldown after 429. Map<endpoint-prefix, expiresAt>.
const _cooldown = new Map<string, number>();
// Per-endpoint 403 streak counter — reset on success.
const _403Streak = new Map<string, number>();

/** Stale serves and refusals per data kind (diagnostics; reset after 5 min idle). */
const _degraded = new Map<string, { staleServed: number; unavailable: number; lastTs: number; lastReason: string }>();
function _recordDegraded(kind: SchwabDataKind, served: boolean, reason: string) {
  const now = Date.now();
  const cur = _degraded.get(kind);
  const base = !cur || now - cur.lastTs > 300_000 ? { staleServed: 0, unavailable: 0, lastTs: now, lastReason: reason } : cur;
  if (served) base.staleServed += 1; else base.unavailable += 1;
  base.lastTs = now;
  base.lastReason = reason;
  _degraded.set(kind, base);
}

/** Last chain payload per symbol: strikeCount sent, bytes received, contracts, coverage. */
const _chainCost = new Map<string, { strikeCount: number; bytes: number; contracts: number; at: number; coverage: StrikeCoverage | null }>();
let _lastResponseBytes = 0;
/** One turn of the event loop: work after it runs as its own block (timers and I/O get their turn first). */
const yieldTurn = () => new Promise<void>((r) => setImmediate(r));
/**
 * The longest main-thread blocks a chain read made, by stage (parse, fingerprint, observe), with the payload size:
 * the event-loop cost of reading a full chain, measured on the server (/api/flow/big-orders-stats).
 */
const _chainBlocks: Record<string, { worstMs: number; worstBytes: number; n: number; over50: number }> = {};
function noteChainBlock(stage: string, ms: number, bytes: number): void {
  const b = _chainBlocks[stage] ?? (_chainBlocks[stage] = { worstMs: 0, worstBytes: 0, n: 0, over50: 0 });
  b.n++;
  if (ms > 50) b.over50++;
  if (ms > b.worstMs) { b.worstMs = Math.round(ms * 10) / 10; b.worstBytes = bytes; }
}
export function chainBlockStats(): Record<string, { worstMs: number; worstBytes: number; n: number; over50: number }> {
  return JSON.parse(JSON.stringify(_chainBlocks));
}

function _endpointKey(path: string): string {
  // Bucket by first 3 path segments (e.g. "marketdata/v1/pricehistory")
  return path.split("?")[0].split("/").slice(0, 3).join("/");
}

/**
 * READ ONLY: how long an endpoint is still cooling after a refusal, in ms (0 when it is not). `path` may be a
 * full path or the endpoint key. For the futures probe (server/schwabFuturesProbe.ts), which must not call an
 * endpoint that is cooling and is given no way to write the cooldown.
 */
export function schwabCooldownRemainingMs(path: string): number {
  const until = _cooldown.get(_endpointKey(path));
  return until != null ? Math.max(0, until - Date.now()) : 0;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export interface SchwabFetchResult {
  /** Parsed payload, or null when unavailable. */
  data: any | null;
  /** Provenance of `data` (null when unavailable). */
  freshness: SchwabFreshness | null;
  /** Why the data is unavailable or stale; null when fresh. */
  reason: string | null;
  /** Response size in bytes when a request was made and succeeded. */
  bytes?: number;
}

/** Raw data only (legacy shape). Stale payloads are bounded by maxServeAgeMs; use schwabFetchMeta for asOf. */
export async function schwabFetch(
  path: string,
  params?: Record<string, string | number>,
  opts?: SchwabFetchOpts,
): Promise<any | null> {
  return (await schwabFetchMeta(path, params, opts)).data;
}

// Identical requests already on the wire share one Schwab call: a cold cache
// (startup, a tab opening) otherwise sends the same chain several times and
// spends the per-minute budget on duplicates.
const _inflight = new Map<string, Promise<SchwabFetchResult>>();
export function schwabInflightKey(path: string, params?: Record<string, string | number>): string {
  const p = params ? { ...params } : {};
  if (path.startsWith("marketdata/v1/pricehistory") && String(p.frequencyType ?? "").toLowerCase() === "minute") delete p.endDate;
  return `${path}|${Object.entries(p).sort().map(([k, v]) => `${k}=${v}`).join("&")}`;
}

export async function schwabFetchMeta(
  path: string,
  params?: Record<string, string | number>,
  opts?: SchwabFetchOpts,
): Promise<SchwabFetchResult> {
  // Receipt observers and forced refreshes keep their own call.
  if (opts?.onAcquisition || opts?.skipCache || isDemoEdition()) return schwabFetchMetaOnce(path, params, opts);
  const key = schwabInflightKey(path, params);
  // Join the call on the wire, else start one. A caller with an age limit (getQuotes maxAgeMs) keeps the shared
  // answer only when fresh enough; otherwise it joins the one follow-up call (server/inflightShare.ts).
  return shareInflight(_inflight, key, () => schwabFetchMetaOnce(path, params, opts), opts?.maxAgeMs);
}

async function schwabFetchMetaOnce(
  path: string,
  params?: Record<string, string | number>,
  opts?: SchwabFetchOpts,
): Promise<SchwabFetchResult> {
  if (isDemoEdition()) {
    const now = Date.now();
    const data = demoSchwabPayload(path, params, now);
    if (data == null) return { data: null, freshness: null, reason: "Demo edition: no Schwab streamer for sample data" };
    return { data, freshness: freshFreshness(now, schwabDataKind(path, params), false), reason: null };
  }
  let token = await getAccessToken();
  if (!token) return { data: null, freshness: null, reason: "Schwab not connected" };
  let retried401 = false;
  restoreDailyCacheOnce();

  // Build cache key — exclude endDate from key for pricehistory minute bars
  // because we use endDate=now() to force Schwab to return today's tape, but
  // we still want all in-flight callers within a TTL window to share the same
  // cache slot (otherwise every 20s bucket misses cache and burns rate budget).
  const cacheParams = params ? { ...params } : undefined;
  if (cacheParams && path.startsWith("marketdata/v1/pricehistory") && String(cacheParams.frequencyType ?? "").toLowerCase() === "minute") {
    delete cacheParams.endDate;
  }
  const paramStr = cacheParams ? Object.entries(cacheParams).sort().map(([k, v]) => `${k}=${v}`).join("&") : "";
  const cacheKey = `${path}|${paramStr}`;
  const kind = schwabDataKind(path, params);
  const ttl = freshTtlMs(kind);
  // Opt-in receipt metadata only; never changes data, TTL, retry or fallback behavior.
  const deliver = (r: SchwabFetchResult, provenance: "transport_response" | "cache_hit" | "stale_cache_fallback",
    receipt?: number, fingerprint?: string): SchwabFetchResult => {
    if (r.data == null || !opts?.onAcquisition) return r;
    let receivedAt: number | null = null;
    try {
      const bytes = serialize(r.data);
      if (fingerprint !== undefined && payloadFingerprint(bytes) === fingerprint) receivedAt = receipt ?? null;
      r = { ...r, data: deserialize(bytes) };
    } catch { /* no provable original payload means no receipt */ }
    const kindOut = provenance === "transport_response" && receivedAt === null ? "unverified_adapter_return" : provenance;
    const metadata = makeEvidenceAcquisition(kindOut, receivedAt, Date.now());
    if (metadata) { try { opts.onAcquisition(Object.freeze(metadata)); } catch { /* observers cannot change behavior */ } }
    return r;
  };

  // Fresh cache hit (younger than the TTL): real fetch time, not stale.
  if (!opts?.skipCache && ttl > 0) {
    const hit = _cache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now() && (opts?.maxAgeMs == null || Date.now() - hit.fetchedAt <= opts.maxAgeMs)) {
      return deliver({ data: hit.data, freshness: freshFreshness(hit.fetchedAt, kind, true), reason: null }, "cache_hit", hit.fetchedAt, hit.fingerprint);
    }
  }

  // A refresh failed: serve the cached payload only within its max age.
  const serveStale = (reason: string): SchwabFetchResult => {
    const entry = _cache.get(cacheKey);
    const d = staleServeDecision(entry?.fetchedAt, kind, reason);
    _recordDegraded(kind, d.serve, d.serve ? reason : d.reason);
    if (d.serve && entry) return deliver({ data: entry.data, freshness: d.freshness, reason }, "stale_cache_fallback", entry.fetchedAt, entry.fingerprint);
    return { data: null, freshness: null, reason: d.serve ? reason : d.reason };
  };

  // Endpoint cooldown check
  const epKey = _endpointKey(path);
  const coolUntil = _cooldown.get(epKey);
  if (coolUntil && coolUntil > Date.now()) {
    return serveStale(`Schwab ${epKey.split("/").pop()} cooling down ${Math.round((coolUntil - Date.now()) / 1000)} s after 403/429`);
  }

  // Self-throttle
  const interactive = opts?.priority === "interactive" || schwabRequestContext.getStore()?.interactive === true;
  const requestLimit = interactive ? MAX_REQ_PER_MIN
    : Date.now() - _bootAt < BOOT_RAMP_MS ? BOOT_BACKGROUND_REQ_PER_MIN : BACKGROUND_REQ_PER_MIN;
  const budgetBlocked = () => {
    try { opts?.onBudgetBlocked?.(); } catch { /* diagnostic observers do not control transport */ }
  };
  // Budget full: a still-servable cached copy is returned (labelled stale);
  // otherwise wait for a slot up to SLOT_WAIT_MS, then give up as unavailable.
  const slotDeadline = Date.now() + SLOT_WAIT_MS;
  const waitForSlot = async (): Promise<boolean> => {
    for (;;) {
      _trimReqLog();
      if (_reqLog.length < requestLimit) return true;
      const waitMs = Math.max(0, _reqLog[0] + 60_000 - Date.now()) + 50 + Math.floor(Math.random() * 250);
      if (Date.now() + waitMs > slotDeadline) return false;
      await sleep(waitMs);
    }
  };
  _trimReqLog();
  // Settled daily bars under budget pressure: served as the last-session copy, no request (schwabDataPolicy).
  // Served exactly as a cache hit of a last-session copy (its real time and age, not stale): no refresh failed, so
  // nothing is recorded as degraded.
  if (!opts?.skipCache && ttl > 0) {
    const settled = _cache.get(cacheKey);
    if (settled && serveSettledDailyUnderPressure(kind, settled.fetchedAt, _reqLog.length, requestLimit, Date.now() - _bootAt)) {
      _settledServedUnderPressure++;
      return deliver({ data: settled.data, freshness: freshFreshness(settled.fetchedAt, kind, true), reason: null }, "cache_hit", settled.fetchedAt, settled.fingerprint);
    }
  }
  if (_reqLog.length >= requestLimit) {
    const entry = _cache.get(cacheKey);
    if (entry && staleServeDecision(entry.fetchedAt, kind, "self-throttle").serve) {
      return serveStale("self-throttle (100 requests/min)");
    }
    if (!(await waitForSlot())) {
      console.warn("[schwab] self-throttle hit, skipping:", path, interactive ? `(interactive ${schwabRequestContext.getStore()?.route ?? ""})` : "(background)");
      budgetBlocked();
      return serveStale("self-throttle (100 requests/min)");
    }
  }

  const url = new URL(`${SCHWAB_BASE}/${path}`);
  if (params) {
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)));
  }

  // Retry loop for 429 + transient 5xx
  const maxAttempts = 3;
  let lastStatus = 0;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    // Recheck after waits and before EVERY retry; concurrent callers cannot
    // spend the reserved slots or exceed the cap through the retry path.
    if (!(await waitForSlot())) {
      budgetBlocked();
      return serveStale(requestLimit < MAX_REQ_PER_MIN ? "request budget reserved for interactive reads" : "self-throttle (100 requests/min)");
    }
    _reqLog.push(Date.now()); // synchronous after the check: no other caller can take this slot
    {
      const frame = (new Error().stack ?? "").split("\n").slice(2).map((l) => l.trim())
        .find((l) => !/schwab\.(ts|js)|schwabFetch|node:internal|processTicksAndRejections/.test(l)) ?? "?";
      const sym = params ? String((params as any).symbol ?? (params as any).symbols ?? "").slice(0, 24) : "";
      const ctx = schwabRequestContext.getStore();
      const who = ctx?.route ? `api ${ctx.route}` : frame.replace(/^at /, "").slice(0, 90);
      _reqWho.push({ t: Date.now(), k: `${interactive ? "I" : "B"} ${path.replace("marketdata/v1/", "")}${sym ? " " + sym : ""} <- ${who}` });
    }
    try {
      const res = await fetch(url.toString(), {
        signal: AbortSignal.timeout(SCHWAB_FETCH_TIMEOUT_MS),
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      });
      lastStatus = res.status;
      if (res.ok) {
        // Reset 403 streak on success; a token Schwab accepts is not unauthorized.
        _403Streak.delete(epKey);
        _lastUnauthorizedAt = null;
        const text = await res.text();
        const bytes = text.length;
        _lastResponseBytes = bytes;
        const tParse = performance.now();
        const data = JSON.parse(text);
        const parseMs = performance.now() - tParse;
        if (kind === "chains") noteChainBlock("parse", parseMs, bytes);
        const fetchedAt = Date.now();
        // The fingerprint (a second full pass over the payload) runs in its own turn of the event loop, so a large
        // chain's parse and its fingerprint are two blocks, not one (Dec 20, 2026: 18,000 contracts took 62 to 109 ms
        // to parse and 67 to 73 ms to fingerprint). It is computed before the cache entry exists, so no reader ever
        // sees an entry without its fingerprint ("unverified") and nothing can change the payload between the read
        // and its fingerprint: the payload is fingerprinted as Schwab sent it, then made visible.
        await yieldTurn();
        const tFp = performance.now();
        const fingerprint = fingerprintPayload(data);
        if (kind === "chains") noteChainBlock("fingerprint", performance.now() - tFp, bytes);
        const entry: CacheEntry | null = ttl > 0 ? { data, fetchedAt, expiresAt: fetchedAt + ttl, fingerprint, kind } : null;
        if (entry) _cache.set(cacheKey, entry);
        if (fetchedAt - _lastCacheSweep > CACHE_SWEEP_MS) sweepSchwabCache(fetchedAt);
        // Daily bars are also kept on disk so a restart does not start cold (server/schwabCacheStore.ts).
        if (ttl > 0 && kind === "daily_bars") saveDailyPayload(cacheKey, data, fetchedAt, fetchedAt + ttl);
        return deliver({ data, freshness: freshFreshness(fetchedAt, kind, false), reason: null, bytes }, "transport_response", fetchedAt, fingerprint);
      }
      // 401 → the access token is not accepted. Once per call, and at most
      // once a minute across all callers (FORCED_401_REFRESH_MIN_GAP_MS):
      // force a refresh (coalesced; getAccessToken refreshes when the token
      // has under the lookahead left, so Infinity forces it) and retry with
      // the new token. Otherwise the 401 is recorded so the connection status
      // reflects it instead of a green chip over "unauthorized" on every tab.
      if (res.status === 401) {
        console.warn("[schwab] 401 unauthorized:", path);
        const nowMs = Date.now();
        if (!retried401 && nowMs - _forced401RefreshAt >= FORCED_401_REFRESH_MIN_GAP_MS && attempt < maxAttempts) {
          retried401 = true;
          _forced401RefreshAt = nowMs;
          const fresh = await getAccessToken(Number.POSITIVE_INFINITY);
          if (fresh && fresh !== token) { token = fresh; continue; }
        }
        _lastUnauthorizedAt = Date.now();
        return { data: null, freshness: null, reason: retried401 ? "Schwab 401 unauthorized (token refresh did not clear it)" : "Schwab 401 unauthorized (a refresh was already forced within the last minute)" };
      }
      // 403 → may be permission OR transient (Schwab returns 403 for rate-adjacent
      // refusals). Cool down endpoint 60s, no retry. Track 403 streak — if 3 in a row
      // on same endpoint, escalate to 5min.
      if (res.status === 403) {
        const streak = (_403Streak.get(epKey) ?? 0) + 1;
        _403Streak.set(epKey, streak);
        const coolMs = streak >= 3 ? 5 * 60_000 : 60_000;
        console.warn(`[schwab] 403 forbidden: ${path} (cooldown ${Math.round(coolMs / 1000)}s, streak ${streak})`);
        _cooldown.set(epKey, Date.now() + coolMs);
        return serveStale(`Schwab 403 (streak ${streak})`);
      }
      // 429 → backoff with Retry-After if present
      if (res.status === 429) {
        const retryAfterHdr = res.headers.get("Retry-After");
        const retryAfterSec = retryAfterHdr ? parseInt(retryAfterHdr, 10) : 0;
        const backoffMs = retryAfterSec > 0
          ? Math.min(retryAfterSec * 1000, 30_000)
          : Math.min(1000 * Math.pow(2, attempt - 1), 8000);
        if (attempt < maxAttempts) {
          await sleep(backoffMs);
          continue;
        }
        // Final 429 → cool down endpoint
        console.warn("[schwab] 429 rate-limited:", path, "(cooldown 60s)");
        _cooldown.set(epKey, Date.now() + 60_000);
        return serveStale("Schwab 429 rate limit");
      }
      // 5xx → retry
      if (res.status >= 500 && attempt < maxAttempts) {
        await sleep(500 * attempt);
        continue;
      }
      // Name the request (no secrets in these params) so a failing caller is findable.
      const q = params ? ["symbol", "strikeCount", "fromDate", "toDate", "contractType"].map((k) => (params as any)[k] != null ? `${k}=${(params as any)[k]}` : "").filter(Boolean).join(" ") : "";
      console.warn("[schwab] fetch failed:", res.status, path, q);
      return serveStale(`Schwab HTTP ${res.status}`);
    } catch (e: any) {
      const why = fetchErrorText(e, SCHWAB_FETCH_TIMEOUT_MS);
      console.warn("[schwab] fetch exception:", why, path);
      if (attempt < maxAttempts) {
        await sleep(500 * attempt);
        continue;
      }
      return serveStale(`Schwab request failed (${why})`);
    }
  }
  console.warn("[schwab] all retries exhausted:", path, "last:", lastStatus);
  return serveStale(`Schwab retries exhausted (last HTTP ${lastStatus})`);
}

/** Schwab requests sent in the last minute (the Big orders scanner yields to the screens with it). */
export function requestsLastMinute(): number { _trimReqLog(); return _reqLog.length; }
/** Time since this process started (the boot window of the background cap). */
export function msSinceBoot(): number { return Date.now() - _bootAt; }

/** Diagnostic snapshot for /api/schwab/diag. */
export function getSchwabDiagnostics() {
  _trimReqLog();
  const now = Date.now();
  for (const [k, v] of Array.from(_degraded.entries())) {
    if (now - v.lastTs > 300_000) _degraded.delete(k);
  }
  return {
    cacheEntries: _cache.size,
    dailyRestoredAtStart: _dailyRestoredCount,
    settledDailyServedUnderPressure: _settledServedUnderPressure,
    cacheEvictedTotal: _cacheEvicted,
    requestsLastMinute: _reqLog.length,
    requestsByCaller: Object.entries(_reqWho.reduce((m, r) => { m[r.k] = (m[r.k] ?? 0) + 1; return m; }, {} as Record<string, number>))
      .sort((a, b) => b[1] - a[1]).slice(0, 60).map(([k, n]) => ({ n, k })),
    maxPerMinute: MAX_REQ_PER_MIN,
    cooldowns: Array.from(_cooldown.entries())
      .filter(([_, exp]) => exp > now)
      .map(([ep, exp]) => ({ endpoint: ep, secondsRemaining: Math.round((exp - now) / 1000) })),
    forbiddenStreaks: Array.from(_403Streak.entries())
      .filter(([_, n]) => n > 0)
      .map(([ep, n]) => ({ endpoint: ep, count: n })),
    /** Per data kind in the last 5 min: cached payloads served stale (within max age) and requests left unavailable. */
    degraded: Array.from(_degraded.entries()).map(([kind, v]) => ({
      kind, staleServed: v.staleServed, unavailable: v.unavailable,
      secondsAgo: Math.round((now - v.lastTs) / 1000), lastReason: v.lastReason,
    })),
    /** Max serve age per kind right now (ms): past it, data is unavailable. */
    maxServeAgeMs: {
      quotes: maxServeAgeMs("quotes", now),
      chains: maxServeAgeMs("chains", now),
      minute_bars: maxServeAgeMs("minute_bars", now),
      daily_bars: maxServeAgeMs("daily_bars", now),
    },
    /** Option-chain request cost: strikeCount sent, bytes received, contracts parsed, coverage. */
    chainCost: Array.from(_chainCost.entries()).map(([symbol, v]) => ({
      symbol, strikeCount: v.strikeCount, bytes: v.bytes, contracts: v.contracts,
      secondsAgo: Math.round((now - v.at) / 1000), coverage: v.coverage,
    })),
    strikeCountSemantics: _strikeCountSemantics,
    lastResponseBytes: _lastResponseBytes,
  };
}

// ─── Background token refresh ─────────────────────────────────────────────────

let _refreshInterval: ReturnType<typeof setInterval> | null = null;

export function startTokenRefreshCycle(): void {
  if (_refreshInterval || isDemoEdition()) return;
  // 10-min cadence with a 25-min lookahead: tokens live 30 min, so the old
  // 20-min timer + 1-min lookahead could let a token lapse between ticks and
  // leave a dead window for every poller in between.
  _refreshInterval = setInterval(async () => {
    const status = getSchwabStatus();
    if (!status.connected) return;
    await getAccessToken(25 * 60 * 1000); // refresh when <25 min left
  }, 10 * 60 * 1000); // every 10 minutes
  console.log("[schwab] background token refresh cycle started (10min interval)");
}

// ─── Market data helpers ──────────────────────────────────────────────────────

export type NormalizedQuote = {
  symbol: string;
  last: number | null;
  change: number | null;
  changePercent: number | null;
  bid: number | null;
  ask: number | null;
  volume: number | null;
  source: "schwab";
  /** Schwab quote closePrice: the previous regular session's close ($/share or index pts). */
  prevClose?: number | null;
  /** Schwab quoteTime (else tradeTime), epoch ms, when provided. */
  quoteTimeMs?: number | null;
  /** now - quoteTimeMs (ms); null when the quote had no timestamp. */
  ageMs?: number | null;
  /** Older than 2 min during the regular session (quoteFreshness.ts), or re-served from cache after a failed refresh; null = age unknown. */
  stale?: boolean | null;
  /** Schwab quote openPrice / highPrice / lowPrice: the day's open, high and low as the quote itself reports them (REST only). */
  dayOpen?: number | null;
  dayHigh?: number | null;
  dayLow?: number | null;
  /** Schwab regular.regularMarketLastPrice (last regular-session trade). */
  regularMarketLast?: number | null;
  /** Schwab regular.regularMarketTradeTime, epoch ms (REST only). */
  regularMarketTradeTimeMs?: number | null;
  /** Time of the last trade of any session, epoch ms (stream TRADE_TIME; not regular-session specific). */
  lastTradeTimeMs?: number | null;
  /** When this quote payload was received from Schwab, epoch ms. */
  fetchedAtMs?: number | null;
  /** true when the payload came from the in-memory cache. */
  servedFromCache?: boolean;
  /** "stream": Schwab Streamer LEVELONE (live session); "rest": Schwab /quotes snapshot. */
  feed?: "stream" | "rest";
  /** A root future (/ES) only, REST only: the dated contract Schwab resolved it to (/ESZ26), null when the answer names none. Absent for everything else. */
  futuresContractKey?: string | null;
};

/** Normalize legacy `.X` suffix on cash-index symbols. Schwab requires `$VIX`, `$SPX`,
 *  `$VIX9D`, `$VIX3M`, `$VVIX`, `$SKEW`, etc. WITHOUT the `.X` suffix. Some legacy
 *  callers (incl. locked files) still pass `$VIX.X` — silently fix here.
 */
function _normalizeIndexSymbol(sym: string): string {
  if (sym.startsWith("$") && sym.endsWith(".X")) {
    return sym.slice(0, -2);
  }
  return sym;
}

/**
 * Streamer connection info from GET /trader/v1/userPreference (streamerInfo[0]).
 * Never cached (data kind "other"); null when Schwab is not connected or the
 * payload has no usable streamerInfo. The socket URL and ids are never logged.
 */
export async function getStreamerInfo(): Promise<StreamerInfo | null> {
  const meta = await schwabFetchMeta("trader/v1/userPreference");
  if (!meta.data && /\b401\b/.test(meta.reason ?? "")) {
    // Market data can work while the Trader API refuses the token: the app on
    // developer.schwab.com lacks "Accounts and Trading Production".
    throw new Error("Schwab 401 on trader/v1/userPreference: the Schwab app is not enabled for the Trader API (Accounts and Trading Production), so streaming is off; REST market data still works");
  }
  return meta.data ? parseStreamerInfo(meta.data) : null;
}

/** Shared single-flight probe; raw credentials and account identifiers never leave the server. */
export const schwabSelfTest = createSchwabInputValidator({
  demo: isDemoEdition,
  token: getAccessToken,
  fetch: (input, init) => globalThis.fetch(input, init),
});

/**
 * Start the one Schwab Streamer connection (server/schwabStream.ts) with this
 * module's token and userPreference fetch. BATCAVE_STREAM=0 disables it; REST
 * snapshots (still Schwab) then serve every consumer. Uses Node 22's global
 * WebSocket, else the `ws` package.
 */
export async function bootSchwabStream(): Promise<void> {
  if (isDemoEdition()) {
    console.log("[schwab-stream] demo edition: simulated sample data, no streamer");
    return;
  }
  if (process.env.BATCAVE_STREAM === "0") {
    console.log("[schwab-stream] disabled (BATCAVE_STREAM=0): REST snapshots only");
    return;
  }
  let WS: any = (globalThis as any).WebSocket;
  if (!WS) {
    try { WS = (await import("ws")).default; } catch { WS = null; }
  }
  if (!WS) {
    console.warn("[schwab-stream] no WebSocket implementation: REST snapshots only");
    return;
  }
  startSchwabStream({
    getAccessToken: () => getAccessToken(),
    forceTokenRefresh: () => getAccessToken(25 * 60_000),
    getStreamerInfo,
    createSocket: (url: string) => new WS(url) as WebSocketLike,
    onLastPrice: (symbol, price, tMs) => { observeQuote(symbol, price, tMs); },
    onFinalBars: (bars) => {
      import("./mlDataLog").then((m) => m.persistStreamSpxBars(bars)).catch((e) => {
        console.warn("[schwab-stream] bar persist failed:", e?.message ?? e);
      });
    },
  }, streamConfigFromEnv(process.env));
}

/** A Schwab Streamer LEVELONE quote in the REST quote shape (feed "stream"), or null when the stream cannot serve it now. */
function _streamedQuote(wireSym: string, origSym: string, nowMs: number): NormalizedQuote | null {
  const r = streamEquityQuote(wireSym, nowMs);
  if (!r.quote) return null;
  const q = r.quote;
  const last = q.last ?? q.mark ?? null;
  if (last == null) return null;
  const quoteTimeMs = q.quoteTimeMs ?? q.tradeTimeMs ?? null;
  const fresh = quoteFreshness(quoteTimeMs, nowMs);
  return {
    symbol: origSym,
    last,
    change: q.netChange,
    changePercent: q.netChangePercent,
    bid: q.bid,
    ask: q.ask,
    volume: q.totalVolume,
    source: "schwab",
    prevClose: q.closePrice != null && q.closePrice > 0 ? q.closePrice : null,
    regularMarketLast: q.regularMarketLast != null && q.regularMarketLast > 0 ? q.regularMarketLast : null,
    lastTradeTimeMs: q.tradeTimeMs ?? null,
    quoteTimeMs,
    ageMs: fresh.ageMs,
    stale: fresh.stale,
    fetchedAtMs: q.receivedAtMs,
    servedFromCache: false,
    feed: "stream",
  };
}

/**
 * Why the most recent getQuotes call that asked for a root future (/ES) produced no price for it. Kept for
 * future roots only (a small fixed set), and rewritten by every call that asks for one: cleared first, then set
 * from that call's own outcome, so a reason never outlives the read it came from. Codes, not wording: the
 * caller names the source (Schwab, or the sample feed).
 */
export type QuoteRefusalCode = "invalid_symbol" | "no_entry" | "no_price" | "not_connected" | "no_answer";
const _quoteRefusals = new Map<string, QuoteRefusalCode>();
export function quoteRefusalReason(symbol: string): QuoteRefusalCode | null {
  return _quoteRefusals.get(symbol) ?? null;
}
let _futureKeysLogged = false;

/** Get quotes for multiple symbols via Schwab. Returns empty array if not authenticated. */
/** `restOnly`: skip the stream and read from REST (the off-exchange sampler needs the quote block's last trade
 *  with its venue code, which the stream path does not carry). */
export async function getQuotes(symbols: string[], opts?: { restOnly?: boolean; /** A REST copy no older than this (ms). */ maxAgeMs?: number }): Promise<NormalizedQuote[]> {
  if (!symbols.length) return [];
  const futureRoots = symbols.filter(isFutureRoot);
  for (const f of futureRoots) _quoteRefusals.delete(f);
  const refuseAll = (code: QuoteRefusalCode) => { for (const f of futureRoots) _quoteRefusals.set(f, code); };
  // Normalize legacy .X suffix on cash indexes; preserve original-→-wire mapping
  // so callers that filter by their original symbol still find the quote.
  const wireSymbols = symbols.map(_normalizeIndexSymbol);
  const wireToOriginal = new Map<string, string>();
  symbols.forEach((orig, i) => wireToOriginal.set(wireSymbols[i], orig));
  // Schwab Streamer first: a LEVELONE quote from the live session (fresh by
  // streamStore's validity rule) is used as is; only the rest go to REST.
  const nowMs = Date.now();
  const streamed = new Map<string, NormalizedQuote>();
  if (!opts?.restOnly) for (const w of wireSymbols) {
    const sq = _streamedQuote(w, wireToOriginal.get(w) ?? w, nowMs);
    if (sq) streamed.set(w, sq);
  }
  const restSymbols = wireSymbols.filter((w) => !streamed.has(w));
  const ordered = (rest: NormalizedQuote[]): NormalizedQuote[] => {
    const byWire = new Map<string, NormalizedQuote>();
    rest.forEach((q) => byWire.set(_normalizeIndexSymbol(q.symbol), q));
    const out: NormalizedQuote[] = [];
    for (const w of wireSymbols) {
      const q = streamed.get(w) ?? byWire.get(w);
      if (q) out.push(q);
    }
    return out;
  };
  if (!restSymbols.length) return ordered([]);
  const token = await getAccessToken();
  if (!token) {
    console.warn("[schwab] not authenticated, returning empty quotes");
    refuseAll("not_connected");
    return ordered([]);
  }
  try {
    const meta = await schwabFetchMeta("marketdata/v1/quotes", { symbols: restSymbols.join(",") }, opts?.maxAgeMs != null ? { maxAgeMs: opts.maxAgeMs } : undefined);
    const data = meta.data;
    if (data && typeof data === "object") {
      const results: NormalizedQuote[] = [];
      const invalid = invalidSymbolsOf(data);
      for (const wireSym of restSymbols) {
        const origSym = wireToOriginal.get(wireSym) ?? wireSym;
        // A root future (/ES) may come back keyed by the contract Schwab resolved it to (server/schwabFutures.ts).
        const fut = !data[wireSym] && isFutureRoot(wireSym) ? futuresQuoteEntry(data, wireSym) : null;
        const q = data[wireSym] ?? fut?.entry;
        if (!q) {
          if (isFutureRoot(wireSym)) {
            _quoteRefusals.set(origSym, invalid.includes(wireSym) ? "invalid_symbol" : "no_entry");
            // Once per process: which keys came back when a future root was missing (symbols only, no values).
            if (!_futureKeysLogged) {
              _futureKeysLogged = true;
              console.warn(`[schwab] no quote entry for ${wireSym}; answer keys: ${Object.keys(data).slice(0, 20).join(",")}; invalidSymbols: ${invalid.join(",") || "none"}`);
            }
          }
          continue;
        }
        // Schwab returns either "quote" (regular) or "reference" depending on type
        const qd = q.quote ?? q.fundamental ?? {};
        const last = qd.lastPrice ?? qd.mark ?? null;
        if (isFutureRoot(wireSym) && !(typeof last === "number" && Number.isFinite(last) && last > 0)) _quoteRefusals.set(origSym, "no_price");
        const quoteTimeMs: number | null = typeof qd.quoteTime === "number" ? qd.quoteTime
          : typeof qd.tradeTime === "number" ? qd.tradeTime : null;
        const fresh = quoteFreshness(quoteTimeMs);
        // Quote-shield observer (flag-only — see MASTER_SYNTHESIS Tier 2 #6)
        try {
          // Only new payloads: a cached payload re-served carries no new information.
          if (last != null && isFinite(last) && !meta.freshness?.servedFromCache) observeQuote(origSym, last, quoteTimeMs ?? Date.now());
        } catch { /* shield must never break ingest */ }
        // Off-exchange sample (server/offExchangeStore.ts): the last trade this quote names, with its venue code.
        // Only new payloads, and only when the answer is the stock's own quote block.
        // Loaded on first use: the store opens the database, which this module must not do at import.
        if (q.quote && !meta.freshness?.servedFromCache) { const sym = origSym, block = q.quote; import("./offExchangeStore").then((m) => m.recordSampledPrint(sym, block)).catch(() => {}); }
        results.push({
          symbol: origSym,
          last,
          change: qd.netChange ?? null,
          // Schwab field is netPercentChange; netPercentChangeInDouble was the
          // old TDA name and is always undefined here (left canary dead).
          changePercent: qd.netPercentChange ?? qd.netPercentChangeInDouble ?? null,
          bid: qd.bidPrice ?? null,
          ask: qd.askPrice ?? null,
          volume: qd.totalVolume ?? null,
          source: "schwab",
          prevClose: typeof qd.closePrice === "number" && qd.closePrice > 0 ? qd.closePrice : null,
          dayOpen: typeof qd.openPrice === "number" && qd.openPrice > 0 ? qd.openPrice : null,
          dayHigh: typeof qd.highPrice === "number" && qd.highPrice > 0 ? qd.highPrice : null,
          dayLow: typeof qd.lowPrice === "number" && qd.lowPrice > 0 ? qd.lowPrice : null,
          // In Schwab's quotes response the regular-session last trade sits in
          // q.regular, not q.quote (server/schwabQuoteFields.ts).
          ...regularFields(q),
          lastTradeTimeMs: typeof qd.tradeTime === "number" && qd.tradeTime > 0 ? qd.tradeTime : null,
          quoteTimeMs,
          ageMs: fresh.ageMs,
          // A payload re-served after a failed refresh is stale even if its own
          // quoteTime is recent; within the session fresh.stale also applies.
          stale: meta.freshness?.stale ? true : fresh.stale,
          fetchedAtMs: meta.freshness?.asOfMs ?? null,
          servedFromCache: meta.freshness?.servedFromCache ?? false,
          feed: "rest",
          // A root future also carries the dated contract the answer names (quoteTimeMs above is its quote time).
          ...(isFutureRoot(wireSym) ? { futuresContractKey: futuresContractKey(wireSym, fut?.key ?? wireSym, q) } : {}),
        });
      }
      return ordered(results);
    }
    refuseAll("no_answer");
  } catch (e: any) {
    console.warn("[schwab] getQuotes error:", e?.message);
    refuseAll("no_answer");
  }
  return ordered([]);
}

export type PriceHistoryResponse = {
  symbol: string;
  candles: { datetime: number; open: number; high: number; low: number; close: number; volume: number }[];
  source: "schwab";
  /** "ok" = candles present; "empty" = Schwab answered with no candles; "unavailable" = no answer (not connected, error, or cache past max age). */
  dataState?: "ok" | "empty" | "unavailable";
  /** When Schwab produced the payload, epoch ms (null when unavailable). */
  asOfMs?: number | null;
  ageMs?: number | null;
  servedFromCache?: boolean;
  /** true = a refresh failed and an older payload (within maxAgeMs) is served. */
  stale?: boolean;
  /** Market closed: settled last-session daily bars (the latest that exist; not stale). */
  lastSession?: boolean;
  maxAgeMs?: number | null;
  reason?: string | null;
};

/** Get price history via Schwab. Returns empty candles if not authenticated or on error.
 *  @param needExtendedHours - pass true for pre/post market data (default false)
 */
export { schwabHistoryWindow };

export async function getPriceHistory(
  symbol: string,
  periodType: "day" | "month" | "year" = "year",
  period: number = 1,
  frequencyType: "minute" | "daily" | "weekly" | "monthly" = "daily",
  frequency: number = 1,
  needExtendedHours: boolean = false,
  /** Daily and longer bars only: an explicit end time. Default (none) ends at the previous business day's close. */
  opts?: { endDateMs?: number | null; skipCache?: boolean },
): Promise<PriceHistoryResponse> {
  // Normalize legacy .X suffix on cash indexes (silent fix for locked callers)
  const wireSymbol = _normalizeIndexSymbol(symbol);
  ({ periodType, period } = schwabHistoryWindow(periodType, period, frequencyType));
  const unavailable = (reason: string): PriceHistoryResponse => ({
    symbol, candles: [], source: "schwab", dataState: "unavailable",
    asOfMs: null, ageMs: null, servedFromCache: false, stale: false, maxAgeMs: null, reason,
  });
  const token = await getAccessToken();
  if (!token) {
    console.warn("[schwab] not authenticated, returning empty candles");
    return unavailable("Schwab not connected");
  }
  try {
    // CRITICAL: Schwab returns the PREVIOUS business day when endDate is omitted.
    // Pass endDate=now (epoch ms) so intraday tape includes the current session.
    const params: Record<string, string | number> = {
      symbol: wireSymbol,
      periodType,
      period,
      frequencyType,
      frequency,
      needExtendedHoursData: needExtendedHours ? "true" : "false",
    };
    // Only add endDate for minute bars where intraday freshness matters.
    // Daily/weekly/monthly already include latest completed bar without it.
    // Round to 20s buckets so the cache key stays stable within the TTL window
    // and we don't bypass _cache on every call.
    if (frequencyType === "minute") {
      params.endDate = Math.floor(Date.now() / 20_000) * 20_000;
    } else if (opts?.endDateMs != null && Number.isFinite(opts.endDateMs)) {
      // The bar stores ask for the session that closed this evening (dailyBarsSettled.settledEndDateMs).
      params.endDate = opts.endDateMs;
    }
    const r = await schwabFetchMeta("marketdata/v1/pricehistory", params, opts?.skipCache ? { skipCache: true } : undefined);
    if (r.data == null || !r.freshness) return unavailable(r.reason ?? "Schwab price history unavailable");
    let f = r.freshness;
    let candles: any[] = Array.isArray(r.data?.candles) ? r.data.candles : [];
    let reason = f.reason;
    // Market closed (weekend, holiday, before the open): a one-day window ending
    // now has no bars. Show the last session instead, labelled, so intraday
    // charts are not blank all weekend.
    if (!candles.length && frequencyType === "minute" && periodType === "day" && period <= 1 && !isRegularSessionOpen()) {
      const r2 = await schwabFetchMeta("marketdata/v1/pricehistory", { ...params, period: 5 });
      const all: any[] = r2.data && Array.isArray(r2.data.candles) ? r2.data.candles : [];
      const lastDay = lastSessionDate(all);
      if (lastDay && r2.freshness) {
        candles = all.filter((c) => typeof c?.datetime === "number" && etDate(c.datetime) === lastDay);
        // Minute bars of a finished session shown after the close: the last-session copy, not stale.
        f = { ...r2.freshness, lastSession: true };
        reason = `market closed: last session ${lastDay}`;
      }
    }
    return {
      symbol, candles, source: "schwab",
      dataState: candles.length ? "ok" : "empty",
      asOfMs: f.asOfMs, ageMs: f.ageMs, servedFromCache: f.servedFromCache, stale: f.stale, lastSession: f.lastSession === true, maxAgeMs: f.maxAgeMs,
      reason,
    };
  } catch (e: any) {
    console.warn("[schwab] getPriceHistory error:", e?.message);
    return unavailable(`Schwab price history error: ${e?.message ?? "unknown"}`);
  }
}

/** Schwab chain underlying block (index points or $/share). */
export interface ChainUnderlying {
  /** Wire symbol of the underlying ($SPX, SPY, ...): sets the dividend-yield basis of every gamma consumer. */
  symbol?: string | null;
  last: number | null;
  bid: number | null;
  ask: number | null;
  /** Schwab underlying.close: previous session close as reported by the chain. */
  close?: number | null;
  /** Schwab underlying.openPrice: today's regular-session open as reported by the chain (the 0DTE map's gap). */
  openPrice?: number | null;
  /** Schwab underlying.quoteTime, epoch ms. */
  quoteTimeMs?: number | null;
  /** Schwab chain isDelayed flag (true would mean the entitlement serves delayed data). */
  delayed?: boolean | null;
}

export type OptionChainOk = {
  underlying: ChainUnderlying;
  callExpDateMap: Record<string, Record<string, any[]>>;
  putExpDateMap: Record<string, Record<string, any[]>>;
  source: "schwab";
  /** When the chain's market data was current, epoch ms: Schwab's underlying
   *  quoteTime when present (asOfBasis "underlying_quote_time"), else our
   *  receive time (round 3, N1-2; schwabDataPolicy.chainAsOf). */
  asOfMs: number;
  /** now - asOfMs. */
  ageMs: number;
  asOfBasis?: ChainAsOfBasis;
  /** When we received the response from Schwab (cache age is measured from this). */
  receivedAtMs?: number;
  servedFromCache: boolean;
  /** true = a refresh failed and an older chain (within maxAgeMs) is served. */
  stale: boolean;
  /** true = market closed and this is the settled last-session chain (the latest that exists; not stale). */
  lastSession?: boolean;
  maxAgeMs: number;
  staleReason: string | null;
  /** strikeCount sent to Schwab, and the coverage the response actually delivered. */
  strikeCount: number;
  strikePlan: string;
  strikeCoverage: StrikeCoverage | null;
  /** live = Schwab OI; held = last trading day's saved OI (weekend/holiday); none = no OI anywhere. */
  oiState?: ChainOiState;
};

/** Error: "schwab_required" = not connected (auth); "schwab_unavailable" = Schwab could not answer (or cache past max age). */
/** Error: "schwab_required" = not connected (auth); "schwab_unavailable" = Schwab could not answer (or cache past max age);
 *  "schwab_delayed" = Schwab answered with a chain flagged isDelayed: not current, so kept out of greeks, gamma and sizing. */
export type OptionChainResponse = OptionChainOk | {
  error: "schwab_required" | "schwab_unavailable" | "schwab_delayed";
  source: null;
  reason?: string;
  dataState?: "unavailable" | "delayed";
};

// Last known spot and ATM IV per wire symbol: sizes the next strikeCount.
const _chainHints = new Map<string, { spot: number; atmIv: number | null; at: number }>();
// The strike step each symbol's chain was last seen to have near the price: kept apart from the hint above so it outlives it.
const _chainSpacing = new Map<string, number>();
let _strikeCountSemantics: StrikeCountSemantics = "unknown";

async function _spotHint(wireSymbol: string): Promise<{ spot: number | null; atmIv: number | null }> {
  const h = _chainHints.get(wireSymbol);
  if (h && Date.now() - h.at < 6 * 3600_000) return { spot: h.spot, atmIv: h.atmIv };
  try {
    const qs = await getQuotes([wireSymbol]);
    const last = qs[0]?.last;
    return { spot: last != null && last > 0 ? last : null, atmIv: null };
  } catch {
    return { spot: null, atmIv: null };
  }
}

/** `oiPosted`: the open-interest hold judged this chain to carry today's posted figures (oiHold.ts `posted`).
 *  `meta.scanOnly`: the read was made by the Big orders scanner or the priced paths alone (getOptionChain opts.scanOnly): the observer keeps
 *  its flags but not the five-minute record or the per-read record, unless the ticker is on screen or on the flow scan. */
export type ChainReadMeta = { scanOnly: boolean };
type ChainObserver = (symbol: string, chain: unknown, asOfMs: number, oiPosted: boolean, meta: ChainReadMeta) => void;
let _chainObserver: ChainObserver | null = null;
const _flowSizeLogged = new Set<string>();
/** Register the one function that is shown every fresh option chain. */
export function setChainObserver(fn: ChainObserver | null): void { _chainObserver = fn; }

/** Get an option chain from Schwab. Schwab is the only source: when it cannot
 *  answer (or its cached chain is past maxServeAgeMs) the result is an error
 *  ("schwab_required" when not connected, "schwab_unavailable" otherwise).
 *  Every chain carries asOfMs / servedFromCache / stale and the strike
 *  coverage it delivered.
 *  @param dte      last expiry in calendar days from today (window starts today)
 *  @param opts.fromDte first expiry in calendar days (default 0): lets a caller
 *                  that needs one tenor (e.g. 60-90 DTE skew) skip the front.
 *  @param opts.coverage what the strikes must cover (schwabDataPolicy.ChainCoverage,
 *                  default "gamma"); "wing25" for skew, "atm" for ATM IV only.
 */
export async function getOptionChain(
  symbol: string,
  dte?: number,
  opts?: { fromDte?: number; coverage?: ChainCoverage; scanOnly?: boolean; bandDteMax?: number; /** The fewest strikes to ask for (chainStrikePlan). */ minStrikes?: number; /** Keep this read out of the volume record altogether, whoever has the ticker open. */ unrecorded?: boolean },
): Promise<OptionChainResponse> {
  // Normalize legacy .X suffix on cash indexes (silent fix for locked callers)
  const wireSymbol = _normalizeIndexSymbol(symbol);
  const token = await getAccessToken();
  if (!token) return { error: "schwab_required", source: null, reason: "Schwab not connected" };

  try {
    const hint = await _spotHint(wireSymbol);
    const plan = chainStrikePlan({
      // bandDteMax: a segment of a longer read asks for the strike band of the whole read (getOptionChainLadder sameBand).
      symbol: wireSymbol, spot: hint.spot, dteMax: opts?.bandDteMax ?? dte ?? 60, atmIv: hint.atmIv, semantics: _strikeCountSemantics,
      coverage: opts?.coverage, observedSpacing: _chainSpacing.get(wireSymbol) ?? null, minStrikes: opts?.minStrikes,
    });
    const params: Record<string, string | number> = {
      symbol: wireSymbol,
      contractType: "ALL",
      strikeCount: plan.strikeCount,
      includeUnderlyingQuote: "true",
    };
    if (dte !== undefined) {
      // Expiration window in ET calendar dates. It was built from UTC dates,
      // so after 20:00 ET (00:00 UTC) the request started on the next day.
      const fromEt = etDate();
      const fromDte = Math.max(0, Math.min(opts?.fromDte ?? 0, Math.max(dte, 1)));
      params.fromDate = addDays(fromEt, fromDte);
      params.toDate = addDays(fromEt, Math.max(dte, 1));
    }
    const r = await schwabFetchMeta("marketdata/v1/chains", params);
    const data = r.data;
    if (!data || !(data.callExpDateMap || data.putExpDateMap) || !r.freshness) {
      return { error: "schwab_unavailable", source: null, dataState: "unavailable", reason: r.reason ?? "Schwab returned no chain" };
    }
    if (chainIsDelayed(data)) {
      _recordDegraded("chains", false, "Schwab chain flagged isDelayed");
      return {
        error: "schwab_delayed", source: null, dataState: "delayed",
        reason: "Schwab returned a DELAYED chain (isDelayed=true): not current, excluded from greeks, gamma and sizing",
      };
    }
    // The open-interest hold and the observer run in a turn of their own, after the parse (see noteChainBlock).
    if (!r.freshness.servedFromCache) await yieldTurn();
    const tObs = performance.now();
    const oiState = applyOiHold(wireSymbol, data.callExpDateMap ?? {}, data.putExpDateMap ?? {});
    // A chain just received from Schwab (not a cached copy) goes to the observer, which keeps volume per
    // contract in five-minute steps (contractVolume.ts). It runs after the open-interest hold, so it sees
    // the last posted open interest where Schwab has not posted today's yet. It cannot affect the read.
    if (_chainObserver && !opts?.unrecorded && !r.freshness.servedFromCache && !r.freshness.stale) {
      try { _chainObserver(wireSymbol, data, r.freshness.asOfMs ?? Date.now(), oiState.posted === true, { scanOnly: opts?.scanOnly === true }); } catch { /* observers do not control the read */ }
    }
    if (!r.freshness.servedFromCache) noteChainBlock("observe", performance.now() - tObs, r.bytes ?? 0);
    const u = data.underlying ?? {};
    const num = (x: any) => (typeof x === "number" && Number.isFinite(x) ? x : null);
    const last = num(u.last);
    const spot = last != null && last > 0 ? last : num(data.underlyingPrice);
    const coverage = spot != null && spot > 0 ? strikeCoverage(data, spot, plan.halfWidthPct, plan.spacing) : null;
    // A "flow" read is a recording pass over far strikes and far expirations: it must not set the price and
    // volatility hints, strike step or cost record that the panels' own plans are built from.
    const recordingPass = opts?.coverage === "flow";
    if (recordingPass && r.bytes != null && !r.freshness.servedFromCache) {
      const k = `${wireSymbol}|${opts?.fromDte ?? 0}-${dte ?? ""}`;
      if (!_flowSizeLogged.has(k)) { _flowSizeLogged.add(k); console.log(`[flow] ${wireSymbol} ${opts?.fromDte ?? 0}-${dte ?? "all"} days: ${Math.round(r.bytes / 1024)} KB, ${plan.strikeCount} strikes asked`); }
    }
    if (spot != null && spot > 0 && !recordingPass) {
      _chainHints.set(wireSymbol, { spot, atmIv: atmIvFromChain(data, spot), at: Date.now() });
      try { const sp = observedStrikeSpacing(data, spot); if (sp != null) _chainSpacing.set(wireSymbol, sp); } catch { /* the guess stands */ }
      if (coverage && !r.freshness.servedFromCache && _strikeCountSemantics === "unknown") {
        const inferred = inferStrikeCountSemantics(plan.strikeCount, coverage.nearestBelow, coverage.nearestAbove);
        if (inferred !== "unknown") _strikeCountSemantics = inferred;
      }
    }
    if (r.bytes != null && !recordingPass) {
      let contracts = 0;
      for (const m of [data.callExpDateMap, data.putExpDateMap]) {
        for (const ek of Object.keys(m ?? {})) for (const sk of Object.keys(m[ek] ?? {})) contracts += (m[ek][sk] ?? []).length;
      }
      _chainCost.set(wireSymbol, { strikeCount: plan.strikeCount, bytes: r.bytes, contracts, at: Date.now(), coverage });
    }
    const f = r.freshness;
    // Age from Schwab's underlying quote time; receive time only as fallback.
    const quoteTimeMs = num(u.quoteTime);
    const ao = chainAsOf(quoteTimeMs, f.asOfMs);
    const out: OptionChainOk = {
      underlying: {
        symbol: wireSymbol,
        last,
        bid: num(u.bid),
        ask: num(u.ask),
        close: num(u.close),
        openPrice: num(u.openPrice),
        quoteTimeMs,
        delayed: typeof data.isDelayed === "boolean" ? data.isDelayed : typeof u.delayed === "boolean" ? u.delayed : null,
      },
      callExpDateMap: data.callExpDateMap ?? {},
      putExpDateMap: data.putExpDateMap ?? {},
      source: "schwab",
      asOfMs: ao.asOfMs,
      ageMs: Math.max(0, Date.now() - ao.asOfMs),
      asOfBasis: ao.basis,
      receivedAtMs: f.asOfMs,
      servedFromCache: f.servedFromCache,
      stale: f.stale,
      lastSession: f.lastSession === true,
      maxAgeMs: f.maxAgeMs,
      staleReason: f.reason,
      strikeCount: plan.strikeCount,
      strikePlan: plan.basis,
      strikeCoverage: coverage,
      oiState,
    };
    if (wireSymbol === "SPY" && dte === 45 && !opts) _heldSpyChain = out;
    return out;
  } catch (e: any) {
    console.warn("[schwab] getOptionChain error:", e?.message);
    return { error: "schwab_unavailable", source: null, reason: `Schwab chain error: ${e?.message ?? "unknown"}` };
  }
}

/**
 * Multi-expiry chain 0..dteMax assembled from the shared DTE ladder
 * (schwabDataPolicy.chainLadderSegments: [0-2] [3-7] [8-30] [31-45] [46-100]).
 * Each segment is its own cached request, so the Models horizons and the
 * regime headline share one download per segment per minute instead of each
 * re-downloading the near expiries. The last segment may run past dteMax:
 * expiries beyond it are dropped here. Any segment failing makes the whole
 * view unavailable (a GEX sum missing a segment would be silently wrong).
 */
export async function getOptionChainLadder(symbol: string, dteMax: number, opts?: { coverage?: ChainCoverage; sameBand?: boolean; unrecorded?: boolean }): Promise<OptionChainResponse> {
  const segs = chainLadderSegments(dteMax);
  // sameBand: every segment asks for the strike band of the whole 0..dteMax read (ladderBandDte), so the merged chain
  // holds the same contracts a single request would (Options flow, the signal tracker and the live check read SPY, QQQ
  // and IWM this way: review of PR #384). Without it each segment's band fits its own expiries (the Models horizons).
  const parts = await Promise.all(segs.map((s) => getOptionChain(symbol, s.toDte, { fromDte: s.fromDte, coverage: opts?.coverage, unrecorded: opts?.unrecorded, bandDteMax: ladderBandDte(dteMax, opts?.sameBand === true) })));
  const bad = parts.find((p) => "error" in p);
  if (bad) return bad;
  const ok = parts as OptionChainOk[];
  // OptionChainOk has no index signature; the merge keeps every field it is given.
  const merged = mergeChainSegments(ok as unknown as ChainSegmentLike[]) as unknown as OptionChainOk | null;
  if (!merged) return { error: "schwab_unavailable", source: null, dataState: "unavailable", reason: "no chain segments" };
  {
    const st = ok.map((p) => p.oiState).filter((x): x is ChainOiState => !!x);
    const held = st.find((x) => x.source === "held");
    const live = st.some((x) => x.source === "live");
    merged.oiState = held
      ? { ...held, contractsWithOi: st.reduce((a, x) => a + x.contractsWithOi, 0) }
      : live ? { source: "live", sessionDate: null, contractsWithOi: st.reduce((a, x) => a + x.contractsWithOi, 0), note: null, posted: st.length > 0 && st.every((x) => x.posted === true) }
      : st[0];
  }
  const keep = (m: Record<string, Record<string, any[]>>) => {
    const out: Record<string, Record<string, any[]>> = {};
    for (const k of Object.keys(m)) {
      const d = parseFloat(k.split(":")[1] ?? "");
      if (!Number.isFinite(d) || d <= dteMax) out[k] = m[k];
    }
    return out;
  };
  merged.callExpDateMap = keep(merged.callExpDateMap);
  merged.putExpDateMap = keep(merged.putExpDateMap);
  merged.ageMs = Math.max(0, Date.now() - merged.asOfMs);
  return merged;
}

/** Compute gamma exposure from a Schwab option chain response.
 *  Pure math lives in gammaProfile.gexByStrikeFromChain (tested); this keeps
 *  the import path callers already use. Returns { callWall, putWall,
 *  zeroGamma, zeroGammaCumulative, profile[], dataState }. A chain without
 *  underlying.last is dataState "no_spot" with an empty profile: GEX is
 *  S^2-scaled, so the old placeholder spot of 1 gave numbers ~S^2 too small.
 */
export function computeGEXFromChain(chain: Exclude<OptionChainResponse, { error: string }>) {
  return gexByStrikeFromChain(chain);
}
