// How the Chart tab's direction call is shown (owner, 2026-12-07): shared/tickerLean.ts leanDisplay.
// Review the same day: the strong look and badge only on a live, fresh read with at least 8 inputs read.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { leanCacheAgeWorstMs, leanDisplay, leanLive, leanPlain, leanSession, leanShareHead, LEAN_LATENCY_ALLOWANCE_MS, LEAN_LIVE_MAX_AGE_MS, LEAN_PRICE_FETCH_MAX_MS, LEAN_REFETCH_LIVE_MS, LEAN_SERVER_CACHE_MS, LEAN_POSTER_MIN_READ, LEAN_STRONG_DEFINITION, type Lean, type LeanWhen } from "../../shared/tickerLean";
import { etFullLabel } from "../../shared/etTime";

const lean = (o: Partial<Lean>): Lean => ({ score: 50, direction: "none", grade: null, agreement: null, votes: [], read: 11, total: 12, headline: "", note: "", ...o });
const at = (iso: string) => Date.parse(iso);
// Monday, December 7, 2026, 10:30 AM Eastern (EST is UTC-5); the price read a minute before.
const NOW = at("2026-12-07T15:30:00Z");
const LIVE: LeanWhen = { priceTimeMs: NOW - 60_000, nowMs: NOW };
const strongDown = lean({ score: 18, direction: "down", grade: "A", agreement: 0.82 });

test("the full Eastern date and time of a read", () => {
  assert.equal(etFullLabel(at("2026-12-07T20:59:00Z")), "3:59 PM Eastern, Monday, December 7, 2026");
  assert.equal(etFullLabel(at("2026-07-06T13:31:00Z")), "9:31 AM Eastern, Monday, July 6, 2026", "summer time is UTC-4");
  assert.equal(etFullLabel(null), "");
});

test("a strong grade A lean on a live read is the only one that gets the headline look and the badge", () => {
  assert.deepEqual(leanDisplay(strongDown, "NVDA", LIVE), {
    tier: "strong", poster: "NVDA leans down", badge: "Strong lean down · grade A", counts: "82% of the read weight agrees; 11 of 12 inputs read",
    live: true, readAt: "Read at 10:29 AM Eastern, Monday, December 7, 2026", stale: null, held: null, thin: null,
  });
  assert.equal(leanDisplay(lean({ score: 80, direction: "up", grade: "A", agreement: 0.9 }), "SPY", LIVE).badge, "Strong lean up · grade A");
  // Strong score, grade B (or A held to B by the volatility rule): not the headline look.
  assert.equal(leanDisplay(lean({ score: 18, direction: "down", grade: "B", agreement: 0.6 }), "NVDA", LIVE).tier, "moderate");
  // Grade A but only a clear lean (29 points from the middle): not the headline look.
  assert.equal(leanDisplay(lean({ score: 21, direction: "down", grade: "A", agreement: 0.8 }), "NVDA", LIVE).tier, "moderate");
  assert.equal(leanDisplay(lean({ score: 20, direction: "down", grade: "A", agreement: 0.8 }), "NVDA", LIVE).tier, "strong", "30 points is strong, as in leanPlain");
  assert.equal(leanDisplay(lean({ score: 62, direction: "up", grade: "C", agreement: 0.5 }), "QQQ", LIVE).badge, null);
});

test("weekend: the last session's call is moderate, in the past, with the read's full date and time", () => {
  const sat = at("2026-12-12T15:00:00Z"), fridayClose = at("2026-12-11T20:59:00Z");
  const w: LeanWhen = { priceTimeMs: fridayClose, nowMs: sat };
  assert.equal(leanSession(sat), "no session today");
  const d = leanDisplay(strongDown, "NVDA", w);
  assert.equal(d.tier, "moderate"); assert.equal(d.badge, null); assert.equal(d.live, false);
  assert.equal(d.poster, "NVDA leaned down");
  assert.equal(d.readAt, "Read at 3:59 PM Eastern, Friday, December 11, 2026");
  assert.match(d.stale!, /^The market is closed today, so this is the call from the last session's price, not a live read\.$/);
  const p = leanPlain(strongDown, "NVDA", d.live).sentence;
  assert.equal(p, "At the last read, NVDA leaned down: a strong lean (18 of 100, where 50 is the middle).");
  assert.ok(!/right now/.test(p));
  // A market holiday on a weekday reads the same way.
  assert.equal(leanSession(at("2026-12-25T16:00:00Z")), "no session today");
  assert.equal(leanDisplay(strongDown, "NVDA", { priceTimeMs: at("2026-12-24T17:59:00Z"), nowMs: at("2026-12-25T16:00:00Z") }).badge, null);
});

test("after the close and before the open: not live, even a minute after the last price", () => {
  const close = at("2026-12-07T20:59:00Z");
  const after = leanDisplay(strongDown, "NVDA", { priceTimeMs: close, nowMs: at("2026-12-07T21:00:30Z") });
  assert.equal(leanSession(at("2026-12-07T21:00:30Z")), "after the close");
  assert.equal(after.tier, "moderate"); assert.equal(after.badge, null);
  assert.equal(after.readAt, "Read at 3:59 PM Eastern, Monday, December 7, 2026");
  assert.match(after.stale!, /session has closed/);
  const before = leanDisplay(strongDown, "NVDA", { priceTimeMs: close, nowMs: at("2026-12-08T14:00:00Z") });
  assert.equal(leanSession(at("2026-12-08T14:00:00Z")), "before the open");
  assert.equal(before.tier, "moderate"); assert.match(before.stale!, /has not opened/);
  // Open, but the price is still the last session's.
  const opened = leanDisplay(strongDown, "NVDA", { priceTimeMs: close, nowMs: at("2026-12-08T14:31:00Z") });
  assert.equal(opened.tier, "moderate"); assert.match(opened.stale!, /from before today's session opened/);
});

test("mid-session, a stalled quote drops the strong look past 2 minutes and says how old it is", () => {
  assert.equal(LEAN_LIVE_MAX_AGE_MS, 120_000);
  assert.equal(leanDisplay(strongDown, "NVDA", { priceTimeMs: NOW - 120_000, nowMs: NOW }).tier, "strong", "2 minutes is still live");
  const s = leanDisplay(strongDown, "NVDA", { priceTimeMs: NOW - 121_000, nowMs: NOW });
  assert.equal(s.tier, "moderate"); assert.equal(s.badge, null);
  assert.match(s.stale!, /more than 2 minutes old \(a live read is 2 minutes or less, a hand-set limit\)/);
  assert.match(leanDisplay(strongDown, "NVDA", { priceTimeMs: NOW - 5.5 * 60_000, nowMs: NOW }).stale!, /more than 5 minutes old/);
  assert.match(leanDisplay(strongDown, "NVDA", { priceTimeMs: at("2026-12-07T14:31:00Z"), nowMs: at("2026-12-07T17:00:00Z") }).stale!, /more than 2 hours old/);
  const none = leanDisplay(strongDown, "NVDA", { priceTimeMs: null, nowMs: NOW });
  assert.equal(none.tier, "moderate"); assert.equal(none.readAt, null); assert.match(none.stale!, /time of the price behind the call is not known/);
});

test("a failed later request: the earlier call is held, says so with its time, and is not live", () => {
  const w: LeanWhen = { ...LIVE, heldFromMs: NOW - 30_000 };
  const d = leanDisplay(strongDown, "NVDA", w);
  assert.equal(leanLive(w), false);
  assert.equal(d.tier, "moderate"); assert.equal(d.badge, null); assert.equal(d.poster, "NVDA leaned down");
  assert.equal(d.held, "Held from an earlier fetch at 10:29 AM Eastern, Monday, December 7, 2026: the latest request for the call failed, so this is not a live read.");
  // Held at the weekend: both are said.
  const wk = leanDisplay(strongDown, "NVDA", { priceTimeMs: at("2026-12-11T20:59:00Z"), nowMs: at("2026-12-12T15:00:00Z"), heldFromMs: at("2026-12-12T14:55:00Z") });
  assert.match(wk.stale!, /market is closed today/); assert.match(wk.held!, /9:55 AM Eastern, Saturday, December 12, 2026/);
});

test(`too few inputs read for the strong look (under ${LEAN_POSTER_MIN_READ} of 12): moderate, with the count`, () => {
  assert.equal(LEAN_POSTER_MIN_READ, 8);
  const thin = leanDisplay(lean({ score: 18, direction: "down", grade: "A", agreement: 0.9, read: 4 }), "NVDA", LIVE);
  assert.equal(thin.tier, "moderate"); assert.equal(thin.badge, null);
  assert.equal(thin.thin, "Only 4 of 12 inputs were read; the strong look needs at least 8 (a hand-set minimum).");
  assert.equal(thin.counts, "90% of the read weight agrees; 4 of 12 inputs read");
  assert.equal(leanDisplay(lean({ score: 18, direction: "down", grade: "A", agreement: 0.9, read: 8 }), "NVDA", LIVE).tier, "strong");
  assert.equal(leanDisplay(lean({ score: 18, direction: "down", grade: "A", agreement: 0.9, read: 7 }), "NVDA", LIVE).tier, "moderate");
});

test("the tap definition says what the strong look needs and which numbers are hand-set", () => {
  for (const re of [/30 points or more from 50/, /grade A/, /at least 8 of the 12 voting inputs read/, /no more than 2 minutes old/, /hand-set, not fitted to data/, /a score from stated rules, not a probability/]) assert.match(LEAN_STRONG_DEFINITION, re);
});

test("no lean and too few inputs are quiet, the counts are always given, and no word says buy or sell", () => {
  const a = leanDisplay(lean({ score: 52 }), "SPY", LIVE);
  assert.equal(a.tier, "quiet"); assert.equal(a.poster, "No lean"); assert.equal(a.counts, "11 of 12 inputs read");
  const b = leanDisplay(lean({ read: 3 }), "SPY", LIVE);
  assert.equal(b.tier, "quiet"); assert.equal(b.poster, "No call: too few inputs"); assert.equal(b.counts, "3 of 12 inputs read");
  assert.equal(leanPlain(lean({ read: 3 }), "SPY", false).sentence, "No call on SPY at the last read: too few inputs could be read.");
  const wk: LeanWhen = { priceTimeMs: at("2026-12-11T20:59:00Z"), nowMs: at("2026-12-12T15:00:00Z"), heldFromMs: at("2026-12-12T14:55:00Z") };
  for (const d of [leanDisplay(strongDown, "NVDA", LIVE), leanDisplay(lean({}), "SPY", LIVE), leanDisplay(strongDown, "NVDA", wk), leanDisplay(lean({ score: 18, direction: "down", grade: "A", read: 4 }), "NVDA", LIVE)]) {
    const all = [d.poster, d.badge, d.counts, d.readAt, d.stale, d.held, d.thin].filter(Boolean).join(" ");
    assert.ok(!/\b(buy|sell|take|probab|chance|odds)\b/i.test(all), all);
    assert.ok(!/\b\d{1,2}:\d{2}\b(?! [AP]M)/.test(all), "clock times as 3:59 PM");
  }
});

test("the card draws the three looks, passes the read time, and keeps its wording", () => {
  const card = readFileSync(new URL("../../client/src/components/TickerReadCard.tsx", import.meta.url), "utf8");
  assert.match(card, /data-testid="ticker-lean-poster" data-tier=\{show\.tier\}/);
  assert.match(card, /bc-poster \$\{strong \? `text-\[2\.5rem\] sm:text-5xl \$\{ink\}` : "text-2xl text-foreground"\}/, "poster capitals; large and in the lean's colour only when strong");
  assert.match(card, /data-testid="ticker-lean-counts">\{show\.counts\}/, "the counts are visible, not screen-reader only");
  assert.match(card, /a score from stated rules, not a probability/);
  assert.match(card, /strong \? "h-3\.5" : quiet \? "h-1\.5" : "h-2"/, "the 0 to 100 bar is heavier for a strong lean and thinner for none");
  assert.match(card, /data-testid="ticker-lean-plain">\{plain\.sentence\}/);
  assert.match(card, /const show = leanDisplay\(lean, name, when\);\n[^\n]*\n  const plain = leanPlain\(lean, name, show\.live\);/, "\"right now\" only on a live read");
  // The request is shared with the outlook card, so both draw one call (useTickerLean.ts, R-C18).
  assert.match(card, /const \{ lean, leanWhen \} = useTickerLean\(symbol, now\);/);
  const call = readFileSync(new URL("../../client/src/components/useTickerLean.ts", import.meta.url), "utf8");
  assert.match(call, /priceTimeMs: number \| null; lean: Lean \| null/, "the client reads the response's price time");
  assert.match(call, /heldFromMs: lean\.data && lean\.isError \? lean\.dataUpdatedAt : null/, "a failed later request is shown as held, with the earlier answer's time");
  assert.match(card, /data-testid="ticker-lean-when"/);
  assert.match(card, /data-testid="ticker-lean-thin"/);
  assert.match(card, /\{LEAN_STRONG_DEFINITION\}/);
  assert.match(card, /when=\{leanWhen\}/);
  assert.match(card, /const live = leanLive\(\{ \.\.\.leanWhen, nowMs: Date\.now\(\) \}\);\n    (?:\/\/[^\n]*\n    )?const pl = L && leanMade\(L\) \? leanPlain\(L, name, live\)/, "the shared picture follows the same rule, and pictures no call when none was made");
  assert.match(card, /const made = leanMade\(lean\);/);
  assert.match(card, /\{made && <div className="mt-4" role="img" aria-label=\{`Score/, "too few inputs: no dial at 50, which would read as a flat market");
});

// Review, 2026-12-07: two stacked 60-second caches (the call and the ticker context it read) let a call arrive with a
// price about 2 minutes old, so the strong look dropped every minute with nothing stalled. Second review: the sum
// must allow for the build and the answer's time too. Our own caching and fetching must leave room inside the limit.
test("our caching and fetching can never push a healthy session's price past the live limit", () => {
  assert.equal(leanCacheAgeWorstMs(), LEAN_PRICE_FETCH_MAX_MS + LEAN_SERVER_CACHE_MS + LEAN_REFETCH_LIVE_MS + LEAN_LATENCY_ALLOWANCE_MS);
  assert.equal(leanCacheAgeWorstMs(), 115_000);
  assert.ok(leanCacheAgeWorstMs() < LEAN_LIVE_MAX_AGE_MS, `${leanCacheAgeWorstMs()} ms against a ${LEAN_LIVE_MAX_AGE_MS} ms limit`);
  assert.ok(LEAN_LATENCY_ALLOWANCE_MS >= 15_000 + 15_000, "the allowance covers a full wait for a budget slot (15 s) and 15 s more");
  // The worst case, walked through: a quote fetched 20 s before the build, the build and the answer, the call held
  // 20 s after its build, the card's 45 s: still live just before the next answer lands.
  const quoteAt = NOW - leanCacheAgeWorstMs() + 1;
  assert.equal(leanLive({ priceTimeMs: quoteAt, nowMs: NOW }), true);
  const card = readFileSync(new URL("../../client/src/components/useTickerLean.ts", import.meta.url), "utf8");
  assert.match(card, /isRegularSessionOpen\(now\) \? LEAN_REFETCH_LIVE_MS : 5 \* 60_000, \(d\) => d\?\.state === "ok"\), refetchOnWindowFocus: true,/, "the card asks every LEAN_REFETCH_LIVE_MS in the session, and at once when its tab comes back");
  const server = readFileSync(new URL("../../server/tickerLean.ts", import.meta.url), "utf8");
  assert.match(server, /const TTL_MS = LEAN_SERVER_CACHE_MS;/, "the server holds a call LEAN_SERVER_CACHE_MS");
  assert.match(server, /_cache\.set\(key, \{ ts: nowMs \+ \(Date\.now\(\) - builtFrom\), body \}\);/, "counted from the end of the build");
  assert.match(server, /buildTickerContext\(key, nowMs, \{ priceMaxAgeMs: LEAN_PRICE_FETCH_MAX_MS \}\)/, "the call is built on a fresh quote");
  const ctx = readFileSync(new URL("../../server/tickerContext.ts", import.meta.url), "utf8");
  assert.match(ctx, /maxAge == null \|\| nowMs - hit\.priceReadMs <= maxAge/, "a held context is reused only when its quote is fresh enough");
  assert.match(ctx, /getQuotes\([^;]*maxAge != null \? \{ maxAgeMs: maxAge \} : undefined\)/, "and a rebuilt one asks for a quote no older than that");
  const schwab = readFileSync(new URL("../../server/schwab.ts", import.meta.url), "utf8");
  assert.match(schwab, /hit\.expiresAt > Date\.now\(\) && \(opts\?\.maxAgeMs == null \|\| Date\.now\(\) - hit\.fetchedAt <= opts\.maxAgeMs\)/, "the quote cache honours the caller's age limit");
});

test("the shared picture is headed by the call's own price and full read time, live or not", () => {
  const T = at("2026-12-11T20:59:00Z");
  assert.equal(etFullLabel(T), "3:59 PM Eastern, Friday, December 11, 2026");
  // Live, the card's price the same as the call's: no note.
  assert.deepEqual(leanShareHead({ callSpot: 182.4, callTimeMs: T, cardSpot: 182.4, cardTimeMs: T, afterHours: false }),
    { price: 182.4, readLabel: "3:59 PM Eastern, Friday, December 11, 2026", priceNote: null });
  // Out of hours: the head is the call's price; the note says which price the levels are measured from, in full sentences.
  const ah = leanShareHead({ callSpot: 182.4, callTimeMs: T, cardSpot: 181.1, cardTimeMs: at("2026-12-11T23:10:00Z"), afterHours: true });
  assert.equal(ah.price, 182.4);
  assert.equal(ah.readLabel, "3:59 PM Eastern, Friday, December 11, 2026");
  assert.equal(ah.priceNote, "This is the price the call was built on. The levels below are measured from the latest trade outside regular hours, 181.10, read at 6:10 PM Eastern, Friday, December 11, 2026.");
  // No price time from the feed: said, never the card's time beside the call.
  assert.equal(leanShareHead({ callSpot: 182.4, callTimeMs: null, cardSpot: 182.4, cardTimeMs: T, afterHours: false }).readLabel, "time not known");
  // No call: the card's price and time, as before.
  assert.deepEqual(leanShareHead({ callSpot: null, callTimeMs: null, cardSpot: 181.1, cardTimeMs: T, afterHours: true }),
    { price: 181.1, readLabel: "Dec 11, 3:59 PM ET", priceNote: "The price is the latest trade outside regular hours" });
  const card = readFileSync(new URL("../../client/src/components/TickerReadCard.tsx", import.meta.url), "utf8");
  assert.match(card, /const head = leanShareHead\(\{ callSpot: L \? lean\.data\?\.spot \?\? null : null, callTimeMs: lean\.data\?\.priceTimeMs \?\? null, cardSpot: spot,/);
  assert.match(card, /lg:min-h-\[24px\]">What the large headline needs<\/summary>/, "24 px tap targets on wide screens too");
  assert.match(card, /lg:min-h-\[24px\]">Every input \(/);
});
