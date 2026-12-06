import { test } from "node:test";
import assert from "node:assert/strict";
import { quoteTag } from "../../shared/flowTag";

const tag = (l: number, b: number, a: number) => quoteTag(l, b, a).tag;

test("on a one-cent-wide market a trade at the bid is at the bid (the old rule filed these at the ask)", () => {
  for (const [b, a] of [[0.05, 0.06], [0.10, 0.11], [3.20, 3.21], [1.00, 1.01], [2.34, 2.35], [12.17, 12.18]]) {
    assert.equal(tag(b, b, a), "AT_BID", `${b}/${a} last at bid`);
    assert.equal(tag(a, b, a), "AT_ASK", `${b}/${a} last at ask`);
  }
});

test("exact edges, inside, and outside", () => {
  assert.equal(tag(1.50, 1.40, 1.50), "AT_ASK");
  assert.equal(tag(1.40, 1.40, 1.50), "AT_BID");
  // Ten cents wide: a cent of slack at each edge, nothing more.
  assert.equal(tag(1.49, 1.40, 1.50), "AT_ASK");
  assert.equal(tag(1.41, 1.40, 1.50), "AT_BID");
  assert.equal(tag(1.48, 1.40, 1.50), "MID");
  assert.equal(tag(1.45, 1.40, 1.50), "MID");
  // Five cents wide (the reviewer's case): 2.44 against 2.40/2.45 is the ask side.
  assert.equal(tag(2.44, 2.40, 2.45), "AT_ASK");
  assert.equal(tag(2.43, 2.40, 2.45), "MID");
  // Two and three cents wide: no slack, so the cent in between is the middle.
  assert.equal(tag(1.01, 1.00, 1.02), "MID");
  assert.equal(tag(1.02, 1.00, 1.03), "MID");
  assert.equal(tag(1.01, 1.00, 1.03), "MID");
  assert.equal(tag(1.51, 1.40, 1.50), "ABOVE_ASK");
  assert.equal(tag(1.39, 1.40, 1.50), "BELOW_BID");
  // Float noise does not move a price off its edge.
  assert.equal(tag(0.1 + 0.2, 0.29, 0.3), "AT_ASK");
  // Locked quote: at both edges, so neither side.
  assert.deepEqual(quoteTag(1.5, 1.5, 1.5), { tag: "MID", known: true });
});

test("a quote that cannot place the trade says so instead of calling it the middle", () => {
  assert.deepEqual(quoteTag(0, 1.4, 1.5), { tag: "MID", known: false });
  assert.deepEqual(quoteTag(1.5, 1.4, 0), { tag: "MID", known: false });
  assert.deepEqual(quoteTag(1.5, 1.6, 1.5), { tag: "MID", known: false }, "crossed quote");
  assert.deepEqual(quoteTag(NaN, 1.4, 1.5), { tag: "MID", known: false });
  // No bid, but an ask: a trade at the ask is at the ask; one under it is not "at the bid".
  assert.deepEqual(quoteTag(0.05, 0, 0.05), { tag: "AT_ASK", known: true });
  assert.deepEqual(quoteTag(0.03, 0, 0.05), { tag: "MID", known: true });
  assert.deepEqual(quoteTag(0.07, 0, 0.05), { tag: "ABOVE_ASK", known: true });
});
