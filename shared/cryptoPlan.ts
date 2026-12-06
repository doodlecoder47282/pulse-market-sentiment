// A coin's plan with nothing typed in (owner direction, 2026-12-05/06: "don't let the user plug in anything";
// "if you're putting $1000 in this coin, maybe risk only 10% of that by a certain level, or if we see
// decreasing volume"). Pure: every figure is arithmetic on the coin's own live numbers and the desk's rule
// book (shared/cryptoRules.ts); nothing here is a forecast and the desk places no orders.
//
// The plan answers four things in order: how much this pool can take, where a stated loss limit sits once
// the cost of getting in and out is counted, how the rule book exits, and what has changed for the worse
// since the coin was listed.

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
  if (ok(c.buys5m) && ok(c.sells5m) && c.sells5m >= 5 && c.sells5m >= c.buys5m * SELL_PRESSURE) w.push(`More selling than buying: ${c.sells5m} sells against ${c.buys5m} buys in the last 5 minutes.`);
  if (ok(c.chg5m) && c.chg5m <= FAST_DROP_PCT) w.push(`Falling fast: down ${Math.abs(c.chg5m).toFixed(0)}% in the last 5 minutes.`);
  if (ok(c.chg1h) && c.chg1h >= LATE_RUN_PCT) w.push(`Already up ${c.chg1h.toFixed(0)}% in the last hour: a buyer here is late to that move.`);
  return w;
}

export interface PlanOpts {
  /** The desk's own verdict is ENTER. Anything else: the plan is hypothetical and says so first. */
  cleared: boolean;
  /** Why the desk has not cleared it, in words, when it has not. */
  heldWhy?: string | null;
  /** The size the engine already worked out for this coin (card block 4), so the two never disagree. */
  engineMaxUsd?: number | null;
  /** The pool size the engine sized on, when it differs from the latest read: the size line quotes this one, so the two figures agree. */
  engineLiquidityUsd?: number | null;
}

export function cryptoPlan(c: PlanIn, name: string, opts: PlanOpts = { cleared: true }): CryptoPlan {
  const rules = CRYPTO_RULES.sizing, trims = CRYPTO_RULES.exitPlan.trims;
  const exitLine = `Exit by the rule book: sell ${trims.map((t) => `${Math.round(t.sellShare * 100)}% at ${t.atMultiple}x`).join(" and ")}, move the stop to the entry after the first sale, and sell whatever is left after ${rules.holdHorizonHours} hours whatever the price.`;
  const warnings = planWarnings(c);
  const off = (reason: string): CryptoPlan => ({ state: "unavailable", reason, sizeUsd: null, sizeLine: `No plan for ${name}: ${reason}.`, costPct: null, stopPrice: null, stopDropPct: null, riskLine: "", exitLine, warnings, summary: `No plan for ${name}: ${reason}.` });
  if (!ok(c.priceUsd) || !(c.priceUsd > 0)) return off("its price was not read");
  if (!ok(c.liquidityUsd) || !(c.liquidityUsd > 0)) return off("its pool's size was not read, so neither the size nor the cost can be worked out");
  // The pool decides the size: the rule book's share of it, capped, and never more than the example stake.
  // The engine's own figure when the card has one, so this block and "max size" below it are one number.
  // Seen live 2026-12-06: "$135" beside "0.5% of its $26,656" ($133): the size was the engine's, worked out on a
  // slightly earlier pool read. The line quotes the pool the size was worked out on.
  const sizedOn = ok(opts.engineMaxUsd) && opts.engineMaxUsd > 0 && ok(opts.engineLiquidityUsd) && opts.engineLiquidityUsd > 0 ? opts.engineLiquidityUsd : c.liquidityUsd;
  const byPool = sizedOn * rules.poolShare;
  const poolCap = ok(opts.engineMaxUsd) && opts.engineMaxUsd > 0 ? opts.engineMaxUsd : Math.min(rules.maxPositionUsd, byPool);
  const sizeUsd = Math.max(0, Math.min(PLAN_STAKE_USD, poolCap));
  if (!(sizeUsd >= 1)) return off("its pool is too small to take even a dollar by the desk's sizing rule");
  const share = (PLAN_STAKE_USD / sizedOn) * 100;
  const sizeLine = sizeUsd >= PLAN_STAKE_USD
    ? `${usd(PLAN_STAKE_USD)} fits this pool (${share.toFixed(2)}% of its ${usd(sizedOn)}).`
    : byPool < rules.maxPositionUsd
      // The pool is what binds.
      ? `${usd(PLAN_STAKE_USD)} is too much for this pool (${share >= 10 ? Math.round(share) : share.toFixed(1)}% of its ${usd(sizedOn)}): the desk's rule is ${(rules.poolShare * 100).toFixed(1)}% of the pool, so the plan uses ${usd(sizeUsd)}. The way out is what limits the size.`
      // The pool could take more; the desk's own maximum binds.
      : `The desk's rule book caps any one position at ${usd(rules.maxPositionUsd)}, so the plan uses ${usd(sizeUsd)}, not ${usd(PLAN_STAKE_USD)}. This pool (${usd(sizedOn)}) is not what limits it.`;
  const cost = tradeCost({ liquidityUsd: c.liquidityUsd, sizeUsd }).roundTripPct;
  const riskUsd = (sizeUsd * PLAN_RISK_PCT) / 100;
  let stopPrice: number | null = null, stopDropPct: number | null = null, riskLine: string;
  if (!ok(cost)) riskLine = `The cost of getting in and out could not be worked out for this pool, so no loss limit is given.`;
  else if (cost >= PLAN_RISK_PCT) riskLine = `Getting in and out alone costs about ${cost.toFixed(1)}% of ${usd(sizeUsd)} here, so a ${PLAN_RISK_PCT}% loss limit cannot be kept on this coin at any price.`;
  else {
    stopDropPct = PLAN_RISK_PCT - cost;
    stopPrice = c.priceUsd * (1 - stopDropPct / 100);
    riskLine = `To lose no more than ${PLAN_RISK_PCT}% of ${usd(sizeUsd)} (${usd(riskUsd)}), cost included: out if the price falls ${stopDropPct.toFixed(1)}% to ${coinPrice(stopPrice)}. The round trip costs about ${cost.toFixed(1)}% by itself. This is a ${PLAN_RISK_PCT}% loss limit on the example; the rule book's own stop, shown under \"Exit plan\", is ${rules.suggestedStopPct}%. A coin this young can fall through a level before a sale fills, and on a thin pool the sale itself can move the price further.`;
  }
  const lead = opts.cleared ? "" : `The desk has not cleared ${name}${opts.heldWhy ? ` (${opts.heldWhy})` : ""}; this is only what the numbers would be if it were bought. `;
  const summary = [
    `${lead}${name} at ${coinPrice(c.priceUsd)}: the plan uses ${usd(sizeUsd)}`,
    stopPrice != null ? `, out at ${coinPrice(stopPrice)} to keep the loss to ${usd(riskUsd)}` : `, with no workable ${PLAN_RISK_PCT}% loss limit`,
    `, ${Math.round(trims[0].sellShare * 100)}% off at ${trims[0].atMultiple}x, and a ${rules.holdHorizonHours}-hour time limit.`,
    warnings.length ? ` ${warnings.length === 1 ? "One thing has" : `${warnings.length} things have`} turned against it: ${warnings.map((x) => x.replace(/\.$/, "")).join("; ").toLowerCase()}.` : " Nothing on its own numbers has turned against it since the last read.",
  ].join("");
  return { state: "ok", reason: null, sizeUsd, sizeLine, costPct: ok(cost) ? cost : null, stopPrice, stopDropPct, riskLine, exitLine, warnings, summary };
}
