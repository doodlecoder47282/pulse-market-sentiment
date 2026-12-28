// Unusual-activity clusters: company size is not read, so no size is typed in and none is assumed. Each case is worked by hand
// from the rules in server/uoaScanner.ts.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { _resetUoaState, clusterToPublic, getUoaSnapshot, ingestContract, qualifiesForUoa, sizeBasisOf } from "../../server/uoaScanner";

/** A contract at $5.00: `volume` contracts are volume x 500 dollars. */
const c = (volume: number, x: Record<string, unknown> = {}) => ({ occ: "X", type: "C", strike: 100, expiration: "2027-01-15", dte: 18, volume, openInterest: 100, volOiRatio: volume / 100, isNewStrike: false, notional: volume * 500, tag: "ABOVE_ASK", sentiment: "BULLISH", delta: 0.4, iv: 50, bid: 4.9, ask: 5.1, mid: 5, ...x }) as any;
/** Feeds cumulative volumes and returns the last cluster and which reads fired. */
function run(symbol: string, vols: number[], x: Record<string, unknown> = {}) {
  _resetUoaState();
  const fired = vols.map((v) => ingestContract(c(v, x), symbol, 98).fired);
  const list = Object.values(getUoaSnapshot().byTicker).flat();
  return { fired, cl: list[0] };
}

test("no market value is typed in, and a company nobody listed is not called mid-size", () => {
  const src = readFileSync(new URL("../../server/uoaScanner.ts", import.meta.url), "utf8");
  assert.doesNotMatch(src, /\d(_\d{3})?e(9|15|6)\s*[,}]|MARKET_CAP|return "MID"/);
  for (const s of ["NVDA", "AAPL", "ZZZZ"]) assert.equal(sizeBasisOf(s), "not_read", s);
  for (const s of ["SPY", "$SPX", "qqq"]) assert.equal(sizeBasisOf(s), "index", s);
});

test("a cluster that passes at every size fires, on the print that settles it", () => {
  // Prints of 3,000 contracts: $1.5M each, over 25x. By size: MEGA needs 2 prints and $5M (4 prints, $6M); MICRO needs 4 prints.
  const { fired, cl } = run("NVDA", [3_000, 6_000, 9_000, 12_000, 15_000]);
  assert.deepEqual(fired, [false, false, false, true, false]);
  assert.equal(cl.flag, "flagged");
  assert.equal(cl.sizeNote, "Company size not read. The flag stands at every size.");
});

test("a cluster that passes at some sizes only is listed with them and never fires", () => {
  // Three prints of 600 contracts: $300K each, $900K in all. The first read's ratio is 6x; the open interest of 20 makes them 30x and up.
  const { fired, cl } = run("ZZZZ", [600, 1_200, 1_800], { openInterest: 20, volOiRatio: 30 });
  assert.deepEqual(fired, [false, false, false]);
  // MEGA: $300K is under its $500K print. LARGE: 3 prints but $900K under $2M. MID: 3 prints, $900K over $750K: yes.
  // SMALL: 3 prints, over $250K: yes. MICRO: 3 of 4 prints: no.
  assert.deepEqual(cl.sizes.map((s) => [s.bucket, s.hits, s.premium, s.flagged]), [["MEGA", 0, 0, false], ["LARGE", 3, 900_000, false], ["MID", 3, 900_000, true], ["SMALL", 3, 900_000, true], ["MICRO", 3, 900_000, false]]);
  assert.equal(cl.flag, "depends_on_size");
  assert.equal(cl.fired, false);
  assert.equal(cl.sizeNote, "Company size not read. This would be flagged for a mid or small size company, and not for a mega, large or micro size one.");
});

test("an index product has one rule and no size to ask for", () => {
  const { fired, cl } = run("SPY", [6_000, 12_000]);
  assert.deepEqual(fired, [false, true], "$3M then $3M: two prints and $6M pass the $5M rule");
  assert.equal(cl.sizeNote, "Index product: it has one rule, so no company size is needed.");
  assert.equal(qualifiesForUoa(c(600, { volOiRatio: 30 }), "SPY").ok, false, "$300K is under the index rule's $500K print");
  assert.deepEqual(qualifiesForUoa(c(600, { volOiRatio: 30 }), "ZZZZ").sizes, ["LARGE", "MID", "SMALL", "MICRO"]);
  _resetUoaState();
});

test("the row and the alert say size not read; the word tier is gone from both", () => {
  const ui = readFileSync(new URL("../../client/src/components/WhaleFlowPanel.tsx", import.meta.url), "utf8");
  assert.match(ui, /cl\.sizeBasis === "index" \? "index" : "size not read"/);
  assert.match(ui, /flag depends on size/);
  assert.doesNotMatch(ui, /cl\.bucket|cap-tiered/);
  assert.match(readFileSync(new URL("../../server/discordUoaCard.ts", import.meta.url), "utf8"), /company size not read; flagged at every size/);
  assert.equal(typeof clusterToPublic, "function");
});
