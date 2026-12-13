// server/apns.ts
//
// iPhone push through Apple Push Notification service (APNs), token-based auth: an ES256 JWT signed with the
// owner's .p8 key, sent over HTTP/2. Node's own http2 and crypto only; no dependency.
//
// Credentials are typed by the owner into Railway himself and are never logged, returned or committed. The
// server reads them from env vars by name:
//   APNS_KEY_P8     the .p8 file's text (PEM; "\n" escapes and a bare base64 body are accepted too)
//   APNS_KEY_ID     the key's 10-character ID
//   APNS_TEAM_ID    the Apple Developer team ID (10 characters)
//   APNS_BUNDLE_ID  the app's bundle ID, sent as apns-topic
//   APNS_ENV        optional: "sandbox" (default; an app run from Xcode) or "production" (TestFlight, App Store)
// With any of the first four missing or unreadable, nothing is sent and the app is told which (names only).
//
// Delivery rules:
//   - 200: delivered to APNs.
//   - 429, 500, 503 and network errors: retried, at most PUSH_ATTEMPTS times per environment, with a growing wait.
//   - 403 ExpiredProviderToken / InvalidProviderToken: the JWT is signed again once and the send repeated.
//   - 400 BadDeviceToken: the token may belong to the other environment (a Xcode build talks to the sandbox), so it is
//     tried once there; a token both refuse is invalid.
//   - 410 Unregistered (the app was removed, or push was turned off for it): invalid.
//   Invalid tokens are reported so the caller removes them. Anything else is a failure with Apple's reason.
// Apple, "Establishing a token-based connection to APNs" and "Handling notification responses from APNs":
//   https://developer.apple.com/documentation/usernotifications/establishing-a-token-based-connection-to-apns
//   https://developer.apple.com/documentation/usernotifications/handling-notification-responses-from-apns

import http2 from "node:http2";
import { createHash, createPrivateKey, sign, type KeyObject } from "node:crypto";

export const APNS_ENV_NAMES = ["APNS_KEY_P8", "APNS_KEY_ID", "APNS_TEAM_ID", "APNS_BUNDLE_ID"] as const;
export type ApnsEnvironment = "sandbox" | "production";
export const APNS_ORIGINS: Readonly<Record<ApnsEnvironment, string>> = Object.freeze({
  sandbox: "https://api.sandbox.push.apple.com",
  production: "https://api.push.apple.com",
});
/** Sends per environment before giving up on a retryable answer. */
export const PUSH_ATTEMPTS = 3;
/** Waits between attempts (ms): after the first failure, after the second. */
export const PUSH_BACKOFF_MS = [1_000, 3_000];
/** A signed JWT is reused this long (Apple: refresh no more often than every 20 minutes, accepted up to an hour). */
export const JWT_REUSE_MS = 40 * 60_000;
/** An alert older than this is not delivered late: it stays in the app. Seconds. */
export const PUSH_EXPIRY_S = 3600;
/** Apple's limit on a notification payload (bytes). */
export const PAYLOAD_MAX_BYTES = 4096;

export interface ApnsConfig { key: KeyObject; keyId: string; teamId: string; bundleId: string; env: ApnsEnvironment; envForced: boolean }
export type ApnsConfigResult = { ok: true; cfg: ApnsConfig } | { ok: false; missing: string[]; invalid: string[] };
type EnvLike = Record<string, string | undefined>;

/** The .p8 text as PEM: real or escaped newlines, a bare base64 body, or the whole PEM base64-encoded. */
export function normalizeP8(raw: string): string {
  let s = raw.trim().replace(/\\n/g, "\n").replace(/\r/g, "");
  if (!s.includes("-----BEGIN")) {
    const compact = s.replace(/\s+/g, "");
    let decoded = "";
    try { decoded = Buffer.from(compact, "base64").toString("utf8"); } catch { decoded = ""; }
    if (decoded.includes("-----BEGIN")) s = decoded.trim();
    else s = `-----BEGIN PRIVATE KEY-----\n${(compact.match(/.{1,64}/g) ?? []).join("\n")}\n-----END PRIVATE KEY-----`;
  }
  return s;
}

const ID_RE = /^[A-Z0-9]{10}$/;
const BUNDLE_RE = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
let cached: { fp: string; result: ApnsConfigResult } | null = null;

/** Reads the APNs settings. Names what is missing or unreadable; never returns or logs a value. */
export function readApnsConfig(env: EnvLike = process.env): ApnsConfigResult {
  const val = (k: string) => (env[k] ?? "").trim();
  const fp = createHash("sha256").update([...APNS_ENV_NAMES, "APNS_ENV"].map(val).join("\u0000")).digest("hex");
  if (cached && cached.fp === fp) return cached.result;
  const missing = APNS_ENV_NAMES.filter((k) => !val(k));
  const invalid: string[] = [];
  let key: KeyObject | null = null;
  if (val("APNS_KEY_P8")) {
    try {
      key = createPrivateKey({ key: normalizeP8(val("APNS_KEY_P8")), format: "pem" });
      const d = key.asymmetricKeyDetails;
      if (key.asymmetricKeyType !== "ec" || (d?.namedCurve && d.namedCurve !== "prime256v1")) { key = null; invalid.push("APNS_KEY_P8"); }
    } catch { key = null; invalid.push("APNS_KEY_P8"); }
  }
  if (val("APNS_KEY_ID") && !ID_RE.test(val("APNS_KEY_ID"))) invalid.push("APNS_KEY_ID");
  if (val("APNS_TEAM_ID") && !ID_RE.test(val("APNS_TEAM_ID"))) invalid.push("APNS_TEAM_ID");
  if (val("APNS_BUNDLE_ID") && !BUNDLE_RE.test(val("APNS_BUNDLE_ID"))) invalid.push("APNS_BUNDLE_ID");
  const envRaw = val("APNS_ENV").toLowerCase();
  if (envRaw && envRaw !== "sandbox" && envRaw !== "production" && envRaw !== "development") invalid.push("APNS_ENV");
  const result: ApnsConfigResult = missing.length || invalid.length || !key
    ? { ok: false, missing, invalid }
    : { ok: true, cfg: { key, keyId: val("APNS_KEY_ID"), teamId: val("APNS_TEAM_ID"), bundleId: val("APNS_BUNDLE_ID"), env: envRaw === "production" ? "production" : "sandbox", envForced: !!envRaw } };
  cached = { fp, result };
  return result;
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** The provider token: header {alg ES256, kid}, claims {iss team, iat seconds}, signed with the .p8 key (raw r||s). */
export function apnsJwt(cfg: Pick<ApnsConfig, "key" | "keyId" | "teamId">, nowMs: number): string {
  const head = b64url(JSON.stringify({ alg: "ES256", kid: cfg.keyId }));
  const claims = b64url(JSON.stringify({ iss: cfg.teamId, iat: Math.floor(nowMs / 1000) }));
  const data = `${head}.${claims}`;
  const sig = sign("sha256", Buffer.from(data), { key: cfg.key, dsaEncoding: "ieee-p1363" });
  return `${data}.${b64url(sig)}`;
}

/** One JWT reused for JWT_REUSE_MS, signed again early only when APNs says it expired. */
export function jwtCache(cfg: Pick<ApnsConfig, "key" | "keyId" | "teamId">) {
  let tok: { at: number; jwt: string } | null = null;
  return {
    get(nowMs: number): string { if (!tok || nowMs - tok.at >= JWT_REUSE_MS) tok = { at: nowMs, jwt: apnsJwt(cfg, nowMs) }; return tok.jwt; },
    renew(nowMs: number): string { tok = { at: nowMs, jwt: apnsJwt(cfg, nowMs) }; return tok.jwt; },
  };
}

export interface PushMessage { title: string; body: string; alertId?: number | null; kind: "level" | "test" }

/** The notification payload: a plain alert with sound, grouped in one thread, and the alert's id for the app. */
export function apnsPayload(m: PushMessage): string {
  const make = (body: string) => JSON.stringify({
    aps: { alert: { title: m.title, body }, sound: "default", "thread-id": "batcave-level-alerts", "interruption-level": "active" },
    batcave: { kind: m.kind, alertId: m.alertId ?? null },
  });
  let body = m.body, out = make(body);
  while (Buffer.byteLength(out) > PAYLOAD_MAX_BYTES && body.length > 1) { body = `${body.slice(0, Math.max(1, body.length - 64)).trimEnd()}…`; out = make(body); }
  return out;
}

export function apnsHeaders(cfg: Pick<ApnsConfig, "bundleId">, jwt: string, nowMs: number, collapseId?: string | null): Record<string, string> {
  const h: Record<string, string> = {
    authorization: `bearer ${jwt}`,
    "apns-topic": cfg.bundleId,
    "apns-push-type": "alert",
    "apns-priority": "10",
    "apns-expiration": String(Math.floor(nowMs / 1000) + PUSH_EXPIRY_S),
  };
  if (collapseId) h["apns-collapse-id"] = collapseId.slice(0, 64);
  return h;
}

export interface ApnsAnswer { status: number; reason: string | null; apnsId: string | null }
export type ApnsTransport = (req: { origin: string; path: string; headers: Record<string, string>; body: string }) => Promise<ApnsAnswer>;

/** One HTTP/2 POST per send (alerts are a handful a day, so no pooled session to keep alive). */
export function http2Transport(timeoutMs = 10_000): ApnsTransport {
  return (req) => new Promise<ApnsAnswer>((resolve, reject) => {
    let done = false;
    const client = http2.connect(req.origin);
    const finish = (err: Error | null, ans?: ApnsAnswer) => {
      if (done) return;
      done = true;
      try { client.close(); } catch { /* already closed */ }
      if (err) reject(err); else resolve(ans!);
    };
    client.on("error", (e) => finish(e));
    const r = client.request({ ":method": "POST", ":path": req.path, "content-type": "application/json", ...req.headers });
    r.setTimeout(timeoutMs, () => { try { r.close(http2.constants.NGHTTP2_CANCEL); } catch { /* closed */ } finish(new Error("APNs did not answer in time")); });
    let status = 0, apnsId: string | null = null;
    const chunks: Buffer[] = [];
    r.on("response", (h) => { status = Number(h[":status"]) || 0; const id = h["apns-id"]; apnsId = typeof id === "string" ? id : null; });
    r.on("data", (c: Buffer) => chunks.push(c));
    r.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      let reason: string | null = null;
      try { reason = text ? (JSON.parse(text)?.reason ?? null) : null; } catch { reason = null; }
      finish(null, { status, reason, apnsId });
    });
    r.on("error", (e) => finish(e));
    r.end(req.body);
  });
}

export interface SendDeps {
  cfg: ApnsConfig;
  transport: ApnsTransport;
  jwt: ReturnType<typeof jwtCache>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  origins?: Readonly<Record<ApnsEnvironment, string>>;
}

export interface TokenResult {
  ok: boolean;
  /** True when APNs says the token is no good in either environment, or the app is gone: remove it. */
  invalid: boolean;
  status: number | null;
  reason: string | null;
  env: ApnsEnvironment;
  attempts: number;
}

const RETRY = new Set([429, 500, 503]);
const other = (e: ApnsEnvironment): ApnsEnvironment => (e === "sandbox" ? "production" : "sandbox");

/** Sends one notification to one device token, with the retries and token rules above. */
export async function sendToToken(deps: SendDeps, token: string, message: PushMessage, opts: { env?: ApnsEnvironment | null; collapseId?: string | null } = {}): Promise<TokenResult> {
  const origins = deps.origins ?? APNS_ORIGINS;
  // A forced APNS_ENV wins over the environment a device last worked in (the owner moved to TestFlight, say).
  const first = deps.cfg.envForced ? deps.cfg.env : opts.env ?? deps.cfg.env;
  // A token whose environment is known (it worked there), or a forced APNS_ENV, is not tried elsewhere.
  const envs: ApnsEnvironment[] = opts.env || deps.cfg.envForced ? [first] : [first, other(first)];
  const body = apnsPayload(message);
  let attempts = 0, renewed = false;
  let last: TokenResult = { ok: false, invalid: false, status: null, reason: null, env: first, attempts: 0 };
  for (const env of envs) {
    let badToken = false;
    for (let i = 0; i < PUSH_ATTEMPTS; i++) {
      attempts++;
      const nowMs = deps.now();
      let ans: ApnsAnswer;
      try {
        ans = await deps.transport({ origin: origins[env], path: `/3/device/${token}`, headers: apnsHeaders(deps.cfg, deps.jwt.get(nowMs), nowMs, opts.collapseId), body });
      } catch (e: any) {
        last = { ok: false, invalid: false, status: null, reason: String(e?.message ?? e).slice(0, 120), env, attempts };
        if (i < PUSH_ATTEMPTS - 1) { await deps.sleep(PUSH_BACKOFF_MS[i] ?? PUSH_BACKOFF_MS[PUSH_BACKOFF_MS.length - 1]); continue; }
        break;
      }
      last = { ok: ans.status === 200, invalid: false, status: ans.status, reason: ans.reason, env, attempts };
      if (ans.status === 200) return last;
      if (ans.status === 403 && (ans.reason === "ExpiredProviderToken" || ans.reason === "InvalidProviderToken") && !renewed) {
        renewed = true; deps.jwt.renew(deps.now()); i--; continue;
      }
      if (RETRY.has(ans.status) && i < PUSH_ATTEMPTS - 1) { await deps.sleep(PUSH_BACKOFF_MS[i] ?? PUSH_BACKOFF_MS[PUSH_BACKOFF_MS.length - 1]); continue; }
      if (ans.status === 410 || (ans.status === 400 && ans.reason === "Unregistered")) return { ...last, invalid: true };
      if (ans.status === 400 && ans.reason === "BadDeviceToken") { badToken = true; break; }
      return last; // any other refusal (topic, payload, provider token): not the token's fault, and not retried
    }
    if (!badToken) return last;
  }
  // Every environment tried refused the token itself.
  return { ...last, invalid: last.status === 400 && last.reason === "BadDeviceToken" };
}

/** What the app is told about the server's push: configured, or which names are missing or unreadable. */
export function apnsServerState(env: EnvLike = process.env): { configured: boolean; missing: string[]; invalid: string[] } {
  const r = readApnsConfig(env);
  return r.ok ? { configured: true, missing: [], invalid: [] } : { configured: false, missing: r.missing, invalid: r.invalid };
}

/** A short, stable id for a device token, for logs and the app (never the token itself). */
export const tokenId = (token: string) => createHash("sha256").update(token).digest("hex").slice(0, 10);
