// Level alerts with iPhone push (owner, 2026-12-12): APNs signing and sending (server/apns.ts), the device and
// alert storage (server/levelAlertStore.ts), the push to every iPhone (server/levelAlertPush.ts), the evaluation loop
// on fixture quotes (server/levelAlertLoop.ts), the words (shared/levelAlertWords.ts) and the demo sample.
// No live APNs: a throwaway P-256 key is made here, and APNs is a fake transport or a local HTTP/2 server.
import { test } from "node:test";
import assert from "node:assert/strict";
import http2 from "node:http2";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { generateKeyPairSync, verify, createPublicKey } from "node:crypto";
import {
  apnsJwt, apnsPayload, apnsHeaders, readApnsConfig, apnsServerState, normalizeP8, sendToToken, jwtCache, http2Transport, tokenId,
  APNS_ENV_NAMES, PAYLOAD_MAX_BYTES, PUSH_ATTEMPTS, type ApnsTransport, type ApnsAnswer,
} from "../../server/apns";
import { sqliteLevelAlertStore, LEVEL_ALERT_DDL, DEVICE_TOKEN_RE } from "../../server/levelAlertStore";
import { pushToDevices } from "../../server/levelAlertPush";
import { alertTick, deliveryQueue, recoverQueued, watchedLevels, CLOSE_BACK_KEEP_MS, type AlertLevelRead, type LoopDeps } from "../../server/levelAlertLoop";
import { sampleLevelAlerts } from "../../server/levelAlertSample";
import { buildView, testPushLimiter } from "../../server/levelAlertRoutes";
import { DEVICES_MAX } from "../../server/levelAlertStore";
import { emptyLevelAlertState } from "../../shared/levelAlerts";
import {
  ALERT_BANNED, ALERT_LEVELS, bannedWordsIn, alertCardView, alertTitle, alertBody, parseAlertRules, defaultAlertRules, ruleChips, pushRowView, heldSummary,
  sentCountLine, testPushWords, eventHeadline, type AlertRules, type LevelAlertRow,
} from "../../shared/levelAlertWords";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext";

// ── Helpers ─────────────────────────────────────────────────────────────────

function throwawayKey() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  return { pem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(), publicKey };
}
const KEY = throwawayKey();
const ENV = { APNS_KEY_P8: KEY.pem, APNS_KEY_ID: "ABC123DEFG", APNS_TEAM_ID: "TEAM123456", APNS_BUNDLE_ID: "com.batcave.terminal" };
const TOKEN_A = "a".repeat(64), TOKEN_B = "b".repeat(64);

async function memoryDb(): Promise<any> {
  try { const D = createRequire(import.meta.url)("better-sqlite3"); return new D(":memory:"); }
  catch { const { DatabaseSync } = await import("node:sqlite" as string); return new DatabaseSync(":memory:"); }
}

function fakeTransport(answers: Array<ApnsAnswer | Error>) {
  const calls: Array<{ origin: string; path: string; headers: Record<string, string>; body: string }> = [];
  const t: ApnsTransport = async (req) => {
    calls.push(req);
    const a = answers.shift() ?? { status: 200, reason: null, apnsId: "id" };
    if (a instanceof Error) throw a;
    return a;
  };
  return { t, calls };
}
const ok = (): ApnsAnswer => ({ status: 200, reason: null, apnsId: "x" });
const no = (status: number, reason: string): ApnsAnswer => ({ status, reason, apnsId: null });

function deps(transport: ApnsTransport, env: Record<string, string> = ENV) {
  const r = readApnsConfig(env);
  assert.ok(r.ok);
  const sleeps: number[] = [];
  let now = 1_797_000_000_000;
  return { d: { cfg: r.cfg, transport, jwt: jwtCache(r.cfg), now: () => now++, sleep: async (ms: number) => { sleeps.push(ms); } }, sleeps };
}

// ── JWT and configuration ───────────────────────────────────────────────────

test("JWT: ES256 header with the key ID, team ID and issue time as claims, signed with the .p8 key (raw r||s, verifiable with its public key)", () => {
  const r = readApnsConfig(ENV);
  assert.ok(r.ok);
  const now = Date.UTC(2026, 11, 14, 15, 0, 0);
  const jwt = apnsJwt(r.cfg, now);
  const [h, c, s] = jwt.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(h, "base64url").toString()), { alg: "ES256", kid: "ABC123DEFG" });
  assert.deepEqual(JSON.parse(Buffer.from(c, "base64url").toString()), { iss: "TEAM123456", iat: Math.floor(now / 1000) });
  const sig = Buffer.from(s, "base64url");
  assert.equal(sig.length, 64, "ES256 in JWS is the 64-byte r||s, not DER");
  assert.ok(verify("sha256", Buffer.from(`${h}.${c}`), { key: KEY.publicKey, dsaEncoding: "ieee-p1363" }, sig));
  // Another key does not verify it.
  assert.ok(!verify("sha256", Buffer.from(`${h}.${c}`), { key: throwawayKey().publicKey, dsaEncoding: "ieee-p1363" }, sig));
});

test("JWT cache: one token reused for 40 minutes, signed again after that or when APNs says it expired", () => {
  const r = readApnsConfig(ENV);
  assert.ok(r.ok);
  const c = jwtCache(r.cfg);
  const t0 = Date.UTC(2026, 11, 14, 15, 0, 0);
  const a = c.get(t0);
  assert.equal(c.get(t0 + 39 * 60_000), a);
  assert.notEqual(c.get(t0 + 41 * 60_000), a);
  const b = c.get(t0 + 41 * 60_000);
  assert.notEqual(c.renew(t0 + 42 * 60_000), b);
});

test("the .p8 is read from PEM, escaped newlines, a bare base64 body or the whole PEM in base64", () => {
  const body = KEY.pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  for (const v of [KEY.pem, KEY.pem.replace(/\n/g, "\\n"), body, Buffer.from(KEY.pem).toString("base64")]) {
    assert.ok(readApnsConfig({ ...ENV, APNS_KEY_P8: v }).ok, v.slice(0, 30));
    assert.match(normalizeP8(v), /^-----BEGIN PRIVATE KEY-----\n/);
  }
});

test("not set up: with any setting missing or unreadable nothing is sent, and only the names are reported, never a value", async () => {
  const none = apnsServerState({});
  assert.deepEqual(none, { configured: false, missing: [...APNS_ENV_NAMES], invalid: [] });
  const partial = apnsServerState({ APNS_KEY_ID: "ABC123DEFG", APNS_BUNDLE_ID: "com.batcave.terminal" });
  assert.deepEqual(partial.missing, ["APNS_KEY_P8", "APNS_TEAM_ID"]);
  const bad = apnsServerState({ ...ENV, APNS_KEY_P8: "not a key", APNS_TEAM_ID: "short" });
  assert.equal(bad.configured, false);
  assert.deepEqual(bad.invalid.sort(), ["APNS_KEY_P8", "APNS_TEAM_ID"]);
  // An RSA key is not an APNs key.
  const rsa = generateKeyPairSync("rsa", { modulusLength: 1024 }).privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  assert.deepEqual(apnsServerState({ ...ENV, APNS_KEY_P8: rsa }).invalid, ["APNS_KEY_P8"]);
  assert.deepEqual(apnsServerState({ ...ENV, APNS_ENV: "staging" }).invalid, ["APNS_ENV"]);
  for (const s of [JSON.stringify(bad), JSON.stringify(partial)]) {
    assert.ok(!s.includes("ABC123DEFG") && !s.includes("short") && !s.includes("not a key") && !s.includes("com.batcave"), "no value in the state");
  }
  // The push itself: not sent, the line names what is missing.
  const st = sqliteLevelAlertStore(await memoryDb());
  st.upsertDevice(TOKEN_A, "ios", 1);
  const { t, calls } = fakeTransport([]);
  const out = await pushToDevices({ store: st, message: { title: "x", body: "y", kind: "test" }, env: { APNS_KEY_ID: "ABC123DEFG" }, transport: t });
  assert.equal(out.delivery, "not_set_up");
  assert.equal(calls.length, 0);
  assert.equal(out.line, "Not pushed: push is not set up on the server (APNS_KEY_P8 missing, APNS_TEAM_ID missing and APNS_BUNDLE_ID missing).");
  // And the app's row says so, names only.
  const row = pushRowView({ configured: false, missing: ["APNS_KEY_P8"], invalid: ["APNS_TEAM_ID"], devices: 0 }, "on");
  assert.equal(row.state, "not_set_up");
  assert.equal(row.label, "Not set up");
  assert.match(row.line, /^Push not set up on the server: APNS_KEY_P8 missing and APNS_TEAM_ID not readable\./);
  assert.equal(row.canTest, false);
});

test("the server never logs or returns APNs settings: no console call in the push code, and the routes return the state by name only", () => {
  for (const f of ["server/apns.ts", "server/levelAlertPush.ts", "server/levelAlertRoutes.ts", "server/levelAlertLoop.ts"]) {
    const src = readFileSync(f, "utf8");
    assert.doesNotMatch(src, /console\.(log|warn|error|info)/, f);
  }
  const routes = readFileSync("server/levelAlertRoutes.ts", "utf8");
  assert.doesNotMatch(routes, /process\.env\.APNS/, "values are read only in server/apns.ts");
  // Device tokens go in bodies, never in a path the request log writes down.
  for (const m of routes.matchAll(/app\.(get|put|post|delete)\("([^"]+)"/g)) {
    assert.match(m[2], /^\/api\/level-alerts/, m[2]);
    assert.doesNotMatch(m[2], /:token/, m[2]);
  }
  // Mounted inside registerRoutes, which server/index.ts calls after the /api access gate.
  const index = readFileSync("server/index.ts", "utf8");
  assert.ok(index.indexOf('app.use("/api", makeAccessGate(') < index.indexOf("await registerRoutes(httpServer, app);"));
  assert.match(readFileSync("server/routes.ts", "utf8"), /\n  registerLevelAlertRoutes\(app\);\n/);
});

// ── Payload and headers ─────────────────────────────────────────────────────

test("payload: a plain alert with title, body and sound in one thread, the alert id for the app, under Apple's 4 KB", () => {
  const p = JSON.parse(apnsPayload({ title: "SPX at Ceiling 7,385, 9:47 AM ET", body: "Price 7,384.60 on Dec 14, 2026.", kind: "level", alertId: 7 }));
  assert.deepEqual(p, {
    aps: { alert: { title: "SPX at Ceiling 7,385, 9:47 AM ET", body: "Price 7,384.60 on Dec 14, 2026." }, sound: "default", "thread-id": "batcave-level-alerts", "interruption-level": "active" },
    batcave: { kind: "level", alertId: 7 },
  });
  assert.equal(p.aps.badge, undefined, "no badge count: nothing to clear, nothing to chase");
  const long = apnsPayload({ title: "t", body: "word ".repeat(2000), kind: "level" });
  assert.ok(Buffer.byteLength(long) <= PAYLOAD_MAX_BYTES);
  const r = readApnsConfig(ENV);
  assert.ok(r.ok);
  const h = apnsHeaders(r.cfg, "JWT", Date.UTC(2026, 11, 14, 15), "batcave-level-9");
  assert.deepEqual(h, { authorization: "bearer JWT", "apns-topic": "com.batcave.terminal", "apns-push-type": "alert", "apns-priority": "10", "apns-expiration": String(Date.UTC(2026, 11, 14, 15) / 1000 + 3600), "apns-collapse-id": "batcave-level-9" });
});

// ── Sending, retries and token rules ────────────────────────────────────────

test("send: 200 is delivered on the first try, to the sandbox by default, at /3/device/<token>", async () => {
  const { t, calls } = fakeTransport([ok()]);
  const { d } = deps(t);
  const r = await sendToToken(d, TOKEN_A, { title: "a", body: "b", kind: "test" });
  assert.deepEqual({ ok: r.ok, invalid: r.invalid, env: r.env, attempts: r.attempts }, { ok: true, invalid: false, env: "sandbox", attempts: 1 });
  assert.equal(calls[0].origin, "https://api.sandbox.push.apple.com");
  assert.equal(calls[0].path, `/3/device/${TOKEN_A}`);
  assert.match(calls[0].headers.authorization, /^bearer [\w-]+\.[\w-]+\.[\w-]+$/);
});

test("retries: 429, 500 and 503 and network errors are tried again with a growing wait; at most three tries", async () => {
  {
    const { t, calls } = fakeTransport([no(429, "TooManyRequests"), no(503, "ServiceUnavailable"), ok()]);
    const { d, sleeps } = deps(t);
    const r = await sendToToken(d, TOKEN_A, { title: "a", body: "b", kind: "test" });
    assert.ok(r.ok);
    assert.equal(calls.length, 3);
    assert.deepEqual(sleeps, [1000, 3000]);
  }
  {
    const { t, calls } = fakeTransport([no(500, "InternalServerError"), no(500, "InternalServerError"), no(500, "InternalServerError"), ok()]);
    const { d } = deps(t);
    const r = await sendToToken(d, TOKEN_A, { title: "a", body: "b", kind: "test" });
    assert.deepEqual({ ok: r.ok, invalid: r.invalid, status: r.status, attempts: r.attempts }, { ok: false, invalid: false, status: 500, attempts: PUSH_ATTEMPTS });
    assert.equal(calls.length, PUSH_ATTEMPTS);
  }
  {
    const { t } = fakeTransport([new Error("socket hang up"), ok()]);
    const { d } = deps(t);
    assert.ok((await sendToToken(d, TOKEN_A, { title: "a", body: "b", kind: "test" })).ok);
  }
});

test("an expired provider token is signed again once and the send repeated", async () => {
  const { t, calls } = fakeTransport([no(403, "ExpiredProviderToken"), ok()]);
  const { d } = deps(t);
  const r = await sendToToken(d, TOKEN_A, { title: "a", body: "b", kind: "test" });
  assert.ok(r.ok);
  assert.notEqual(calls[0].headers.authorization, calls[1].headers.authorization);
  const two = fakeTransport([no(403, "ExpiredProviderToken"), no(403, "ExpiredProviderToken")]);
  const r2 = await sendToToken(deps(two.t).d, TOKEN_A, { title: "a", body: "b", kind: "test" });
  assert.equal(r2.ok, false);
  assert.equal(two.calls.length, 2, "renewed once only");
});

test("token invalidation: 410 Unregistered is invalid; BadDeviceToken is tried in the other environment first and invalid only when both refuse", async () => {
  {
    const { t } = fakeTransport([no(410, "Unregistered")]);
    const r = await sendToToken(deps(t).d, TOKEN_A, { title: "a", body: "b", kind: "test" });
    assert.deepEqual({ ok: r.ok, invalid: r.invalid }, { ok: false, invalid: true });
  }
  {
    const { t, calls } = fakeTransport([no(400, "BadDeviceToken"), ok()]);
    const r = await sendToToken(deps(t).d, TOKEN_A, { title: "a", body: "b", kind: "test" });
    assert.deepEqual({ ok: r.ok, env: r.env }, { ok: true, env: "production" });
    assert.deepEqual(calls.map((c) => c.origin), ["https://api.sandbox.push.apple.com", "https://api.push.apple.com"]);
  }
  {
    const { t } = fakeTransport([no(400, "BadDeviceToken"), no(400, "BadDeviceToken")]);
    const r = await sendToToken(deps(t).d, TOKEN_A, { title: "a", body: "b", kind: "test" });
    assert.deepEqual({ ok: r.ok, invalid: r.invalid }, { ok: false, invalid: true });
  }
  {
    // A known environment (it worked there before) or a forced APNS_ENV is not second-guessed.
    const { t, calls } = fakeTransport([no(400, "BadDeviceToken")]);
    const r = await sendToToken(deps(t, { ...ENV, APNS_ENV: "production" }).d, TOKEN_A, { title: "a", body: "b", kind: "test" });
    assert.equal(r.invalid, true);
    assert.equal(calls.length, 1);
  }
  {
    // A refusal that is not the token's fault (wrong bundle ID) keeps the token and is not retried.
    const { t, calls } = fakeTransport([no(400, "DeviceTokenNotForTopic")]);
    const r = await sendToToken(deps(t).d, TOKEN_A, { title: "a", body: "b", kind: "test" });
    assert.deepEqual({ ok: r.ok, invalid: r.invalid, reason: r.reason }, { ok: false, invalid: false, reason: "DeviceTokenNotForTopic" });
    assert.equal(calls.length, 1);
  }
});

test("push to every iPhone: an invalid token is removed, a good one is marked with its environment, the line says what happened", async () => {
  const st = sqliteLevelAlertStore(await memoryDb());
  st.upsertDevice(TOKEN_A, "ios", 1);
  st.upsertDevice(TOKEN_B, "ios", 2);
  const { t } = fakeTransport([ok(), no(410, "Unregistered")]);
  const out = await pushToDevices({ store: st, message: { title: "t", body: "b", kind: "level", alertId: 1 }, env: ENV, transport: t, sleep: async () => {}, now: () => Date.UTC(2026, 11, 14, 14, 47) });
  assert.equal(out.delivery, "partly_pushed");
  assert.equal(out.line, "Pushed to 1 of 2 iPhones at 9:47 AM ET; APNs answered Unregistered for the rest. 1 device token APNs no longer accepts was removed.");
  assert.deepEqual(st.devices().map((d) => [d.token, d.env]), [[TOKEN_A, "sandbox"]]);
  assert.ok(!JSON.stringify(out).includes(TOKEN_A), "results carry a short id, never the token");
  assert.equal(out.results[0].device, tokenId(TOKEN_A));
  const none = await pushToDevices({ store: sqliteLevelAlertStore(await memoryDb()), message: { title: "t", body: "b", kind: "test" }, env: ENV, transport: t });
  assert.deepEqual([none.delivery, none.line], ["no_device", "Not pushed: no iPhone has turned push on."]);
});

test("HTTP/2 transport: one POST with the APNs headers and the JSON body, Apple's reason read from the answer", async () => {
  const seen: any[] = [];
  const server = http2.createServer();
  server.on("stream", (stream, headers) => {
    let body = "";
    stream.on("data", (c) => { body += c; });
    stream.on("end", () => {
      seen.push({ headers, body });
      const bad = String(headers[":path"]).endsWith(TOKEN_B);
      stream.respond({ ":status": bad ? 410 : 200, "apns-id": "ID-1", "content-type": "application/json" });
      stream.end(bad ? JSON.stringify({ reason: "Unregistered", timestamp: 1 }) : "");
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as any).port;
  try {
    const r = readApnsConfig(ENV);
    assert.ok(r.ok);
    const origin = `http://127.0.0.1:${port}`;
    const d = { cfg: r.cfg, transport: http2Transport(5000), jwt: jwtCache(r.cfg), now: () => Date.now(), sleep: async () => {}, origins: { sandbox: origin, production: origin } };
    const a = await sendToToken(d, TOKEN_A, { title: "SPX at Floor 7,285, 1:14 PM ET", body: "Price 7,284.10 on Dec 14, 2026.", kind: "level", alertId: 3 });
    assert.deepEqual({ ok: a.ok, status: a.status }, { ok: true, status: 200 });
    assert.equal(seen[0].headers[":method"], "POST");
    assert.equal(seen[0].headers[":path"], `/3/device/${TOKEN_A}`);
    assert.equal(seen[0].headers["apns-topic"], "com.batcave.terminal");
    assert.equal(seen[0].headers["apns-push-type"], "alert");
    assert.match(seen[0].headers.authorization, /^bearer /);
    assert.equal(JSON.parse(seen[0].body).aps.alert.title, "SPX at Floor 7,285, 1:14 PM ET");
    const b = await sendToToken(d, TOKEN_B, { title: "x", body: "y", kind: "test" });
    assert.deepEqual({ ok: b.ok, invalid: b.invalid, reason: b.reason }, { ok: false, invalid: true, reason: "Unregistered" });
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }
});

// ── Storage ─────────────────────────────────────────────────────────────────

test("storage: the four tables, the owner's rules (defaults until saved), the decision state, devices, and alert rows round-trip", async () => {
  const db = await memoryDb();
  const st = sqliteLevelAlertStore(db);
  const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as Array<{ name: string }>).map((r) => r.name).filter((n) => !n.startsWith("sqlite_"));
  assert.deepEqual(tables, ["level_alert_log", "level_alert_rules", "level_alert_state", "push_devices"]);
  assert.deepEqual(st.rules(), defaultAlertRules());
  const r: AlertRules = { ...defaultAlertRules(), dailyLimit: 3, levels: { ...defaultAlertRules().levels, magnet: true } };
  st.setRules(r, 5);
  assert.deepEqual(st.rules(), r);
  db.exec(LEVEL_ALERT_DDL); // idempotent
  st.upsertDevice(TOKEN_A, "ios", 10);
  st.upsertDevice(TOKEN_A, "ios", 20);
  assert.equal(st.devices().length, 1);
  assert.equal(st.devices()[0].lastSeenAt, 20);
  assert.ok(st.hasDevice(TOKEN_A));
  assert.ok(st.removeDevice(TOKEN_A));
  assert.ok(!st.hasDevice(TOKEN_A));
  assert.match(TOKEN_A, DEVICE_TOKEN_RE);
  assert.doesNotMatch("zz" + TOKEN_A, DEVICE_TOKEN_RE);
});

test("rules: only known levels and events, a limit from 1 to 12, alert hours in 15-minute steps that start before they end", () => {
  const d = defaultAlertRules();
  assert.ok(parseAlertRules(d).ok);
  assert.deepEqual(d.levels, { ceiling: true, floor: true, turningPoint: true, magnet: false, callWall: false, putWall: false });
  assert.deepEqual([d.activeStartMin, d.activeEndMin, d.dailyLimit], [9 * 60 + 15, 16 * 60 + 15, 6], "quiet outside 9:15 AM to 4:15 PM ET by default");
  const bad = (x: unknown) => { const p = parseAlertRules(x); assert.equal(p.ok, false, JSON.stringify(x)); };
  bad(null);
  bad({ ...d, dailyLimit: 0 });
  bad({ ...d, dailyLimit: 13 });
  bad({ ...d, dailyLimit: 2.5 });
  bad({ ...d, levels: { ...d.levels, gammaWall: true } });
  bad({ ...d, events: { touch: true, closeThrough: true } });
  bad({ ...d, activeStartMin: 600, activeEndMin: 600 });
  bad({ ...d, activeStartMin: 601 });
  assert.deepEqual(ruleChips(d), ["Ceiling, Floor, Turning point", "Touch, close through, close back", "Must hold 5 min", "Once per level, event and direction", "Limit 6 a day", "Quiet outside 9:15 AM to 4:15 PM ET"]);
  assert.equal(sentCountLine(3, 6), "Sent 3 of 6 today");
});

// ── The loop on fixture quotes ──────────────────────────────────────────────

const DAY = "2026-12-14"; // a Monday, a full session
const at = (h: number, m: number, s = 0) => etWallToEpochMs(DAY, h * 60 + m) + s * 1000;
const LEVELS: AlertLevelRead = {
  levels: [{ key: "ceiling", price: 7385 }, { key: "turningPoint", price: 7340 }, { key: "floor", price: 7285 }, { key: "magnet", price: 7300 }, { key: "callWall", price: 7400 }, { key: "putWall", price: 7250 }],
  current: true, expiry: DAY, asOfMs: at(9, 45), reason: null,
};

/** Levels: a fixed read, or a map that is read again every `everyMin` minutes from the price at that read (as the live
 *  loop reads the option map every 5 minutes, and the map names its levels from where the price is). */
type LevelSource = AlertLevelRead | { everyMin: number; map: (price: number) => AlertLevelRead };
async function harness(rules?: Partial<AlertRules>, levels: LevelSource = LEVELS) {
  const st = sqliteLevelAlertStore(await memoryDb());
  if (rules) st.setRules({ ...defaultAlertRules(), ...rules }, 0);
  const pushed: LevelAlertRow[] = [];
  const queue = deliveryQueue();
  let price = 7360, priceAt = at(9, 40);
  let cached: { at: number; read: AlertLevelRead } | null = null;
  const d: LoopDeps = {
    store: st, sessionOpen: () => true, queue,
    readPrice: async () => ({ price, atMs: priceAt, reason: null }),
    readLevels: async (nowMs) => {
      if (!("everyMin" in levels)) return levels;
      if (!cached || nowMs - cached.at >= levels.everyMin * 60_000) cached = { at: nowMs, read: levels.map(price) };
      return cached.read;
    },
    deliver: async (row) => { pushed.push(row); return { delivery: "not_set_up", line: "Not pushed: push is not set up on the server (APNS_KEY_P8 missing)." }; },
  };
  /** One sample at the given time: the quote is a second old. Pushes run on the queue after the tick; wait for them. */
  const tick = async (p: number, h: number, m: number, s = 0) => { price = p; priceAt = at(h, m, s) - 1000; const r = await alertTick(d, at(h, m, s)); await queue.idle(); return r; };
  return { st, pushed, tick, d, queue };
}

test("loop: a touch of a picked level goes out once, worded with the level, the time and the full date; the repeat is held back", async () => {
  const h = await harness();
  assert.equal((await h.tick(7360, 9, 40)).sent, 0, "the first read only sets the levels up");
  const r = await h.tick(7384.6, 9, 47);
  assert.equal(r.sent, 1);
  assert.equal(h.pushed.length, 1);
  const row = h.st.rows({ status: "sent", limit: 5 })[0];
  assert.equal(row.title, "SPX at Ceiling 7,385, 9:46 AM ET");
  assert.equal(row.body, "Price 7,384.60 on Dec 14, 2026.");
  assert.equal(row.push?.delivery, "not_set_up", "what push did is stored with the alert");
  // Away and back: the same level and direction is held, not sent again this session.
  await h.tick(7330, 10, 5);
  await h.tick(7384.9, 10, 30);
  const held = h.st.rows({ status: "held", limit: 10 });
  assert.ok(held.some((x) => x.reason === "already_sent_this_session" && x.events[0].levelKey === "ceiling"));
  assert.equal(h.pushed.length, 1, "a held alert is never pushed");
});

test("loop: close through and close back: a cross held 5 minutes is 'closed below', the cross back the other way is 'closed back above'", async () => {
  const h = await harness();
  // One read a minute, as the live loop samples. The first read sets the level up above the turning point.
  for (let m = 0; m <= 7; m++) await h.tick(m === 0 ? 7345 : 7335 - m * 0.5, 10, m);
  assert.equal(h.pushed.length, 1);
  assert.equal(h.pushed[0].title, "SPX closed below Turning point 7,340, 10:05 AM ET");
  assert.equal(h.pushed[0].body, "Held below it on every price read for 5 minutes. Price 7,332.00 on Dec 14, 2026.");
  for (let m = 0; m <= 7; m++) await h.tick(7346 + m * 0.5, 11, m);
  assert.equal(h.pushed.length, 2);
  assert.equal(h.pushed[1].events[0].back, true);
  assert.equal(h.pushed[1].title, "SPX closed back above Turning point 7,340, 11:04 AM ET");
});

test("loop: a poke through and back inside the hold is held back with its reason; a level not picked and an event not picked are held too", async () => {
  const h = await harness();
  await h.tick(7345, 10, 0);
  await h.tick(7336, 10, 1);
  await h.tick(7343, 10, 2);
  const reasons = () => h.st.rows({ status: "held", limit: 50 }).map((r) => `${r.reason}:${r.events[0].levelKey}`);
  assert.ok(reasons().includes("returned_inside_hold:turningPoint"), reasons().join());
  // The magnet is not picked by default.
  await h.tick(7320, 10, 10);
  await h.tick(7300.5, 10, 11);
  assert.ok(reasons().includes("not_picked:magnet"), reasons().join());
  // Close back is off: down through the turning point (sent) and back up (held as an event not picked).
  const h2 = await harness({ events: { touch: false, closeThrough: true, closeBack: false } });
  for (let m = 0; m <= 7; m++) await h2.tick(m === 0 ? 7345 : 7335 - m * 0.5, 10, m);
  for (let m = 0; m <= 7; m++) await h2.tick(7346 + m * 0.5, 11, m);
  assert.equal(h2.pushed.length, 1);
  assert.ok(h2.st.rows({ status: "held", limit: 50 }).some((r) => r.reason === "event_not_picked" && r.events[0].back));
});

test("limits: past the daily limit alerts are held back, not sent, and the sheet shows them with the count", async () => {
  const h = await harness({ dailyLimit: 1, levels: { ceiling: true, floor: true, turningPoint: true, magnet: true, callWall: true, putWall: true } });
  await h.tick(7360, 9, 40);
  await h.tick(7384.6, 9, 50); // ceiling: sent (1 of 1)
  await h.tick(7399.5, 10, 0); // call wall: over the limit
  assert.equal(h.pushed.length, 1);
  const held = h.st.rows({ status: "held", limit: 10 });
  assert.ok(held.some((r) => r.reason === "session_limit" && r.events[0].levelKey === "callWall"));
  const v = buildView({ rules: h.st.rules(), rows: h.st.rows({ limit: 50 }), listSession: DAY, today: DAY, push: { configured: false, missing: [...APNS_ENV_NAMES], invalid: [], devices: 0 }, loop: { running: true, note: "", lastAtMs: null }, sample: false, nowMs: at(10, 0) });
  assert.equal(v.countLine, "Sent 1 of 1 today");
  assert.match(v.heldSummary, /over the daily limit of 1\./);
});

test("quiet hours: outside the owner's alert hours an alert is held back as quiet, not sent", async () => {
  const h = await harness({ activeStartMin: 13 * 60, activeEndMin: 16 * 60 + 15 });
  await h.tick(7360, 9, 40);
  await h.tick(7384.6, 9, 47);
  assert.equal(h.pushed.length, 0);
  const held = h.st.rows({ status: "held", limit: 5 });
  assert.equal(held[0].reason, "quiet_hours");
  // Inside the hours the next level goes out.
  await h.tick(7300, 13, 30);
  await h.tick(7285.5, 13, 40);
  assert.equal(h.pushed.length, 1);
  assert.match(h.pushed[0].title, /^SPX at Floor 7,285, 1:39 PM ET$/);
});

test("loop: nothing runs outside the session, a price with no time is not a sample, and levels from an old option map are not watched", async () => {
  const h = await harness();
  const closed = await alertTick({ ...h.d, sessionOpen: () => false }, at(17, 0));
  assert.deepEqual([closed.ran, closed.note], [false, "Outside the regular session: nothing is watched until the next open."]);
  const noTime = await alertTick({ ...h.d, readPrice: async () => ({ price: 7380, atMs: null, reason: "the SPX quote carries no time" }) }, at(10, 0));
  assert.deepEqual([noTime.ran, noTime.note], [false, "Price not read: the SPX quote carries no time."]);
  const behind = await alertTick({ ...h.d, readPrice: async () => ({ price: 7380, atMs: at(9, 50), reason: null }) }, at(10, 0));
  assert.equal(behind.ran, false);
  assert.match(behind.note, /price feed is behind/);
  const old = await harness(undefined, { ...LEVELS, current: false, reason: "the option map is stale_session" });
  await old.tick(7360, 9, 40);
  const r = await old.tick(7384.6, 9, 47);
  assert.equal(r.levelsWatched, 0);
  assert.equal(r.note, "Levels not watched: the option map is stale_session.");
  assert.equal(old.pushed.length, 0);
});

// ── Levels that move, as the live map's do ──────────────────────────────────

/** The ceiling as the live map names it: the first strike above the price. Floor and turning point stay put. */
const strikesAbove = [7385, 7400, 7425];
const movingCeiling = (p: number): AlertLevelRead => ({ ...LEVELS, levels: [{ key: "ceiling", price: strikesAbove.find((k) => k > p) ?? 7450 }, { key: "turningPoint", price: 7340 }, { key: "floor", price: 7285 }] });

test("moving levels (review of #359): 7,370 to 7,392 through Ceiling 7,385 over 38 minutes, the map re-read every 5 minutes naming the next strike: the touch AND the close through go out", async () => {
  const h = await harness(undefined, { everyMin: 5, map: movingCeiling });
  const notes: string[] = [];
  for (let i = 0; i <= 38; i++) notes.push((await h.tick(7370 + (22 * i) / 38, 10, i)).note);
  assert.deepEqual(h.pushed.map((r) => r.title), ["SPX at Ceiling 7,385, 10:13 AM ET", "SPX closed above Ceiling 7,385, 10:30 AM ET"]);
  assert.equal(h.pushed[1].body, "Held above it on every price read for 5 minutes. Price 7,387.95 on Dec 14, 2026.");
  // While the hold ran, the map already said 7,400: the level was kept at 7,385, and the note says so.
  assert.ok(notes.some((n) => n.includes("Kept at the price it was crossed at while its hold or close back is open: Ceiling 7,385.")), notes.join(" | "));
  // Held at 7,392 after that: the ceiling stays 7,385 for the close-back window, then takes the map's 7,400.
  for (let i = 39; i <= 75; i++) await h.tick(7392, 10, i);
  assert.equal(h.st.state().levels.ceiling.at, "7400");
  assert.equal(h.st.state().levels.ceiling.lastCross, undefined, "a new price forgets the cross of the old one");
  assert.equal(h.pushed.length, 2, "adopting the new strike sends nothing by itself");
});

test("moving levels: a close back inside the window is judged at the price that was crossed, even when the map has moved", async () => {
  // The turning point steps from 7,340 to 7,335 on the first map read after the cross down.
  let crossed = false;
  const h = await harness(undefined, { everyMin: 5, map: (p) => { if (p < 7340) crossed = true; return { ...LEVELS, levels: [{ key: "turningPoint", price: crossed ? 7335 : 7340 }] }; } });
  for (let m = 0; m <= 7; m++) await h.tick(m === 0 ? 7345 : 7335 - m * 0.5, 10, m);
  assert.equal(h.pushed[0].title, "SPX closed below Turning point 7,340, 10:05 AM ET");
  for (let m = 0; m <= 7; m++) await h.tick(7346 + m * 0.5, 10, 20 + m);
  assert.equal(h.pushed[1].title, "SPX closed back above Turning point 7,340, 10:24 AM ET");
});

test("moving levels: after the window the new price is watched afresh, and a cross of it is not a close back of the old one", async () => {
  let crossed = false;
  const h = await harness(undefined, { everyMin: 5, map: (p) => { if (p < 7340) crossed = true; return { ...LEVELS, levels: [{ key: "turningPoint", price: crossed ? 7335 : 7340 }] }; } });
  for (let m = 0; m <= 7; m++) await h.tick(m === 0 ? 7345 : 7335 - m * 0.5, 10, m);
  // Below both prices for longer than the close-back window: the turning point becomes 7,335 and its cross is forgotten.
  for (let m = 8; m <= 45; m++) await h.tick(7330, 10, m);
  assert.equal(h.st.state().levels.turningPoint.at, "7335");
  for (let m = 0; m <= 7; m++) await h.tick(7336 + m * 0.5, 11, m);
  const last = h.pushed[h.pushed.length - 1];
  assert.equal(last.title, "SPX closed above Turning point 7,335, 11:04 AM ET");
  assert.equal(last.events[0].back, false, "not 'closed back above Turning point 7,335'");
});

test("moving levels: a hold that fails is judged at the old price, then the map's price is taken; a level the map dropped is still watched while its hold runs", async () => {
  let n = 0;
  const h = await harness(undefined, { everyMin: 1, map: () => ({ ...LEVELS, levels: n++ < 2 ? [{ key: "ceiling", price: 7385 }] : [] }) });
  await h.tick(7380, 10, 0);
  await h.tick(7386, 10, 1); // pending above 7,385; the next map reads drop the ceiling
  const r = await h.tick(7387, 10, 2);
  assert.equal(r.levelsWatched, 1, "the ceiling is still watched at 7,385 while its hold runs");
  await h.tick(7383, 10, 3); // back under before the hold: held back as returned inside the hold
  assert.ok(h.st.rows({ status: "held", limit: 5 }).some((x) => x.reason === "returned_inside_hold" && x.events[0].levelPrice === 7385));
  const after = await h.tick(7383, 10, 4);
  assert.equal(after.levelsWatched, 0, "with the hold over, the map (which no longer names a ceiling) is followed");
});

test("watchedLevels: map price unless a hold is pending or a cross is inside the close-back window", () => {
  const st = emptyLevelAlertState();
  st.session = DAY;
  const read: AlertLevelRead = { ...LEVELS, levels: [{ key: "ceiling", price: 7400 }, { key: "floor", price: 7285 }] };
  const now = at(10, 30);
  st.levels.ceiling = { at: "7385", side: "below", pending: { to: "above", sinceMs: now - 60_000 }, latched: false, fired: {} };
  st.levels.floor = { at: "7290", side: "above", pending: null, latched: false, fired: {}, lastCross: { session: DAY, to: "above", atMs: now - CLOSE_BACK_KEEP_MS - 1 } };
  assert.deepEqual(watchedLevels(read, st, now), [{ key: "ceiling", price: 7385, kept: true }, { key: "floor", price: 7285, kept: false }]);
  st.levels.floor.lastCross!.atMs = now - 60_000;
  assert.deepEqual(watchedLevels(read, st, now)[1], { key: "floor", price: 7290, kept: true });
  assert.deepEqual(watchedLevels({ ...read, current: false }, st, now).map((l) => l.key), ["ceiling", "floor"], "kept levels survive a map that is not current");
  // Only within the state's own session.
  assert.deepEqual(watchedLevels(read, { ...st, session: "2026-12-11" }, now), [{ key: "ceiling", price: 7400, kept: false }, { key: "floor", price: 7285, kept: false }]);
  // The cross happens on this tick (no hold yet): the price is already past the watched price, so it is kept.
  st.levels.ceiling = { at: "7385", side: "below", pending: null, latched: true, fired: {} };
  assert.deepEqual(watchedLevels(read, st, now, 7386)[0], { key: "ceiling", price: 7385, kept: true });
  assert.deepEqual(watchedLevels(read, st, now, 7383)[0], { key: "ceiling", price: 7400, kept: false }, "still on its own side: the map's price");
});

test("moving levels (confirmation review): a hold open at the close does not carry yesterday's level into the next session", async () => {
  let ceil = 7385;
  const h = await harness({ levels: { ceiling: true, floor: true, turningPoint: true, magnet: true, callWall: true, putWall: true } }, { everyMin: 0, map: () => ({ ...LEVELS, levels: [{ key: "ceiling", price: ceil }] }) });
  const tickOn = async (day: string, p: number, hh: number, mm: number) => {
    const now = etWallToEpochMs(day, hh * 60 + mm);
    (h.d as any).readPrice = async () => ({ price: p, atMs: now - 1000, reason: null });
    const r = await alertTick(h.d, now); await h.queue.idle(); return r;
  };
  await tickOn(DAY, 7380, 15, 55);
  await tickOn(DAY, 7386, 15, 58); // a hold opens above 7,385
  await tickOn(DAY, 7386, 15, 59);
  assert.ok(h.st.state().levels.ceiling.pending, "the hold is open at the close");
  ceil = 7420; // the next session's map
  for (let m = 30; m <= 40; m++) await tickOn("2026-12-15", 7390, 9, m);
  assert.deepEqual(h.pushed.filter((r) => /closed above Ceiling 7,385/.test(r.title)).map((r) => r.title), []);
  assert.equal(h.st.state().levels.ceiling.at, "7420");
  assert.equal(h.st.state().levels.ceiling.pending, null);
});

for (const offset of [0, 1, 2, 3, 4]) {
  test(`moving levels (confirmation review): 7,370 to 7,392 through Ceiling 7,385 with the 5-minute map re-read at offset ${offset}: the touch and the close through both go out`, async () => {
    // The map is read on minutes offset, offset+5, ...; it names the first strike above the price at that read.
    let cached: AlertLevelRead | null = null;
    const h = await harness(undefined, { everyMin: 0, map: (p) => cached ?? movingCeiling(p) });
    for (let i = 0; i <= 45; i++) {
      const p = Math.min(7392, 7370 + (22 * i) / 38);
      if (i === 0 || (i - offset) % 5 === 0) cached = movingCeiling(p);
      await h.tick(p, 10, i);
    }
    const titles = h.pushed.map((r) => r.title);
    assert.ok(titles.some((t) => /^SPX at Ceiling 7,385, /.test(t)), titles.join(" | "));
    assert.ok(titles.some((t) => /^SPX closed above Ceiling 7,385, /.test(t)), titles.join(" | "));
    assert.equal(titles.length, 2, titles.join(" | "));
  });
}

// ── Push queue, test-push limit, device cap, forced environment, npm-add ────

test("push runs on a queue after the tick: a slow APNs answer never holds up the watcher", async () => {
  const st = sqliteLevelAlertStore(await memoryDb());
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  const queue = deliveryQueue();
  let price = 7360, priceAt = at(9, 40);
  const d: LoopDeps = {
    store: st, sessionOpen: () => true, queue, readPrice: async () => ({ price, atMs: priceAt, reason: null }), readLevels: async () => LEVELS,
    deliver: async () => { await gate; return { delivery: "pushed", line: "Pushed to 1 iPhone at 9:47 AM ET." }; },
  };
  await alertTick(d, at(9, 40, 1));
  price = 7384.6; priceAt = at(9, 47);
  const r = await alertTick(d, at(9, 47, 1)); // returns while the push is still waiting
  assert.equal(r.sent, 1);
  assert.equal(st.rows({ status: "sent", limit: 1 })[0].push?.delivery, "queued");
  price = 7360; priceAt = at(9, 48);
  assert.equal((await alertTick(d, at(9, 48, 1))).ran, true, "the next tick runs with the push still out");
  release();
  await queue.idle();
  assert.equal(st.rows({ status: "sent", limit: 1 })[0].push?.delivery, "pushed");
});

test("test push limit: one every 10 seconds and 10 an hour, refused with a plain message and a wait", () => {
  const lim = testPushLimiter();
  const t0 = at(20, 0);
  assert.deepEqual(lim.take(t0), { ok: true });
  assert.deepEqual(lim.take(t0 + 5_000), { ok: false, retryAfterS: 5, message: "Test pushes are limited to one every 10 seconds and 10 an hour. The next one can be sent in 5 seconds." });
  for (let i = 1; i < 10; i++) assert.equal(lim.take(t0 + i * 10_000).ok, true, `send ${i + 1}`);
  const eleventh = lim.take(t0 + 100_000);
  assert.equal(eleventh.ok, false);
  assert.ok(!eleventh.ok && eleventh.retryAfterS === 3500 && eleventh.message.endsWith("The next one can be sent in 59 minutes."), JSON.stringify(eleventh));
  assert.equal(lim.take(t0 + 3_600_000).ok, true, "an hour after the first, a slot is free");
  assert.deepEqual(bannedWordsIn(eleventh.ok ? "" : eleventh.message), []);
  const routes = readFileSync("server/levelAlertRoutes.ts", "utf8");
  assert.match(routes, /const slot = testLimit\.take\(Date\.now\(\)\);\n    if \(!slot\.ok\) \{\n      res\.setHeader\("Retry-After", String\(slot\.retryAfterS\)\);\n      return res\.status\(429\)/);
});

test("devices: at most 5 iPhones; a sixth is refused, a known one is updated", async () => {
  const st = sqliteLevelAlertStore(await memoryDb());
  assert.equal(DEVICES_MAX, 5);
  for (let i = 0; i < 5; i++) assert.equal(st.upsertDevice(String(i).repeat(64), "ios", i), "added");
  assert.equal(st.upsertDevice("9".repeat(64), "ios", 9), "full");
  assert.equal(st.devices().length, 5);
  assert.equal(st.upsertDevice("0".repeat(64), "ios", 10), "updated");
  assert.match(readFileSync("server/levelAlertRoutes.ts", "utf8"), /Push is already on for \$\{DEVICES_MAX\} iPhones, the most allowed\. Turn it off on one of them first\./);
});

test("a forced APNS_ENV wins over the environment a device last worked in", async () => {
  const { t, calls } = fakeTransport([ok()]);
  const r = await sendToToken(deps(t, { ...ENV, APNS_ENV: "production" }).d, TOKEN_A, { title: "a", body: "b", kind: "test" }, { env: "sandbox" });
  assert.equal(r.env, "production");
  assert.deepEqual(calls.map((c) => c.origin), ["https://api.push.apple.com"]);
});

test("level names and descriptions: the walls are described as server/odteForward.ts finds them", () => {
  const src = readFileSync("server/odteForward.ts", "utf8");
  assert.match(src, /if \(r\.gex > maxPos\) \{ maxPos = r\.gex; callWall = r\.strike; \}/);
  assert.equal(ALERT_LEVELS.find((l) => l.key === "callWall")!.from, "the strike with the largest positive gamma exposure on the nearest expiry, on either side of the price");
  assert.equal(ALERT_LEVELS.find((l) => l.key === "putWall")!.from, "the strike with the largest negative gamma exposure on the nearest expiry, on either side of the price");
});

test("npm-add workflow: install scripts off, the branch name passed through env, only registry package names", () => {
  const wf = readFileSync(".github/workflows/npm-add.yml", "utf8");
  assert.match(wf, /npm install "\$@" --save --ignore-scripts/);
  assert.match(wf, /npm uninstall "\$@" --ignore-scripts/);
  assert.match(wf, /REF_NAME: \$\{\{ github\.ref_name \}\}/);
  assert.doesNotMatch(wf.split("\n").filter((l) => !/^\s*REF_NAME:/.test(l)).join("\n"), /github\.ref_name/, "no expression inside a run line");
  const re = new RegExp(wf.match(/\[\[ "\$spec" =~ (\S+) \]\]/)![1]);
  for (const ok of ["@capacitor/push-notifications@^8.1.3", "react", "left-pad@latest"]) assert.ok(re.test(ok), ok);
  for (const no of ["user/repo", "github:user/repo", "https://x.y/z.tgz", "./pkg", "file:../x", "npm:react@1", "x@>=1"]) assert.ok(!re.test(no), no);
  // A name the pattern allows but that is a tarball file is refused by its own line.
  assert.ok(re.test("evil.tgz"));
  assert.match(wf, /\[\[ "\$spec" == \*\.tgz \]\] && \{ echo "refused spec \(a tarball\): \$spec"; exit 1; \}/);
});

test("a push left queued by a restart: today's is pushed after the restart, an earlier session's is marked not pushed", async () => {
  const st = sqliteLevelAlertStore(await memoryDb());
  const e = { kind: "REACHED" as const, direction: "up" as const, back: false, levelKey: "ceiling", levelName: "Ceiling", levelPrice: 7385 };
  const row = (session: string, atMs: number) => ({ atMs, session, status: "sent" as const, reason: null, symbol: "SPX", price: 7384.6, events: [e], title: alertTitle("SPX", [e], atMs), body: alertBody([e], 7384.6, atMs), push: { delivery: "queued" as const, line: "Queued for push." }, source: null });
  const old = st.addRow(row("2026-12-11", etWallToEpochMs("2026-12-11", 600)));
  const today = st.addRow(row(DAY, at(9, 47)));
  st.addRow({ ...row(DAY, at(9, 50)), push: { delivery: "pushed", line: "Pushed to 1 iPhone at 9:50 AM ET." } });
  assert.equal(st.queuedRows().length, 2);
  const queue = deliveryQueue();
  const pushed: number[] = [];
  const d: LoopDeps = { store: st, queue, readPrice: async () => ({ price: null, atMs: null, reason: "x" }), readLevels: async () => LEVELS, deliver: async (r) => { pushed.push(r.id); return { delivery: "pushed", line: "Pushed to 1 iPhone at 10:00 AM ET." }; } };
  assert.deepEqual(recoverQueued(d, at(10, 0)), { requeued: 1, dropped: 1 });
  await queue.idle();
  assert.deepEqual(pushed, [today]);
  const byId = new Map(st.rows({ limit: 10 }).map((r) => [r.id, r.push?.line]));
  assert.equal(byId.get(old), "Not pushed (server restarted).");
  assert.equal(byId.get(today), "Pushed to 1 iPhone at 10:00 AM ET.");
  assert.equal(st.queuedRows().length, 0);
  assert.match(readFileSync("server/levelAlertLoop.ts", "utf8"), /if \(!deps\) \{ deps = await depsFactory\(\); recoverQueued\(deps, Date\.now\(\)\); \}/);
});

// ── Words ───────────────────────────────────────────────────────────────────

test("every alert's words pass the house rule: no buy, sell, take or will, no urgency, no advice; card faces within 40 words", async () => {
  assert.ok(ALERT_BANNED.test("Buy the dip") && ALERT_BANNED.test("price will bounce") && ALERT_BANNED.test("take profit") && ALERT_BANNED.test("don't miss this") && ALERT_BANNED.test("3-day streak"));
  assert.deepEqual(bannedWordsIn("SPX at Ceiling 7,385, 9:47 AM ET"), []);
  const texts: string[] = [];
  const faces: string[] = [];
  const kinds = [
    { kind: "REACHED", direction: "up", back: false }, { kind: "REACHED", direction: "down", back: false },
    { kind: "CROSSED", direction: "up", back: false }, { kind: "CROSSED", direction: "down", back: false },
    { kind: "CROSSED", direction: "up", back: true }, { kind: "CROSSED", direction: "down", back: true },
  ] as const;
  const names = [["ceiling", "Ceiling"], ["floor", "Floor"], ["turningPoint", "Turning point"], ["magnet", "Magnet"], ["callWall", "Call wall"], ["putWall", "Put wall"]];
  let id = 1;
  for (const k of kinds) for (const [key, name] of names) for (const status of ["sent", "held"] as const) {
    const e = { ...k, levelKey: key, levelName: name, levelPrice: 7385 };
    const row: LevelAlertRow = { id: id++, atMs: at(9, 47), session: DAY, status, reason: status === "held" ? "session_limit" : null, symbol: "SPX", price: 7384.6, events: [e], title: alertTitle("SPX", [e], at(9, 47)), body: alertBody([e], 7384.6, at(9, 47)), push: { delivery: "not_set_up", line: "Not pushed: push is not set up on the server (APNS_KEY_P8 missing)." }, source: { expiry: DAY, asOfMs: at(9, 45) } };
    const v = alertCardView(row, 6);
    texts.push(row.title, row.body, v.label, v.headline, v.line, ...v.details);
    faces.push([v.label, v.time, v.headline, v.line, "Details"].join(" "));
  }
  // The rest of the sheet's own words.
  texts.push(...ruleChips(defaultAlertRules()), heldSummary([{ reason: "session_limit" }, { reason: "quiet_hours" }, { reason: "returned_inside_hold" }, { reason: "not_picked" }, { reason: "event_not_picked" }, { reason: "already_sent_this_session" }, { reason: "not_moved_away" }], 6));
  for (const c of ["browser", "plugin_missing", "prompt", "denied", "off", "on", "error"] as const) {
    for (const s of [null, { configured: true, missing: [], invalid: [] as string[], devices: 1 }, { configured: false, missing: ["APNS_KEY_P8"], invalid: [] as string[], devices: 0 }]) texts.push(pushRowView(s, c).line, pushRowView(s, c).label);
  }
  texts.push(testPushWords(at(9, 47)).title, testPushWords(at(9, 47)).body);
  const bad = texts.filter((t) => bannedWordsIn(t).length);
  assert.deepEqual(bad, []);
  for (const f of faces) assert.ok(wordCount(f) <= CARD_WORD_BUDGET, `${wordCount(f)} words: ${f}`);
  // Plain names, Eastern times, full dates, no emoji.
  assert.ok(texts.every((t) => !/\p{Extended_Pictographic}/u.test(t)));
  for (const t of texts.filter((x) => /\d [AP]M\b/.test(x))) assert.match(t, / [AP]M ET\b/, `a time names the zone: ${t}`);
  assert.equal(eventHeadline("SPX", { kind: "CROSSED", direction: "down", back: true, levelKey: "floor", levelName: "Floor", levelPrice: 7285 }), "SPX closed back below Floor 7,285");
});

test("the push row: on, off, not set up, permission denied, and a plain browser says push works in the iPhone app", () => {
  const set = { configured: true, missing: [], invalid: [], devices: 1 };
  const unset = { configured: false, missing: ["APNS_KEY_P8", "APNS_KEY_ID"], invalid: [], devices: 0 };
  assert.deepEqual([pushRowView(set, "on").state, pushRowView(set, "on").label, pushRowView(set, "on").canTest, pushRowView(set, "on").action], ["on", "On", true, "turn_off"]);
  assert.deepEqual([pushRowView(set, "off").state, pushRowView(set, "off").action], ["off", "turn_on"]);
  assert.deepEqual([pushRowView(set, "prompt").label, pushRowView(set, "prompt").action], ["Off", "turn_on"]);
  assert.deepEqual([pushRowView(set, "denied").state, pushRowView(set, "denied").label], ["denied", "Permission denied"]);
  assert.deepEqual([pushRowView(unset, "off").state, pushRowView(unset, "off").label], ["not_set_up", "Not set up"]);
  assert.equal(pushRowView(unset, "browser").line, "Push works in the iPhone app. Push not set up on the server: APNS_KEY_P8 missing and APNS_KEY_ID missing.");
  assert.equal(pushRowView(set, "browser").line, "Push works in the iPhone app.");
  assert.equal(pushRowView(set, "plugin_missing").state, "not_set_up");
});

test("demo sample: 3 sent, 4 held back, push not set up with the four names; worded by the same functions as a live alert", () => {
  const s = sampleLevelAlerts(Date.UTC(2026, 11, 13, 4, 0)); // Saturday night: the sample is Friday's session
  assert.equal(s.session, "2026-12-11");
  assert.equal(s.rows.filter((r) => r.status === "sent").length, 3);
  assert.equal(s.rows.filter((r) => r.status === "held").length, 4);
  assert.deepEqual(s.push, { configured: false, missing: ["APNS_KEY_P8", "APNS_KEY_ID", "APNS_TEAM_ID", "APNS_BUNDLE_ID"], invalid: [], devices: 0 });
  for (const r of s.rows) {
    assert.equal(r.title, alertTitle(r.symbol, r.events, r.atMs));
    assert.deepEqual(bannedWordsIn(`${r.title} ${r.body}`), []);
  }
  assert.ok(s.rows.some((r) => r.title === "SPX closed back above Turning point 6,940, 1:14 PM ET"));
  const v = buildView({ rules: s.rules, rows: s.rows, listSession: s.session, today: "2026-12-14", push: { ...s.push }, loop: { running: false, note: "", lastAtMs: null }, sample: true, nowMs: 0 });
  assert.equal(v.countLine, "Sent 3 of 6 on Dec 11, 2026");
  assert.equal(v.held.length, 4);
});

test("wiring: the bell opens the Alerts sheet; the sheet follows the board and asks iOS only inside the app", () => {
  const bell = readFileSync("client/src/components/AlertBell.tsx", "utf8");
  assert.match(bell, /<AlertsSheet\b/);
  assert.match(bell, /data-testid="button-alerts"/);
  const sheet = readFileSync("client/src/components/AlertsSheet.tsx", "utf8");
  for (const t of ["alerts-count", "alerts-chips", "alerts-push", "alerts-held", "alerts-choose", "alerts-picker"]) assert.match(sheet, new RegExp(`data-testid="${t}"`), t);
  assert.match(sheet, /Choose levels and limits/);
  const push = readFileSync("client/src/lib/pushNative.ts", "utf8");
  assert.match(push, /if \(!isNativeApp\(\)\) return null;/);
  assert.match(push, /registerPlugin<PushPlugin>\("PushNotifications"\)/);
  assert.doesNotMatch(push, /from "@capacitor\/push-notifications"/, "no push package in the website bundle");
  const app = readFileSync("ios/App/App/AppDelegate.swift", "utf8");
  assert.match(app, /capacitorDidRegisterForRemoteNotifications/);
  assert.match(app, /capacitorDidFailToRegisterForRemoteNotifications/);
  const doc = readFileSync("docs/PUSH_SETUP.md", "utf8");
  for (const n of [...APNS_ENV_NAMES, "Push Notifications", "Background Modes", "npx cap sync ios", "Send test"]) assert.ok(doc.includes(n), n);
});
