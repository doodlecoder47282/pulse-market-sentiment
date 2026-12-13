// A root future (/ES) is read from Schwab's quotes answer whether it is keyed by the root or by the contract.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { futuresContractKey, futuresQuoteEntry, invalidSymbolsOf, isContractOf, isFutureRoot } from "../../server/schwabFutures";

test("root symbols and contract keys", () => {
  assert.ok(isFutureRoot("/ES") && isFutureRoot("/NQ") && isFutureRoot("/MES"));
  assert.ok(!isFutureRoot("SPY") && !isFutureRoot("$SPX") && !isFutureRoot("/ESZ26X"));
  assert.ok(isContractOf("/ES", "/ES") && isContractOf("/ES", "/ESZ26") && isContractOf("/NQ", "/NQH27"));
  assert.ok(!isContractOf("/ES", "/ESA26"), "A is not a month code");
  assert.ok(!isContractOf("/ES", "/ESZ2026") && !isContractOf("/ES", "/ESZ2"));
  assert.ok(!isContractOf("/M", "/MESZ26"), "a longer root is not a contract of a shorter one");
});

test("the entry is found under the root key or under one contract key", () => {
  const q = { assetMainType: "FUTURE", quote: { lastPrice: 7330.25 } };
  assert.deepEqual(futuresQuoteEntry({ "/ES": q }, "/ES"), { key: "/ES", entry: q });
  assert.deepEqual(futuresQuoteEntry({ "/ESZ26": q, SPY: {} }, "/ES"), { key: "/ESZ26", entry: q });
  assert.deepEqual(futuresQuoteEntry({ odd: { symbol: "/NQZ26", quote: {} } }, "/NQ")?.key, "odd");
});

test("no entry is chosen when there is none, when two contracts match, or for a non-future", () => {
  assert.equal(futuresQuoteEntry({ SPY: {}, errors: { invalidSymbols: ["/ES"] } }, "/ES"), null);
  assert.equal(futuresQuoteEntry({ "/ESZ26": {}, "/ESH27": {} }, "/ES"), null);
  assert.equal(futuresQuoteEntry({ "/NQZ26": {} }, "/ES"), null);
  assert.equal(futuresQuoteEntry({ SPY: {} }, "SPY"), null);
  assert.equal(futuresQuoteEntry(null, "/ES"), null);
});

test("Schwab's own list of unrecognised symbols is read, and absent means empty", () => {
  assert.deepEqual(invalidSymbolsOf({ errors: { invalidSymbols: ["/ES", 3] } }), ["/ES"]);
  assert.deepEqual(invalidSymbolsOf({ SPY: {} }), []);
  assert.deepEqual(invalidSymbolsOf(undefined), []);
});

test("the dated contract a root resolved to is read from the answer, never worked out", () => {
  // Keyed by the contract.
  assert.equal(futuresContractKey("/ES", "/ESZ26", { quote: {} }), "/ESZ26");
  // Keyed by the root, with the contract in the entry's own symbol or in the active-contract field.
  assert.equal(futuresContractKey("/ES", "/ES", { symbol: "/ESH27" }), "/ESH27");
  assert.equal(futuresContractKey("/ES", "/ES", { symbol: "/ES", quote: { futureActiveSymbol: "/ESZ26" } }), "/ESZ26");
  assert.equal(futuresContractKey("/ES", "/ES", { reference: { futureActiveSymbol: "/ESZ26" } }), "/ESZ26");
  // Nothing dated in the answer: null, not the root and not a guess.
  assert.equal(futuresContractKey("/ES", "/ES", { symbol: "/ES", quote: { lastPrice: 1 } }), null);
  assert.equal(futuresContractKey("/ES", "/ES", null), null);
  // Another root's contract, a bad month code and a non-future are not taken.
  assert.equal(futuresContractKey("/ES", "/ES", { symbol: "/NQZ26", quote: { futureActiveSymbol: "/ESA26" } }), null);
  assert.equal(futuresContractKey("/M", "/M", { symbol: "/MESZ26" }), null);
  assert.equal(futuresContractKey("SPY", "SPY", { symbol: "SPY" }), null);
});

test("the normalized quote carries the contract key for a root future only", () => {
  const src = readFileSync(new URL("../../server/schwab.ts", import.meta.url), "utf8");
  assert.match(src, /futuresContractKey\?: string \| null;/, "an optional field: no existing reader of the quote changes");
  assert.match(src, /\.\.\.\(isFutureRoot\(wireSym\) \? \{ futuresContractKey: futuresContractKey\(wireSym, fut\?\.key \?\? wireSym, q\) \} : \{\}\)/);
  // The level board, the only reader of a futures quote today, does not read the new field.
  const board = readFileSync(new URL("../../server/deskBoard.ts", import.meta.url), "utf8");
  assert.ok(!board.includes("futuresContractKey"));
});
