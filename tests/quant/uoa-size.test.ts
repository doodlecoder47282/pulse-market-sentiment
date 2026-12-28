// Unusual-activity clusters by company size: read from Schwab once a day, never typed in, never assumed. Each case is worked
// by hand from the rules in server/uoaScanner.ts.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { _resetUoaState, bucketOf, getUoaSnapshot, ingestContract, setSizeLookup, sizeNow } from "../../server/uoaScanner";
import { DAY_MS, parseCompanySize, RETRY_MS, SizeBook, type SizeResult } from "../../server/companySize";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const T0 = Date.parse("2026-12-28T15:00:00Z");
/** A contract at $5.00: `volume` contracts are volume x 500 dollars. */
const c = (volume: number, x: Record<string, unknown> = {}) => ({ occ: "X", type: "C", strike: 100, expiration: "2027-01-15", dte: 18, volume, openInterest: 100, volOiRatio: volume / 100, isNewStrike: false, notional: volume * 500, tag: "ABOVE_ASK", sentiment: "BULLISH", delta: 0.4, iv: 50, bid: 4.9, ask: 5.1, mid: 5, ...x }) as any;
function run(symbol: string, vols: number[], x: Record<string, unknown> = {}, size?: SizeResult) {
  _resetUoaState();
  if (size) setSizeLookup(() => size);
  const fired = vols.map((v) => ingestContract(c(v, x), symbol, 98).fired);
  const cl = Object.values(getUoaSnapshot().byTicker).flat()[0];
  return { fired, cl };
}
const company = (cap: number): SizeResult => ({ ok: true, read: { kind: "company", cap, readAtMs: T0 } });

/** Schwab's reply for projection=fundamental: the figures sit under each instrument's `fundamental`. */
const reply = (o: { symbol?: string; assetType?: string; cap?: unknown; shares?: unknown } = {}) => ({ instruments: [{ cusip: "67066G104", symbol: o.symbol ?? "NVDA", description: "NVIDIA CORP", exchange: "NASDAQ", assetType: o.assetType ?? "EQUITY", fundamental: { symbol: o.symbol ?? "NVDA", high52: 212, low52: 86, marketCap: "cap" in o ? o.cap : 4_600_000, sharesOutstanding: "shares" in o ? o.shares : 24_400_000_000, marketCapFloat: 0 } }] });

test("Schwab's reply: the unit of the market value is settled by shares times price, and nothing is guessed", () => {
  const cap = (d: unknown, price: number | null = 190) => { const r = parseCompanySize("NVDA", d, price, T0); return r.ok ? r.read.cap : r.why; };
  // 24.4 billion shares at $190 is $4.636 trillion: 4,600,000 fits as millions, 4.6e12 as dollars.
  assert.equal(cap(reply()), 4.6e12);
  assert.equal(cap(reply({ cap: 4.6e12 })), 4.6e12);
  assert.match(String(cap(reply({ cap: 4_600 }))), /does not fit/);
  assert.match(String(cap(reply({ shares: 0 }))), /unit could not be checked/);
  assert.match(String(cap(reply(), null)), /unit could not be checked/);
  assert.match(String(cap(reply({ cap: 0 }))), /no market value/);
  assert.match(String(cap(reply({ symbol: "NVDL" }))), /no instrument/);
  assert.match(String(cap({})), /no instrument/);
  const fund = parseCompanySize("TLT", reply({ symbol: "TLT", assetType: "ETF" }), 90, T0);
  assert.ok(fund.ok && fund.read.kind === "fund" && fund.read.cap === null);
});

test("one read a name a day, one at a time; a read the request limit stopped is tried again in half an hour", async () => {
  let calls = 0, reason: string | null = null;
  const saved: string[] = [];
  const book = new SizeBook(async (s) => { calls++; return reason ? { data: null, reason } : { data: reply({ symbol: s }), reason: null }; }, { load: () => [], save: (s) => { saved.push(s); } });
  assert.deepEqual(await Promise.all([book.ask("NVDA", 190, T0), book.ask("AMD", 190, T0)]), [true, false], "never two at once");
  assert.equal(await book.ask("NVDA", 190, T0 + DAY_MS - 1), false); assert.equal(await book.ask("NVDA", 190, T0 + DAY_MS), true);
  assert.equal(calls, 2); assert.deepEqual(saved, ["NVDA", "NVDA"]);
  assert.equal(await book.ask("AMD", null, T0), false, "no price, no read: its unit could not be checked");
  reason = "self-throttle (100 requests/min)";
  await book.ask("AMD", 190, T0);
  assert.equal(await book.ask("AMD", 190, T0 + RETRY_MS - 1), false); assert.equal(await book.ask("AMD", 190, T0 + RETRY_MS), true);
  reason = "HTTP 500";
  await book.ask("TSLA", 190, T0);
  assert.equal(await book.ask("TSLA", 190, T0 + RETRY_MS), false, "a request that was made counts for the day");
  assert.deepEqual(book.get("TSLA"), { ok: false, why: "HTTP 500" });
  const again = new SizeBook(async () => { calls++; return { data: null, reason: null }; }, { load: () => [{ symbol: "NVDA", kind: "company", cap: 4.6e12, readAtMs: T0 }], save() {} });
  const before = calls; assert.equal(await again.ask("NVDA", 190, T0 + 1000), false); assert.equal(calls, before, "a restart does not ask again the same day");
  assert.match(read("server/companySizeLive.ts"), /schwabFetchMeta\("marketdata\/v1\/instruments", \{ symbol, projection: "fundamental" \}\)/);
});

test("no size is typed in; the lines between sizes are the rules' own", () => {
  const src = read("server/uoaScanner.ts");
  assert.doesNotMatch(src, /[A-Z]{2,5}: \d[\d_]*e9|MARKET_CAP|return "MID"/);
  assert.deepEqual([500e9, 499e9, 50e9, 5e9, 500e6, 499e6].map(bucketOf), ["MEGA", "LARGE", "LARGE", "MID", "SMALL", "MICRO"]);
  _resetUoaState();
  assert.equal(sizeNow("NVDA").basis, "not_read"); assert.equal(sizeNow("$SPX").basis, "index");
});

test("size not read: NVDA prints of $40M to $60M still fire, labelled", () => {
  // 80,000 contracts at $5 is $40M, then 120,000 more is $60M: two prints, $100M, 15x and more of an open interest of 5,000.
  const { fired, cl } = run("NVDA", [80_000, 200_000], { openInterest: 5_000, volOiRatio: 16 });
  assert.deepEqual(fired, [false, true]);
  assert.equal(cl.flag, "flagged_size_not_read"); assert.equal(cl.fired, true);
  assert.match(cl.sizeNote, /^Company size not read: not asked for yet\. It passes the mega-cap rule/);
});

test("size not read: a cluster that passes only smaller sizes' rules is listed as depending on size and does not fire", () => {
  // Three prints of $300K, $900K in all, 30x. MEGA: under its $500K print. LARGE: under $2M. MID and SMALL: yes. MICRO: 3 of 4 prints.
  const { fired, cl } = run("ZZZZ", [600, 1_200, 1_800], { openInterest: 20, volOiRatio: 30 });
  assert.deepEqual(fired, [false, false, false]);
  assert.deepEqual(cl.sizes.map((s) => [s.bucket, s.hits, s.flagged]), [["MEGA", 0, false], ["LARGE", 3, false], ["MID", 3, true], ["SMALL", 3, true], ["MICRO", 3, false]]);
  assert.equal(cl.flag, "depends_on_size");
  assert.match(cl.sizeNote, /flagged for a mid or small size company, and not for a mega, large or micro size one\.$/);
});

test("size read: one rule decides, and the note gives the size and its date", () => {
  const mid = run("ZZZZ", [600, 1_200, 1_800], { openInterest: 20, volOiRatio: 30 }, company(12e9));
  assert.deepEqual(mid.fired, [false, false, true]);
  assert.equal(mid.cl.flag, "flagged"); assert.equal(mid.cl.sizeNote, "Mid cap, $12.0 billion (Schwab, read Dec 28, 2026).");
  assert.deepEqual(run("ZZZZ", [600, 1_200, 1_800], { openInterest: 20, volOiRatio: 30 }, company(80e9)).fired, [false, false, false], "a large company needs $2M");
  const fund = run("TLT", [6_000, 12_000], {}, { ok: true, read: { kind: "fund", cap: null, readAtMs: T0 } });
  assert.deepEqual(fund.fired, [false, true], "a fund uses the largest thresholds: $3M and $3M pass $5M");
  assert.deepEqual(run("SPY", [6_000, 12_000]).fired, [false, true]);
  _resetUoaState();
});

test("the row, the ticker's header and the alert say it", () => {
  const ui = read("client/src/components/WhaleFlowPanel.tsx");
  assert.match(ui, /"company size not read"/);
  assert.match(ui, /data-testid=\{`uoa-ticker-depends-\$\{ticker\}`\}/);
  assert.match(ui, /c => !c\.fired && c\.flag === "depends_on_size"/);
  assert.match(read("server/discordUoaCard.ts"), /: "company size not read"/);
  assert.match(read("server/flowAlertEngine.ts"), /askCompanySize\(symbol, flow\.spot \?\? null, now\)/);
});
