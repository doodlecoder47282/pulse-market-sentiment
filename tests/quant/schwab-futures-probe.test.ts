// The read-only futures probe (server/schwabFuturesProbe.ts): what it asks, what it returns, and what it must
// never touch. Every request goes to an injected fake fetch; nothing here reaches Schwab.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createFuturesProbe, probeRoot, scrubProbeText, summarizeCandles, summarizeQuoteEntry,
  FUTURES_PROBE_HOLD_MS, type FuturesProbeDeps, type FuturesProbeResult,
} from "../../server/schwabFuturesProbe";

const TOKEN = "FAKE-ACCESS-TOKEN-do-not-leak-0123456789abcdef";
const ACCOUNT = "9988776655";
const ACCOUNT_HASH = "A1B2C3D4E5F60718293A4B5C6D7E8F90A1B2C3D4E5F60718";
const EMAIL = "owner.person@example.com";
const HEADER_SECRET = "x-secret-header-value-777";

// 2026-12-11 (a Friday). 14:30Z = 9:30 AM Eastern; 23:00Z = 6:00 PM Eastern.
const T_0930 = Date.UTC(2026, 11, 11, 14, 30);
const T_1555 = Date.UTC(2026, 11, 11, 20, 55);
const T_1800 = Date.UTC(2026, 11, 11, 23, 0);

type Answer = { status: number; body: unknown };
function harness(answer: (url: URL) => Answer, over: Partial<FuturesProbeDeps> = {}) {
  const calls: Array<{ url: URL; headers: Record<string, string> }> = [];
  const logs: string[] = [];
  const cooldown = new Map<string, number>();
  const streak = new Map<string, number>();
  const cache = new Map<string, unknown>();
  let clock = Date.UTC(2026, 11, 11, 21, 0);
  let tokenReads = 0;
  const deps: FuturesProbeDeps = {
    isDemo: () => false,
    getToken: async () => { tokenReads++; return TOKEN; },
    fetch: async (url, init) => {
      const u = new URL(url);
      calls.push({ url: u, headers: init.headers });
      const a = answer(u);
      const text = typeof a.body === "string" ? a.body : JSON.stringify(a.body);
      // A real answer also has headers; the probe's fetch type gives it no way to read them.
      return { status: a.status, ok: a.status >= 200 && a.status < 300, text: async () => text, headers: { "x-account": ACCOUNT, "set-cookie": HEADER_SECRET } } as any;
    },
    // The only view of the cooldown the probe is given is this read.
    cooldownRemainingMs: (ep) => Math.max(0, (cooldown.get(ep) ?? 0) - clock),
    now: () => clock,
    log: (l) => logs.push(l),
    ...over,
  };
  return { probe: createFuturesProbe(deps), calls, logs, cooldown, streak, cache, tokenReads: () => tokenReads, tick: (ms: number) => { clock += ms; }, now: () => clock };
}

const quoteBody = (key = "/ESZ26") => ({
  [key]: {
    assetMainType: "FUTURE", symbol: key, realtime: true,
    quote: { lastPrice: 7330.25, mark: 7330.5, closePrice: 7301, settlementPrice: 7300.75, bidPrice: 7330, askPrice: 7330.5, totalVolume: 123456, quoteTime: T_1800, tradeTime: T_1555, futureActiveSymbol: key },
    reference: { description: "E-mini S&P 500", futureExpirationDate: 1797570000000, accountNumber: ACCOUNT, owner: EMAIL },
  },
});
const candleBody = (times: number[]) => ({ symbol: "/ES", empty: times.length === 0, candles: times.map((t) => ({ datetime: t, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 })) });
const chainBody = { symbol: "/ES", status: "SUCCESS", isDelayed: false, underlying: { symbol: "/ESZ26", last: 7330 }, callExpDateMap: { "2026-12-18:5": { "7330.0": [{}], "7335.0": [{}] } }, putExpDateMap: { "2026-12-18:5": { "7330.0": [{}] } } };

function happy(u: URL): Answer {
  if (u.pathname.endsWith("/quotes")) return { status: 200, body: quoteBody() };
  if (u.pathname.endsWith("/pricehistory")) return { status: 200, body: candleBody(u.searchParams.get("frequencyType") === "daily" ? [T_1800] : [T_0930, T_1555, T_1800]) };
  return { status: 200, body: chainBody };
}

test("six calls, one after another, each with the request the note describes", async () => {
  const h = harness(happy);
  const reply = await h.probe.run(undefined);
  assert.equal(reply.httpStatus, 200);
  const r = reply.body as FuturesProbeResult;
  assert.equal(r.ran, true);
  assert.equal(r.held, false);
  assert.equal(r.root, "/ES");
  assert.equal(r.contractKey, "/ESZ26");
  assert.deepEqual(r.calls.map((c) => c.call), ["quote", "history_daily_root", "history_5min_root", "history_daily_contract", "history_5min_contract", "chain"]);
  assert.deepEqual(r.calls.map((c) => c.httpStatus), [200, 200, 200, 200, 200, 200]);
  assert.equal(h.calls.length, 6);
  assert.equal(h.tokenReads(), 1, "the token is read once, through the existing handling");
  assert.equal(h.calls[0].url.searchParams.get("symbols"), "/ES");
  assert.deepEqual(h.calls.slice(1, 5).map((c) => [c.url.searchParams.get("symbol"), c.url.searchParams.get("frequencyType"), c.url.searchParams.get("frequency")]),
    [["/ES", "daily", "1"], ["/ES", "minute", "5"], ["/ESZ26", "daily", "1"], ["/ESZ26", "minute", "5"]]);
  assert.equal(h.calls[5].url.searchParams.get("strikeCount"), "2");
  assert.ok(h.calls.every((c) => c.url.origin === "https://api.schwabapi.com" && c.url.pathname.startsWith("/marketdata/v1/")));

  const q = r.calls[0].quote!;
  assert.equal(q.foundUnder, "/ESZ26");
  assert.deepEqual(q.prices, { lastPrice: 7330.25, mark: 7330.5, closePrice: 7301, settlementPrice: 7300.75 }, "only last, mark and close- or settle-named fields carry a value");
  assert.ok(q.fieldNames.quote.includes("bidPrice") && q.fieldNames.quote.includes("totalVolume"), "other fields are named, not valued");
  assert.ok(q.fieldNames.reference.includes("futureExpirationDate"));
  assert.match(q.quoteTime!.eastern, /^6:00 PM Eastern, Friday, December 11, 2026$/);
  assert.match(q.tradeTime!.eastern, /^3:55 PM Eastern, Friday, December 11, 2026$/);

  const five = r.calls[2].candles!;
  assert.equal(five.count, 3);
  assert.match(five.first!.eastern, /^9:30 AM Eastern, Friday, December 11, 2026$/);
  assert.match(five.last!.eastern, /^6:00 PM Eastern, Friday, December 11, 2026$/);
  assert.equal(five.outsideRegularHours, true);
  assert.equal(five.outsideRegularHoursCount, 1);
  assert.equal(five.earliestClockEastern, "9:30 AM");
  assert.equal(five.latestClockEastern, "6:00 PM");
  assert.deepEqual(r.calls[5].chain, { status: "SUCCESS", isDelayed: false, underlyingSymbol: "/ESZ26", callExpirations: 1, putExpirations: 1, contracts: 3 });

  assert.equal(h.logs.length, 1, "one log line");
  assert.equal(h.logs[0], "[schwab] futures-probe quote=200 history_daily_root=200 history_5min_root=200 history_daily_contract=200 history_5min_contract=200 chain=200");
});

test("refusals write no cooldown, no streak and no cache", async () => {
  const h = harness((u) => u.pathname.endsWith("/quotes") ? { status: 200, body: quoteBody() }
    : u.pathname.endsWith("/pricehistory") ? { status: 403, body: { errors: [{ title: "Forbidden", detail: "not entitled" }] } }
    : { status: 400, body: { message: "symbol not supported for chains" } });
  const r = (await h.probe.run("/ES")).body as FuturesProbeResult;
  assert.deepEqual(r.calls.map((c) => c.httpStatus), [200, 403, 403, 403, 403, 400]);
  assert.deepEqual(r.calls.map((c) => c.outcome), ["ok", "refused", "refused", "refused", "refused", "refused"]);
  assert.equal(r.calls[1].reason, "HTTP 403: Forbidden; not entitled");
  assert.equal(r.calls[5].reason, "HTTP 400: symbol not supported for chains");
  assert.equal(h.cooldown.size, 0, "four 403s in a row on one endpoint and nothing is cooling");
  assert.equal(h.streak.size, 0);
  assert.equal(h.cache.size, 0);

  // The probe cannot write Schwab state even in principle: it does not import the module that owns it, and
  // names none of its stores. The live wiring passes a token reader, fetch and a cooldown READ, nothing else.
  const src = readFileSync(new URL("../../server/schwabFuturesProbe.ts", import.meta.url), "utf8");
  const code = src.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  assert.ok(!/from\s+"\.\/schwab"/.test(code), "the probe does not import server/schwab.ts");
  assert.ok(!/schwabFetch|_cooldown|_403Streak|_cache\b|_inflight|_reqLog/.test(code));
  const live = readFileSync(new URL("../../server/schwabFuturesProbeLive.ts", import.meta.url), "utf8");
  assert.match(live, /import \{ getAccessToken, isDemoEdition, schwabCooldownRemainingMs \} from "\.\/schwab";/);
  assert.ok(!/schwabFetch/.test(live));
  // The cooldown reader in schwab.ts reads the map and does not change it.
  const schwab = readFileSync(new URL("../../server/schwab.ts", import.meta.url), "utf8");
  const reader = schwab.slice(schwab.indexOf("export function schwabCooldownRemainingMs"));
  const body = reader.slice(0, reader.indexOf("\n}\n"));
  assert.match(body, /_cooldown\.get\(/);
  assert.ok(!/\.set\(|\.delete\(|\.clear\(/.test(body));
});

test("an endpoint that is already cooling is not called", async () => {
  const h = harness(happy);
  h.cooldown.set("marketdata/v1/pricehistory", h.now() + 45_000);
  const r = (await h.probe.run("/ES")).body as FuturesProbeResult;
  assert.equal(h.calls.length, 2, "only quotes and chains were requested");
  assert.ok(h.calls.every((c) => !c.url.pathname.endsWith("/pricehistory")));
  for (const c of r.calls.slice(1, 5)) {
    assert.equal(c.outcome, "skipped");
    assert.equal(c.httpStatus, null);
    assert.match(c.reason ?? "", /^skipped: cooling/);
  }
  assert.equal(h.cooldown.size, 1, "the existing cooldown is left as it was");
  assert.equal(h.logs[0], "[schwab] futures-probe quote=200 history_daily_root=skipped history_5min_root=skipped history_daily_contract=skipped history_5min_contract=skipped chain=200");
});

test("a 429 ends the run's calls to that endpoint; a timeout is reported, not thrown", async () => {
  const h = harness((u) => u.pathname.endsWith("/pricehistory") ? { status: 429, body: "" } : happy(u));
  const r = (await h.probe.run("/ES")).body as FuturesProbeResult;
  assert.deepEqual(r.calls.map((c) => c.httpStatus), [200, 429, null, null, null, 200]);
  assert.match(r.calls[2].reason ?? "", /^skipped: an earlier call in this run was answered 429/);
  assert.equal(h.calls.filter((c) => c.url.pathname.endsWith("/pricehistory")).length, 1);

  const t = harness(happy, { fetch: async () => { const e = new Error(`timed out for Bearer ${TOKEN}`); e.name = "TimeoutError"; throw e; } });
  const tr = (await t.probe.run("/ES")).body as FuturesProbeResult;
  assert.equal(tr.calls[0].outcome, "failed");
  assert.match(tr.calls[0].reason ?? "", /^no answer within 10 seconds$/);
  assert.ok(!JSON.stringify(tr).includes(TOKEN));
});

test("no dated contract in the quote: the contract calls are skipped, and invalid symbols are named", async () => {
  const h = harness((u) => u.pathname.endsWith("/quotes") ? { status: 200, body: { errors: { invalidSymbols: ["/ES"] } } } : happy(u));
  const r = (await h.probe.run("/ES")).body as FuturesProbeResult;
  assert.equal(r.contractKey, null);
  assert.deepEqual(r.calls[0].invalidSymbols, ["/ES"]);
  assert.equal(r.calls[0].quote, null);
  assert.deepEqual(r.calls[0].topLevelKeys, ["errors"]);
  assert.match(r.calls[3].reason ?? "", /^skipped: the quote did not name a dated contract/);
  assert.equal(h.calls.length, 4);
});

test("unknown roots are refused with a 400 and no request", async () => {
  const h = harness(happy);
  for (const bad of ["/NQ", "SPY", "/ES,/NQ", "/ESZ26", "$SPX", "/ES&symbol=SPY", ["/ES"], 7]) {
    const reply = await h.probe.run(bad);
    assert.equal(reply.httpStatus, 400, String(bad));
    assert.deepEqual(reply.body, { error: "root is not on the allow-list", allowedRoots: ["/ES", "/MES"] });
  }
  assert.equal(h.calls.length, 0);
  assert.equal(h.tokenReads(), 0);
  assert.equal(probeRoot(undefined), "/ES");
  assert.equal(probeRoot(""), "/ES");
  assert.equal(probeRoot(" /mes "), "/MES");
  const ok = await h.probe.run("/MES");
  assert.equal(ok.httpStatus, 200);
  assert.equal(h.calls[0].url.searchParams.get("symbols"), "/MES");
});

test("no token, header, account id or email reaches the answer or the log", async () => {
  const leaky = (u: URL): Answer => {
    if (u.pathname.endsWith("/quotes")) return { status: 200, body: { ...quoteBody(), [`acct-${ACCOUNT}`]: { accountNumber: ACCOUNT }, [EMAIL]: {} } };
    if (u.searchParams.get("frequencyType") === "daily") {
      return { status: 401, body: { errors: [{ title: `Unauthorized for ${EMAIL}`, detail: `token Bearer ${TOKEN} rejected for account ${ACCOUNT} hash ${ACCOUNT_HASH}`, accountNumber: ACCOUNT }], accountNumber: ACCOUNT, hashValue: ACCOUNT_HASH } };
    }
    if (u.pathname.endsWith("/pricehistory")) return { status: 403, body: `<html>${TOKEN} ${ACCOUNT} ${EMAIL} ${HEADER_SECRET}</html>` };
    return { status: 500, body: { message: `${TOKEN}` , error: `account ${ACCOUNT}`, error_description: `${EMAIL} ${ACCOUNT_HASH}` } };
  };
  const h = harness(leaky);
  const reply = await h.probe.run("/ES");
  const out = JSON.stringify(reply) + "\n" + h.logs.join("\n");
  for (const secret of [TOKEN, ACCOUNT, ACCOUNT_HASH, EMAIL, HEADER_SECRET, "Bearer", "Authorization", "x-account", "set-cookie"]) {
    assert.ok(!out.includes(secret), `${secret} must not appear`);
  }
  const r = reply.body as FuturesProbeResult;
  assert.equal(r.calls[1].httpStatus, 401);
  assert.match(r.calls[1].reason ?? "", /^HTTP 401: Unauthorized for \[removed\]/);
  assert.equal(r.calls[2].reason, "HTTP 403 with no reason in the answer", "an HTML body is not echoed");
  // Values in the quote that are not on the short list stay out: the reference block is names only.
  assert.ok(!out.includes("E-mini S&P 500") && !out.includes("123456"));
  assert.ok(h.calls.every((c) => c.headers.Authorization === `Bearer ${TOKEN}`), "the token is sent to Schwab and nowhere else");
  assert.match(h.logs[0], /^\[schwab\] futures-probe( [a-z0-9_]+=(\d{3}|skipped|failed)){6}$/);

  assert.equal(scrubProbeText(`a ${TOKEN} b`, [TOKEN]), "a [removed] b");
  assert.equal(scrubProbeText("acct 12345678 ok"), "acct [removed] ok");
  assert.equal(scrubProbeText("x".repeat(10) + " plain words stay"), "xxxxxxxxxx plain words stay");
});

test("the hold: a second run inside 60 seconds repeats the last result and makes no request", async () => {
  const h = harness(happy);
  const first = (await h.probe.run("/ES")).body as FuturesProbeResult;
  assert.equal(first.held, false);
  h.tick(20_000);
  const second = (await h.probe.run("/MES")).body as FuturesProbeResult;
  assert.equal(second.held, true);
  assert.equal(second.holdSecondsRemaining, 40);
  assert.equal(second.root, "/ES", "the held answer is the last run's, and says which root it was for");
  assert.deepEqual({ ...second, held: false, holdSecondsRemaining: 0 }, first);
  assert.equal(h.calls.length, 6);
  assert.equal(h.logs.length, 1);
  h.tick(FUTURES_PROBE_HOLD_MS);
  const third = (await h.probe.run("/ES")).body as FuturesProbeResult;
  assert.equal(third.held, false);
  assert.equal(h.calls.length, 12);
});

test("two runs at the same moment share one set of requests", async () => {
  const h = harness(happy);
  const [a, b] = await Promise.all([h.probe.run("/ES"), h.probe.run("/ES")]);
  assert.equal(h.calls.length, 6);
  assert.deepEqual([(a.body as FuturesProbeResult).held, (b.body as FuturesProbeResult).held], [false, true]);
});

test("the demo edition makes no request and reads no token", async () => {
  const h = harness(happy, { isDemo: () => true });
  const reply = await h.probe.run("/ES");
  assert.equal(reply.httpStatus, 200);
  const r = reply.body as FuturesProbeResult;
  assert.equal(r.ran, false);
  assert.match(r.note, /^Not run on the demo\./);
  assert.deepEqual(r.calls, []);
  assert.equal(h.calls.length, 0);
  assert.equal(h.tokenReads(), 0);
  assert.equal(h.logs.length, 0);
});

test("not connected: no request, and the next run is not held", async () => {
  let token: string | null = null;
  const h = harness(happy, { getToken: async () => token });
  const r = (await h.probe.run("/ES")).body as FuturesProbeResult;
  assert.equal(r.ran, false);
  assert.match(r.note, /not connected/);
  assert.equal(h.calls.length, 0);
  token = TOKEN;
  assert.equal(((await h.probe.run("/ES")).body as FuturesProbeResult).ran, true);
});

test("candle and quote summaries on their own", () => {
  assert.equal(summarizeCandles({}), null);
  assert.deepEqual(summarizeCandles({ candles: [] }), { count: 0, first: null, last: null, outsideRegularHours: false, outsideRegularHoursCount: 0, earliestClockEastern: null, latestClockEastern: null });
  const inside = summarizeCandles({ candles: [{ datetime: T_1555 }, { datetime: T_0930 }] })!;
  assert.equal(inside.outsideRegularHours, false);
  assert.equal(inside.first!.ms, T_0930);
  assert.equal(inside.last!.ms, T_1555);
  // 4:00 PM Eastern is outside: the regular session's last 5-minute bar starts at 3:55 PM.
  assert.equal(summarizeCandles({ candles: [{ datetime: Date.UTC(2026, 11, 11, 21, 0) }] })!.outsideRegularHours, true);
  const q = summarizeQuoteEntry("/ES", { quote: { lastPrice: 1, openPrice: 2, closeTime: 99, quoteTime: 0 } });
  assert.deepEqual(q.prices, { lastPrice: 1 });
  assert.equal(q.quoteTime, null);
});

test("the route is the one new line of wiring, sits under /api, and no screen or timer calls it", () => {
  const routes = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.equal(routes.split("futures-probe").length - 1, 1, "registered once");
  assert.match(routes, /app\.get\("\/api\/schwab\/futures-probe"/);
  const index = readFileSync(new URL("../../server/index.ts", import.meta.url), "utf8");
  assert.match(index, /app\.use\("\/api", makeAccessGate\(/, "every /api route is behind the access gate");
  assert.ok(index.indexOf('app.use("/api", makeAccessGate(') < index.indexOf("registerRoutes("), "the gate is mounted before the routes");
  assert.ok(!index.includes("futures-probe"), "no exemption and no timer in the server entry");
});
