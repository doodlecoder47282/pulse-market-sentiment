// Unusual-activity clusters by company size: read from Schwab once a day, never typed in, never assumed. Each case is worked
// by hand from the rules in server/uoaScanner.ts.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { _resetUoaState, bucketOf, getUoaSnapshot, ingestContract, setSizeLookup, sizeNow } from "../../server/uoaScanner";
import { DAY_MS, parseCompanySize, proveUnit, RETRY_MS, SizeBook, type SizeResult } from "../../server/companySize";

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

/** The two very large companies as Schwab might send them: true shares and value divided by the given scales. */
const BIG = { AAPL: { price: 270, shares: 14_800_000_000 }, MSFT: { price: 490, shares: 7_430_000_000 } } as const;
const big = (symbol: "AAPL" | "MSFT", capIn: number, sharesIn: number) => ({ symbol, price: BIG[symbol].price as number, data: reply({ symbol, cap: (BIG[symbol].price * BIG[symbol].shares) / capIn, shares: BIG[symbol].shares / sharesIn }) });
const bigs = (capIn: number, sharesIn: number) => [big("AAPL", capIn, sharesIn), big("MSFT", capIn, sharesIn)];
const MILLIONS = proveUnit(bigs(1e6, 1)), DOLLARS = proveUnit(bigs(1, 1));

test("the unit is proved on two very large companies: value and shares scaled the same way is refused", () => {
  assert.deepEqual(MILLIONS, { ok: true, unit: 1e6 }); assert.deepEqual(DOLLARS, { ok: true, unit: 1 });
  // AAPL is 14.8 billion x $270 = $4.0 trillion. Both in millions it reads $4.0 million, both in thousands $4.0 billion.
  for (const both of [1e6, 1e3]) {
    const p = proveUnit(bigs(both, both));
    assert.equal(p.ok, false); assert.match((p as any).why, /AAPL does not read above \$500 billion/);
    // NVDA passes its own shares-times-price check in that same scale, and is still not read.
    const nvda = parseCompanySize("NVDA", reply({ cap: 4.6e12 / both, shares: 24.4e9 / both }), 190, T0, p);
    assert.equal(nvda.ok, false); assert.match((nvda as any).why, /not proved/);
  }
  assert.match((proveUnit([big("AAPL", 1, 1), big("MSFT", 1e3, 1e3)]) as any).why, /MSFT does not read above/, "each of the two, not one");
  assert.match((proveUnit([big("AAPL", 1, 1), big("MSFT", 1e6, 1)]) as any).why, /different units/);
  assert.match((proveUnit([big("AAPL", 1, 1)]) as any).why, /MSFT was not read/);
  // Exactly $500 billion is not above it.
  assert.equal(proveUnit([{ symbol: "AAPL", price: 100, data: reply({ symbol: "AAPL", cap: 500e9, shares: 5e9 }) }, big("MSFT", 1, 1)]).ok, false);
});

test("Schwab's reply: shares times price must point to the proved unit, and nothing is guessed", () => {
  const cap = (d: unknown, price: number | null = 190, proof = MILLIONS) => { const r = parseCompanySize("NVDA", d, price, T0, proof); return r.ok ? r.read.cap : r.why; };
  // 24.4 billion shares at $190 is $4.636 trillion: 4,600,000 fits as millions, 4.6e12 as dollars.
  assert.equal(cap(reply()), 4.6e12);
  assert.equal(cap(reply({ cap: 4.6e12 }), 190, DOLLARS), 4.6e12);
  assert.match(String(cap(reply({ cap: 4.6e12 }))), /not in the unit/);
  assert.match(String(cap(reply({ cap: 4_600 }))), /does not fit/);
  assert.match(String(cap(reply({ shares: 0 }))), /unit could not be checked/);
  assert.match(String(cap(reply(), null)), /unit could not be checked/);
  assert.match(String(cap(reply({ cap: 0 }))), /no market value/);
  assert.match(String(cap(reply({ symbol: "NVDL" }))), /no instrument/);
  assert.match(String(cap({})), /no instrument/);
  const fund = parseCompanySize("TLT", reply({ symbol: "TLT", assetType: "ETF" }), 90, T0, { ok: false, why: "x" });
  assert.ok(fund.ok && fund.read.kind === "fund" && fund.read.cap === null, "a fund needs no unit");
});

/** A Schwab that answers in the given scales, or fails with `reason`. */
function desk(o: { capIn?: number; sharesIn?: number; reason?: string | null } = {}, saved: Array<{ symbol: string } & any> = []) {
  const s = { capIn: 1e6, sharesIn: 1, reason: null as string | null, ...o }, calls: string[] = [], saves: string[] = [];
  const book = new SizeBook(async (sym) => {
    calls.push(sym);
    if (s.reason) return { data: null, reason: s.reason };
    return { data: sym === "AAPL" || sym === "MSFT" ? big(sym, s.capIn, s.sharesIn).data : reply({ symbol: sym, cap: 4.6e12 / s.capIn, shares: 24.4e9 / s.sharesIn }), reason: null };
  }, async (sym) => (BIG as any)[sym].price, { load: () => saved, save: (x) => { saves.push(x); } });
  return { s, calls, saves, book };
}

test("the proof is read once a day ahead of the first name; a good read stands a day, one name at a time", async () => {
  const d = desk();
  assert.deepEqual(await Promise.all([d.book.ask("NVDA", 190, T0), d.book.ask("AMD", 190, T0)]), [true, false], "never two at once");
  assert.deepEqual(d.calls, ["AAPL", "MSFT", "NVDA"]);
  await d.book.ask("AMD", 190, T0 + 1);
  assert.deepEqual(d.calls.slice(3), ["AMD"], "the proof is not read again the same day");
  assert.equal((d.book.get("NVDA") as any).read.cap, 4.6e12);
  assert.equal(await d.book.ask("NVDA", 190, T0 + DAY_MS - 1), false); assert.equal(await d.book.ask("NVDA", 190, T0 + DAY_MS), true);
  assert.deepEqual(d.saves, ["NVDA", "AMD", "NVDA"]);
  assert.equal(await d.book.ask("TSLA", null, T0), false, "no price, no read: its unit could not be checked");
});

test("any failed read is tried again after 30 minutes, not a day", async () => {
  for (const reason of ["HTTP 500", "self-throttle (100 requests/min)", "Schwab not connected"]) {
    const d = desk({ reason });
    assert.equal(await d.book.ask("NVDA", 190, T0), true);
    assert.deepEqual(d.book.get("NVDA"), { ok: false, why: reason });
    assert.equal(await d.book.ask("NVDA", 190, T0 + RETRY_MS - 1), false);
    d.s.reason = null;
    assert.equal(await d.book.ask("NVDA", 190, T0 + RETRY_MS), true);
    assert.equal(d.book.get("NVDA").ok, true, `${reason}: read on the second try`);
  }
});

test("scaled the same way, live: nothing is read or saved, and a size saved earlier no longer stands", async () => {
  const old = { symbol: "TSLA", kind: "company", cap: 1.4e12, readAtMs: T0 - 1000 };
  for (const both of [1e6, 1e3]) {
    const d = desk({ capIn: both, sharesIn: both }, [old, { symbol: "TLT", kind: "fund", cap: null, readAtMs: T0 }]);
    assert.equal(d.book.get("TSLA").ok, true);
    await d.book.ask("NVDA", 190, T0);
    assert.match((d.book.get("NVDA") as any).why, /not proved/); assert.deepEqual(d.saves, []);
    assert.match((d.book.get("TSLA") as any).why, /not proved/); assert.equal(d.book.get("TLT").ok, true);
    d.s.capIn = 1e6; d.s.sharesIn = 1;
    await d.book.ask("NVDA", 190, T0 + RETRY_MS);
    assert.equal((d.book.get("NVDA") as any).read.cap, 4.6e12, "proved again half an hour later"); assert.equal(d.book.get("TSLA").ok, true);
  }
});

test("index names are never asked for, and a restart does not ask again the same day", async () => {
  const d = desk({}, [{ symbol: "NVDA", kind: "company", cap: 4.6e12, readAtMs: T0 }]);
  for (const s of ["SPY", "SPX", "$SPX", "QQQ", "VIX", "$DJX"]) assert.equal(await d.book.ask(s, 600, T0), false, s);
  assert.equal(await d.book.ask("NVDA", 190, T0 + 1000), false); assert.deepEqual(d.calls, []);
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

test("the row, its note and the alert say it", () => {
  const ui = read("client/src/components/WhaleFlowPanel.tsx");
  assert.match(ui, /cluster\?\.flag === "depends_on_size" \? <QuietTag testId="look-size">flag depends on company size/);
  assert.match(ui, /cluster\?\.flag === "flagged_size_not_read" \? <QuietTag testId="look-size">company size not read/);
  assert.match(ui, /uoa-reason-\$\{cl\.key\}`\}>\{cl\.reason\}/, "the opened row gives the scanner's note, with the size and its date");
  assert.match(read("server/discordUoaCard.ts"), /: "company size not read"/);
  assert.match(read("server/flowAlertEngine.ts"), /askCompanySize\(symbol, flow\.spot \?\? null, now\)/);
});
