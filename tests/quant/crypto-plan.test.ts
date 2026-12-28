import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { coinPrice, cryptoPlan, EXAMPLE_HEADING, planWarnings, PLAN_RISK_PCT, type PlanIn } from "../../shared/cryptoPlan";
import { tradeCost } from "../../shared/memeStructure";
import { CRYPTO_RULES } from "../../shared/cryptoRules";

const coin = (o: Partial<PlanIn> = {}): PlanIn => ({ priceUsd: 0.0004213, liquidityUsd: 60_000, vol5m: 9_000, vol1h: 100_000, buys5m: 40, sells5m: 30, chg5m: 2, chg1h: 20, ...o });

test("the pool decides the size: a thousand dollars is cut to the rule book's share, and said", () => {
  const p = cryptoPlan(coin(), "WIF2");
  const cap = Math.min(CRYPTO_RULES.sizing.maxPositionUsd, 60_000 * CRYPTO_RULES.sizing.poolShare);
  assert.equal(p.state, "ok");
  assert.equal(p.sizeUsd, cap);
  assert.match(p.sizeLine, /^\$1,000 would be 1\.7% of this \$60,000 pool\. The example uses \$300, the same size as the plan \(the rule book's limit: 0\.5% of the pool, at most \$400\)\.$/);
  assert.equal(cryptoPlan(coin({ liquidityUsd: 2_000_000 }), "BIG").sizeUsd, CRYPTO_RULES.sizing.maxPositionUsd);
  // The card's one final size is the example's size: the two never differ, whatever made it smaller.
  const given = cryptoPlan(coin(), "WIF2", { cleared: true, size: { sizeUsd: 28, why: "the 35% exit would cost 1% of the saved bankroll" } });
  assert.equal(given.sizeUsd, 28);
  assert.match(given.sizeLine, /uses \$28, the same size as the plan \(the 35% exit would cost 1% of the saved bankroll\)/);
  assert.equal(cryptoPlan(coin(), "WIF2", { cleared: true, size: { sizeUsd: null, why: "not read: no pool size to work from" } }).state, "unavailable");
});

test("the loss limit counts the cost of getting in and out, and the stop price follows from it", () => {
  const c = coin(), p = cryptoPlan(c, "WIF2");
  const cost = tradeCost({ liquidityUsd: 60_000, sizeUsd: p.sizeUsd! }).roundTripPct!;
  assert.ok(Math.abs(p.costPct! - cost) < 1e-9);
  assert.ok(Math.abs(p.stopDropPct! - (PLAN_RISK_PCT - cost)) < 1e-9);
  assert.ok(Math.abs(p.stopPrice! - c.priceUsd! * (1 - (PLAN_RISK_PCT - cost) / 100)) < 1e-12);
  assert.match(p.riskLine, /^To lose no more than 10% of \$300 \(\$30\), cost included: out if the price falls \d\.\d% to \$0\.000\d+\./);
  // The loss at the stop, cost included, is the limit.
  const lossPct = p.stopDropPct! + p.costPct!;
  assert.ok(Math.abs(lossPct - PLAN_RISK_PCT) < 1e-9);
});

test("when the round trip alone costs more than the limit, the plan says no limit can be kept", () => {
  // A tiny pool: the fixed priority fees are a large share of a small size.
  const p = cryptoPlan(coin({ liquidityUsd: 1_500 }), "DUST");
  assert.equal(p.state, "ok");
  assert.equal(p.stopPrice, null);
  assert.match(p.riskLine, /a 10% loss limit cannot be kept on this coin at any price/);
  assert.match(p.summary, /with no workable 10% loss limit/);
});

test("warnings come from the coin's own numbers and carry them", () => {
  assert.deepEqual(planWarnings(coin()), []);
  const w = planWarnings(coin({ vol5m: 2_000, vol1h: 100_000, buys5m: 6, sells5m: 22, chg5m: -14, chg1h: 180 }));
  assert.deepEqual(w, [
    "Trading is drying up: the last 5 minutes ran at 24% of the last hour's pace.",
    "More sales than purchases: 22 against 6 in the last 5 minutes.",
    "Falling fast: down 14% in the last 5 minutes.",
    "Already up 180% in the last hour: an entry here is late to that move.",
  ]);
  // Unread numbers warn of nothing: no reading is not a bad reading.
  assert.deepEqual(planWarnings(coin({ vol5m: null, vol1h: null, buys5m: null, sells5m: null, chg5m: null, chg1h: null })), []);
  // A handful of sells is not pressure.
  assert.deepEqual(planWarnings(coin({ buys5m: 1, sells5m: 3 })), []);
});

test("no price or no pool size: no plan, and the reason; the summary never predicts", () => {
  assert.equal(cryptoPlan(coin({ priceUsd: null }), "X").state, "unavailable");
  assert.match(cryptoPlan(coin({ liquidityUsd: null }), "X").summary, /its pool's size was not read/);
  const s = cryptoPlan(coin({ vol5m: 1_000 }), "WIF2").summary;
  assert.match(s, /^WIF2 at \$0\.0004213: the example uses \$300, out at \$0\.000\d+ to keep the loss to \$30, 50% off at 2x, and a 24-hour time limit\. One thing has turned against it: trading is drying up/);
  assert.doesNotMatch(s, /will|should|expect|likely|guarantee/i);
  // A coin the desk has not cleared: the plan says so before anything else, and names both stops.
  const held = cryptoPlan(coin(), "WIF2", { cleared: false, heldWhy: "the desk's verdict is WATCH: top-10 holders not read" });
  assert.match(held.summary, /^The desk has not cleared WIF2 \(the desk's verdict is WATCH: top-10 holders not read\); these are only the example's numbers if it does\. WIF2 at /);
  assert.match(held.riskLine, /This is a 10% loss limit on the example; the plan's own exit, shown above it, is -35%\./);
  assert.match(held.riskLine, /on a thin pool the sale itself can move the price further\.$/);
  assert.equal(coinPrice(1.5), "$1.50");
  assert.equal(coinPrice(0.00001234567), "$0.00001235");
});

test("the card's record line is the coin's own tier from the graded log, worded as a count", async () => {
  const { tierOddsLine } = await import("../../shared/cryptoTiers.ts");
  const tiers = [
    { id: "two_plus" as const, line: "Coins with two or more attention marks at the first signal: 310 logged. 40 later touched 2x or the target cap: 15.4% of the 260 with a known outcome, 12.9% in the worst case, with the 50 that have no outcome on record counted as losses." },
    { id: "none" as const, line: "Coins with no attention mark at the first signal: 2,000 logged." },
  ];
  const two = tierOddsLine(tiers, { boosted: true, narrativeHits: ["ai"], bskyMentions1h: 0 })!;
  assert.match(two, /^This coin has 2 attention marks now \(.+\)\. Earlier coins the desk logged, whatever its verdict on them, by the marks they had at their first signal: Coins with two or more attention marks at the first signal: 310 logged\./);
  assert.match(two, /The record so far does not show more marks going with more winners\. A count of what happened, not odds for this coin\.$/);
  assert.match(tierOddsLine(tiers, { boosted: false, narrativeHits: [], bskyMentions1h: 0 })!, /^This coin has no attention mark now\. .*no attention mark at the first signal/);
  // What the middle coin returned when graded is not this plan's payoff: the card line stops before it.
  const withNet = tierOddsLine([{ id: "two_plus" as const, line: "Coins with two or more attention marks at the first signal: 310 logged. 40 later touched 2x. Sold when it was graded, the middle one would have come to +12% after costs." }], { boosted: true, narrativeHits: ["ai"] })!;
  assert.doesNotMatch(withNet, /Sold when it was graded|\+12%/);
  // A tier the record does not have, or no record at all: nothing is said.
  assert.equal(tierOddsLine(tiers, { boosted: true, narrativeHits: [], bskyMentions1h: 0 }), null);
  assert.equal(tierOddsLine(null, { boosted: true }), null);
});

test("the example comes after the plan, under one heading, at the plan's own size; only the graded plan is called the plan", () => {
  assert.equal(EXAMPLE_HEADING, "Example with a 10% loss limit, not the graded plan");
  assert.equal(PLAN_RISK_PCT, 10);
  const read = (f: string) => readFileSync(new URL(`../../client/src/components/${f}.tsx`, import.meta.url), "utf8");
  const d = read("CoinDesk");
  const plan = d.indexOf("            The plan{"), record = d.indexOf('data-testid="crypto-plan-record"'), example = d.indexOf("<LossLimitExample c={c} size={size} />");
  assert.ok(plan > 0 && plan < record && record < example, "the plan, its record, then the example");
  assert.equal(d.match(/The plan\{|>The plan|"The plan/g)!.length, 1);
  assert.match(d, /\{EXAMPLE_HEADING\}/);
  assert.doesNotMatch(read("CryptoPanel"), /The plan"|cryptoPlan\(|If it were bought/);
});
