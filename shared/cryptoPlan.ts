// The owner's example (2026-12-05/06: "if you're putting $1000 in this coin, maybe risk only 10% of that by a certain
// level, or if we see decreasing volume"). Pure: every figure is arithmetic on the coin's own live numbers and the desk's
// rule book (shared/cryptoRules.ts); nothing here is a forecast and the desk places no orders.
//
// It is not the plan. The plan is the rule book's (shared/cryptoSteps.ts, shared/exitPlan.ts): it comes first on the card
// and it is the one the record grades. This block answers a second question, at the same size: where the price would be
// when the loss, costs counted, reaches 10% of it; and what has changed for the worse since the coin was listed.

/** The heading, the same whatever the verdict. */
export const EXAMPLE_HEADING = "Example with a 10% loss limit, not the graded plan";

import { tradeCost } from "./memeStructure";
import { CRYPTO_RULES } from "./cryptoRules";

/** The owner's example stake and loss limit. Fixed, shown, never asked for. */
export const PLAN_STAKE_USD = 1000;
export const PLAN_RISK_PCT = 10;
/** Trading is "drying up" when the last five minutes ran under this share of the hour's pace. */
export const DRYING_SHARE = 0.5;
/** Sells outnumber buys by this multiple in five minutes. */
export const SELL_PRESSURE = 1.5;
export const FAST_DROP_PCT = -10;
export const LATE_RUN_PCT = 100;

export interface PlanIn {
  priceUsd: number | null; liquidityUsd: number | null;
  vol5m: number | null; vol1h: number | null;
  buys5m: number | null; sells5m: number | null;
  chg5m: number | null; chg1h: number | null;
}

export interface CryptoPlan {
  state: "ok" | "unavailable";
  reason: string | null;
  /** Dollars the plan uses: the example stake, or less when the pool cannot take it. */
  sizeUsd: number | null;
  sizeLine: string;
  /** The round trip's cost at that size, percent of the size. */
  costPct: number | null;
  /** The price at which the loss, cost included, reaches the limit; null when the cost alone is over it. */
  stopPrice: number | null;
  stopDropPct: number | null;
  riskLine: string;
  exitLine: string;
  warnings: string[];
  summary: string;
}

const usd = (n: number) => (n >= 1000 ? `$${Math.round(n).toLocaleString("en-US")}` : `$${n.toFixed(n < 10 ? 2 : 0)}`);
/** A coin price, however small: four significant digits. */
export const coinPrice = (p: number) => (p >= 1 ? `$${p.toFixed(2)}` : `$${Number(p.toPrecision(4)).toString()}`);
const ok = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x);

/** What has turned for the worse on the coin's own numbers. Each line states the numbers it rests on. */
export function planWarnings(c: PlanIn): string[] {
  const w: string[] = [];
  if (ok(c.vol5m) && ok(c.vol1h) && c.vol1h > 0) {
    const pace = (c.vol5m * 12) / c.vol1h;
    if (pace < DRYING_SHARE) w.push(`Trading is drying up: the last 5 minutes ran at ${Math.round(pace * 100)}% of the last hour's pace.`);
  }
  if (ok(c.buys5m) && ok(c.sells5m) && c.sells5m >= 5 && c.sells5m >= c.buys5m * SELL_PRESSURE) w.push(`More sales than purchases: ${c.sells5m} against ${c.buys5m} in the last 5 minutes.`);
  if (ok(c.chg5m) && c.chg5m <= FAST_DROP_PCT) w.push(`Falling fast: down ${Math.abs(c.chg5m).toFixed(0)}% in the last 5 minutes.`);
  if (ok(c.chg1h) && c.chg1h >= LATE_RUN_PCT) w.push(`Already up ${c.chg1h.toFixed(0)}% in the last hour: an entry here is late to that move.`);
  return w;
}

export interface PlanOpts {
  /** The desk's own verdict is ENTER. Anything else: the plan is hypothetical and says so first. */
  cleared: boolean;
  /** Why the desk has not cleared it, in words, when it has not. */
  heldWhy?: string | null;
  /** The card's one final size and why (shared/cryptoSteps.ts ruleSize), so the example and the plan never differ. */
  size?: { sizeUsd: number | null; why: string } | null;
}

export function cryptoPlan(c: PlanIn, name: string, opts: PlanOpts = { cleared: true }): CryptoPlan {
  const rules = CRYPTO_RULES.sizing, trims = CRYPTO_RULES.exitPlan.trims;
  const exitLine = `Above that price the example follows the plan: ${trims.map((t) => `${Math.round(t.sellShare * 100)}% off at ${t.atMultiple}x`).join(" and ")}, the exit up to the entry after the first trim, and all out after ${rules.holdHorizonHours} hours.`;
  const warnings = planWarnings(c);
  const off = (reason: string): CryptoPlan => ({ state: "unavailable", reason, sizeUsd: null, sizeLine: `No example for ${name}: ${reason}.`, costPct: null, stopPrice: null, stopDropPct: null, riskLine: "", exitLine, warnings, summary: `No example for ${name}: ${reason}.` });
  if (!ok(c.priceUsd) || !(c.priceUsd > 0)) return off("its price was not read");
  if (!ok(c.liquidityUsd) || !(c.liquidityUsd > 0)) return off("its pool's size was not read, so neither the size nor the cost can be worked out");
  const byPool = Math.min(rules.maxPositionUsd, c.liquidityUsd * rules.poolShare);
  const size = opts.size ?? { sizeUsd: byPool, why: `the rule book's limit: ${(rules.poolShare * 100).toFixed(1)}% of the pool, at most ${usd(rules.maxPositionUsd)}` };
  if (size.sizeUsd == null || !(size.sizeUsd >= 1)) return off(size.sizeUsd == null ? `its size is ${size.why}` : "its pool is too small for even a dollar by the desk's sizing rule");
  const sizeUsd = Math.min(PLAN_STAKE_USD, size.sizeUsd);
  const sizeLine = `${usd(PLAN_STAKE_USD)} would be ${((PLAN_STAKE_USD / c.liquidityUsd) * 100).toFixed(1)}% of this ${usd(c.liquidityUsd)} pool. The example uses ${usd(sizeUsd)}, the same size as the plan (${size.why}).`;
  const cost = tradeCost({ liquidityUsd: c.liquidityUsd, sizeUsd }).roundTripPct;
  const riskUsd = (sizeUsd * PLAN_RISK_PCT) / 100;
  let stopPrice: number | null = null, stopDropPct: number | null = null, riskLine: string;
  if (!ok(cost)) riskLine = `The cost of getting in and out could not be worked out for this pool, so no loss limit is given.`;
  else if (cost >= PLAN_RISK_PCT) riskLine = `Getting in and out alone costs about ${cost.toFixed(1)}% of ${usd(sizeUsd)} here, so a ${PLAN_RISK_PCT}% loss limit cannot be kept on this coin at any price.`;
  else {
    stopDropPct = PLAN_RISK_PCT - cost;
    stopPrice = c.priceUsd * (1 - stopDropPct / 100);
    riskLine = `To lose no more than ${PLAN_RISK_PCT}% of ${usd(sizeUsd)} (${usd(riskUsd)}), cost included: out if the price falls ${stopDropPct.toFixed(1)}% to ${coinPrice(stopPrice)}. The round trip costs about ${cost.toFixed(1)}% by itself. This is a ${PLAN_RISK_PCT}% loss limit on the example; the plan's own exit, shown above it, is ${rules.suggestedStopPct}%. A coin this young can fall past either one before a sale goes through, and on a thin pool the sale itself can move the price further.`;
  }
  const lead = opts.cleared ? "" : `The desk has not cleared ${name}${opts.heldWhy ? ` (${opts.heldWhy})` : ""}; these are only the example's numbers if it does. `;
  const summary = [
    `${lead}${name} at ${coinPrice(c.priceUsd)}: the example uses ${usd(sizeUsd)}`,
    stopPrice != null ? `, out at ${coinPrice(stopPrice)} to keep the loss to ${usd(riskUsd)}` : `, with no workable ${PLAN_RISK_PCT}% loss limit`,
    `, ${Math.round(trims[0].sellShare * 100)}% off at ${trims[0].atMultiple}x, and a ${rules.holdHorizonHours}-hour time limit.`,
    warnings.length ? ` ${warnings.length === 1 ? "One thing has" : `${warnings.length} things have`} turned against it: ${warnings.map((x) => x.replace(/\.$/, "")).join("; ").toLowerCase()}.` : " Nothing on its own numbers has turned against it since the last read.",
  ].join("");
  return { state: "ok", reason: null, sizeUsd, sizeLine, costPct: ok(cost) ? cost : null, stopPrice, stopDropPct, riskLine, exitLine, warnings, summary };
}
