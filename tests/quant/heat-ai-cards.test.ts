// Heatseeker's Depth · Skew · Flow card and live 0DTE tracker keep drawing the reply they last showed while they are off
// screen (client/src/hooks/useOnScreen.ts). "Copy for AI" sits at the top of the tab, where those cards are usually off
// screen when it is tapped, so their AI cards are built from the newest reply, never the held one (review of #370).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dsfAiCard, dsfFacts, trackerAiCard, trackerMinNotional, trackerShownRows } from "../../client/src/lib/heatAiCards.ts";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const fig = (c: { figures?: Array<{ label: string; value: string }> }, label: string) => c.figures?.find((f) => f.label === label)?.value;

// An older reply (held for drawing) and a newer one: another price, other open interest, another symbol.
const strike = (k: number, callOI: number, putOI: number, callIV = 0.2, putIV = 0.22) => ({ strike: k, callOI, putOI, callIV, putIV });
const heldHeat = { symbol: "$SPX", spot: 7400, dte: 0, asOf: Date.parse("2026-12-14T15:00:00Z"), strikes: [strike(7395, 100, 200), strike(7400, 300, 300), strike(7405, 200, 100)] };
const liveHeat = { symbol: "SPY", spot: 741.2, dte: 0, asOf: Date.parse("2026-12-14T17:30:00Z"), strikes: [strike(740, 5000, 9000, 0.18, 0.25), strike(741, 7000, 8000), strike(742, 6000, 4000)] };
const heldTracker = { asOf: heldHeat.asOf, contracts: [{ strike: 7400, notional: 10_000, classification: "buy" as const }] };
const liveTracker = { asOf: liveHeat.asOf, contracts: [{ strike: 7400, notional: 10_000, classification: "buy" as const }, { strike: 7405, notional: 250_000, classification: "buy" as const }] };

/** What a card does while off screen: draws the held reply, copies the live one (the components' wiring, below). */
function dsfWhileHidden(held: typeof heldHeat, live: typeof liveHeat) {
  return { drawn: dsfFacts(held, heldTracker, false), copied: dsfAiCard({ heat: live, tracker: liveTracker, heatError: false, mode: "depth", symbol: live.symbol }) };
}

test("Depth · Skew · Flow: with a held reply on screen and a newer one fetched, Copy for AI gives the newer one", () => {
  const { drawn, copied } = dsfWhileHidden(heldHeat, liveHeat);
  assert.equal(drawn.totalCallOI, 600);
  assert.equal(fig(copied, "Call OI"), "18K");
  assert.equal(fig(copied, "Put OI"), "21K");
  assert.equal(fig(copied, "Spot"), "741.20");
  assert.equal(fig(copied, "Net flow, $SPX 0DTE tracker ($, last poll)"), "260.0K");
  assert.match(copied.title, /Depth · SPY 0DTE/);
  assert.equal(copied.readAt, "12:30 PM ET");
  assert.ok(!JSON.stringify(copied).includes("7,400") && !JSON.stringify(copied).includes("7400.00"), "nothing from the held reply");
});

test("the tracker: with a held snapshot drawn and a newer one fetched, Copy for AI gives the newer one, in the table's order", () => {
  const row = (key: string, strikeV: number, side: "call" | "put", last: number, distance: number, notional = 1000) =>
    ({ key, strike: strikeV, side, bid: last - 0.1, ask: last + 0.1, last, volume: 100, deltaVol: 5, openInterest: 50, notional, classification: "buy" as const, distance });
  const held = { asOf: Date.parse("2026-12-14T15:00:00Z"), symbol: "$SPX", spot: 7400, expiry: "2026-12-14", dte: 0, contracts: [row("a", 7400, "call", 5, 0)], tracked: [] };
  const live = { asOf: Date.parse("2026-12-14T17:30:00Z"), symbol: "$SPX", spot: 7412.5, expiry: "2026-12-14", dte: 0, tracked: [{ contractKey: "c", status: "active" as const }],
    contracts: [row("b", 7420, "put", 3, 7.5), row("c", 7410, "call", 6, -2.5, 900_000), row("d", 7415, "call", 4, 2.5)] };
  const card = trackerAiCard(live, { sizeMultiple: 5, side: "all", sort: { key: null, dir: "desc" } });
  assert.equal(fig(card, "Spot"), "7412.50");
  assert.equal(card.readAt, "12:30 PM ET");
  assert.deepEqual(card.figures!.slice(1).map((f) => f.label), ["7410C", "7415C", "7420P"], "nearest the price first, as the table");
  assert.match(card.read!, /^3 contracts tracked near the price; 1 buy-classified at or over the flag size \(\$5\.0K notional\); 1 armed\.$/);
  assert.equal(trackerMinNotional(live.contracts, 5), 5000);
  assert.deepEqual(trackerShownRows(live.contracts, "put", { key: null, dir: "desc" }).map((r) => r.key), ["b"]);
  assert.deepEqual(trackerShownRows(live.contracts, "all", { key: "strike", dir: "desc" }).map((r) => r.key), ["b", "d", "c"]);
  assert.ok(!JSON.stringify(card).includes("7400"), "nothing from the held snapshot");
  void held;
});

test("the components copy the live query data and hold only what they draw", () => {
  const dsf = src("client/src/components/DepthSkewFlow.tsx");
  assert.match(dsf, /const heatData = useHeldWhileHidden\(heat\.data, onScreen\);/);
  assert.match(dsf, /useAiCard\(heat\.isLoading \? null : dsfAiCard\(\{ heat: heat\.data, tracker: tracker\.data, heatError: heat\.isError, mode, symbol,/);
  assert.doesNotMatch(dsf, /dsfAiCard\(\{ heat: heatData/);
  const tr = src("client/src/components/LiveOdteTracker.tsx");
  assert.match(tr, /: trackerAiCard\(data, \{ sizeMultiple, side: sideFilter, sort, extraDetails: edgeInfoLines\("odte-tracker"\) \}\)\);/);
  assert.match(tr, /const shown = useHeldWhileHidden\(data, onScreen\);/);
  // The view (drawn from the held snapshot) registers no AI card of its own.
  const view = tr.slice(tr.indexOf("const LiveTrackerView = memo("));
  assert.doesNotMatch(view, /useAiCard\(/);
});
