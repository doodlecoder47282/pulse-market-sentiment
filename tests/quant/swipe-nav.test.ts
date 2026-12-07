import { test } from "node:test";
import assert from "node:assert/strict";
import { ownsTouchAction, swipeAllowedFrom, swipeDecision, swipeTarget } from "../../shared/swipeNav";

const W = 390;

test("a plain sideways swipe changes tab; direction follows the finger", () => {
  assert.equal(swipeDecision({ dx: -120, dy: 10, dtMs: 250, width: W }), 1);
  assert.equal(swipeDecision({ dx: 120, dy: -10, dtMs: 250, width: W }), -1);
});

test("scrolling the page never changes tab", () => {
  assert.equal(swipeDecision({ dx: -40, dy: 300, dtMs: 250, width: W }), 0);
  assert.equal(swipeDecision({ dx: -120, dy: 70, dtMs: 250, width: W }), 0);   // diagonal: under twice as far across
  assert.equal(swipeDecision({ dx: -120, dy: 60, dtMs: 250, width: W }), 1);   // exactly twice
});

test("too short is nothing unless it is a quick flick", () => {
  assert.equal(swipeDecision({ dx: -60, dy: 0, dtMs: 400, width: W }), 0);     // under 18% of 390 (70 px), slow
  assert.equal(swipeDecision({ dx: -71, dy: 0, dtMs: 400, width: W }), 1);
  assert.equal(swipeDecision({ dx: -40, dy: 0, dtMs: 60, width: W }), 1);      // flick: 0.67 px/ms
  assert.equal(swipeDecision({ dx: -31, dy: 0, dtMs: 30, width: W }), 0);      // fast but under 32 px
  assert.equal(swipeDecision({ dx: -56, dy: 0, dtMs: 300, width: 300 }), 1);   // small screen: the 56 px floor
});

test("slow drags, two fingers and desktop widths are ignored", () => {
  assert.equal(swipeDecision({ dx: -200, dy: 0, dtMs: 701, width: W }), 0);
  assert.equal(swipeDecision({ dx: -200, dy: 0, dtMs: 200, width: W, touches: 2 }), 0);
  assert.equal(swipeDecision({ dx: -300, dy: 0, dtMs: 200, width: 1024 }), 0);
  assert.equal(swipeDecision({ dx: -300, dy: 0, dtMs: 200, width: 1023 }), 1);
  assert.equal(swipeDecision({ dx: -200, dy: 0, dtMs: 0, width: W }), 0);
});

test("no wrap-around at either end", () => {
  const keys = ["a", "b", "c"] as const;
  assert.equal(swipeTarget(keys, "a", 1), "b");
  assert.equal(swipeTarget(keys, "c", 1), null);
  assert.equal(swipeTarget(keys, "a", -1), null);
  assert.equal(swipeTarget(keys, "b", 0), null);
  assert.equal(swipeTarget(keys, "z" as any, 1), null);
});

test("a touch that starts on something with its own sideways motion is left alone", () => {
  assert.equal(swipeAllowedFrom([{ tag: "P" }, { tag: "DIV" }]), true);
  assert.equal(swipeAllowedFrom([{ tag: "TD" }, { tag: "DIV", scrollsSideways: true }]), false);   // a wide table
  assert.equal(swipeAllowedFrom([{ tag: "canvas" }, { tag: "DIV" }]), false);                       // a chart
  assert.equal(swipeAllowedFrom([{ tag: "INPUT" }]), false);
  assert.equal(swipeAllowedFrom([{ tag: "SPAN", role: "slider" }]), false);
  assert.equal(swipeAllowedFrom([{ tag: "BUTTON" }, { tag: "DIV", role: "tablist" }]), false);      // the tab strip itself
  assert.equal(swipeAllowedFrom([{ tag: "DIV", noSwipe: true }]), false);
  assert.equal(swipeAllowedFrom([{ tag: "DIV", editable: true }]), false);
  assert.equal(swipeAllowedFrom([{ tag: "DIV" }, { tag: "DIV", role: "dialog" }]), false);
  assert.equal(swipeAllowedFrom([{ tag: "path" }, { tag: "svg", chart: true }]), false);            // scrubbing an SVG chart
  assert.equal(swipeAllowedFrom([{ tag: "DIV" }, { tag: "DIV", chart: true }]), false);             // a Recharts wrapper
  assert.equal(swipeAllowedFrom([{ tag: "DIV", ownsTouch: true }]), false);                          // touch-pan-y or touch-none
  assert.equal(swipeAllowedFrom([{ tag: "svg" }, { tag: "BUTTON" }]), true);                        // an icon inside a button
});

test("only a touch-action that takes sideways drags away from the browser blocks a swipe", () => {
  assert.equal(ownsTouchAction("none"), true);
  assert.equal(ownsTouchAction("pan-y"), true);
  assert.equal(ownsTouchAction("pan-y pinch-zoom"), true);
  assert.equal(ownsTouchAction("pan-x pan-y pinch-zoom"), false);   // the wide-table scroller: also wraps the news brief's text
  assert.equal(ownsTouchAction("auto"), false);
  assert.equal(ownsTouchAction("manipulation"), false);
  assert.equal(ownsTouchAction(""), false);
  assert.equal(ownsTouchAction(undefined), false);
});
