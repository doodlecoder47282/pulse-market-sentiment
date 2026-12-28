// Build K: every listed coin reads with nothing typed in (K1), carries its entry, first step, trims, exit and record
// (K3), and every cut coin says why in one line (K4). The exit arithmetic is checked against figures worked by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CRYPTO_RULES } from "../../shared/cryptoRules";
import { VERDICT_CODE_TEXT } from "../../shared/cryptoVerdict";
import { advancePlan, buildTradePrompt, newPlanState, planReturnPct, planSummary, type PlanState, type PlanSummary } from "../../shared/exitPlan";
import { capShort, coinFace, coinSteps, cutReason, cutTally, entryChecks, faceText, firstToSee, planEntryCap, planLines, poolLimit, recordDetail, recordLine, ruleSize, STEPS_NOTE, symbolShort, type StepCoin, type StepDesk } from "../../shared/cryptoSteps";

const NOW = 1_800_000_000_000;
const ON: StepDesk = { state: "on", btcVsVwap24hPct: 0.8 };
const coin = (o: Partial<StepCoin> = {}): StepCoin => ({
  verdict: "WATCH", verdictCode: "forming", symbol: "WIFX", score: 62, marketCap: 420_000, fdv: 420_000, liquidityUsd: 60_000, priceUsd: 0.00042, ageMinutes: 82, chg1h: 35,
  volAccel: 0.94, netBuyRatio5m: 0.61, buys5m: 40, sells5m: 26, buys1h: 300, sells1h: 210, mintAuthorityActive: false, freezeAuthorityActive: false, securityCheckedAt: NOW - 60_000,
  top10Pct: 22, jupState: "agree", jupGapPct: 1.2, lastRefreshAt: NOW - 60_000, gatesAtScore: { flowReadings: [1.7, 1.2, 0.9] }, ...o });
const words = (s: string) => s.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
const BANNED = /\b(buy|buys|buying|bought|buyer|sell|sells|selling|sold|seller|take|takes|taking|took|will|target|targets|bias|biased|profitable)\b/i;
const EMOJI = /\p{Extended_Pictographic}/u;
const rec = (o: Partial<PlanSummary>): PlanSummary => ({ ...planSummary([]), ...o });

test("the five lines of a listed coin: caps are the rule book's own levels on the coin's cap", () => {
  const s = coinSteps(coin(), ON, recordLine(rec({}), "ok"), NOW)!;
  assert.deepEqual(s, { entry: "every rule, <$1M", first: "pace 1.5x, now 0.9x", trims: "half $840K, quarter $1.68M, rest $5M", exit: "$273K, $420K after trim, pool -30%, 24h", record: "no record yet, n=0" });
  assert.equal(coinSteps(coin({ verdict: "ENTER", verdictCode: "enter" }), ON, "x", NOW)!.entry, "every rule, at $420K");
  // Above the entry ceiling the plan counts from the ceiling, never from a cap the rules do not allow.
  const big = coinSteps(coin({ marketCap: 1_200_400, verdictCode: "mcap_ceiling" }), ON, "x", NOW)!;
  assert.equal(big.first, "cap <$1M, now $1.2M");
  assert.equal(coinSteps(coin({ marketCap: 1_000_400, verdictCode: "mcap_ceiling" }), ON, "x", NOW)!.first, "cap <$1M, now $1.01M", "a miss never prints as its limit");
  assert.equal(big.trims, "half $2M, quarter $4M, rest $5M");
  assert.equal(big.exit, "$650K, $1M after trim, pool -30%, 24h");
  assert.equal(coinSteps(coin({ verdict: "PASS", verdictCode: "score_low" }), ON, "x", NOW), null);
});

test("what to see first follows the served verdict code; an unread value says so with its reason; a miss never rounds up to its limit", () => {
  const f = (o: Partial<StepCoin>, d: StepDesk | null = ON) => firstToSee(coin(o), d, NOW);
  assert.equal(f({ volAccel: 1.4999 }), "pace 1.5x, now 1.4x");
  assert.equal(f({ volAccel: null, ageMinutes: 4 }), "pace, not read under 10min");
  assert.equal(f({ volAccel: null, ageMinutes: 40 }), "pace, not reported");
  assert.equal(f({ volAccel: 2, netBuyRatio5m: 0.5799 }), "58% purchases, now 57%");
  assert.equal(f({ volAccel: 2, netBuyRatio5m: null, buys5m: null }), "58% purchases, not reported");
  assert.equal(f({ volAccel: 2, netBuyRatio5m: null, buys5m: 0, sells5m: 0 }), "58% purchases, no trades now");
  assert.equal(f({ volAccel: 2 }), "score 70, now 62");
  assert.equal(f({ verdictCode: "flow_not_sustained" }), "pace held 1/3, needs 2/3", "the reading and the requirement");
  assert.equal(f({ verdictCode: "flow_not_sustained", gatesAtScore: null }), "pace 2/3, reads not kept");
  assert.equal(f({ verdictCode: "security_unread", securityCheckedAt: null, mintAuthorityActive: null }), "safety locks, not read yet");
  assert.equal(f({ verdictCode: "price_unconfirmed", jupState: "diverge", jupGapPct: 15.02 }), "price gap <15%, now 15.1%");
  assert.equal(f({ verdictCode: "price_unconfirmed", jupState: "failed" }), "second price, check failed");
  assert.equal(f({ verdictCode: "no_sells", sells1h: 0 }), "a sale, none this hour");
  assert.equal(f({ verdictCode: "sells_missing", sells1h: null }), "a sale, count not reported");
  assert.equal(f({ verdictCode: "top10_unread", top10Pct: null }), "top-10 holders, not read");
  assert.equal(f({ verdictCode: "stale_data", lastRefreshAt: NOW - 11 * 60_000 }), "a read under 10min old");
  assert.equal(f({ verdictCode: "risk_off" }, { state: "off", btcVsVwap24hPct: -6.21 }), "Bitcoin above -5%, now -6.2%");
  assert.equal(f({ verdictCode: "risk_unknown" }, null), "Bitcoin's day average, not read");
});

test("the opened card lists every entry rule with met, not met or not read", () => {
  const all = entryChecks(coin(), ON, NOW);
  assert.deepEqual(all.map((x) => x.id), ["cap", "pace", "share", "score", "sustained", "security", "price", "sales", "top10", "fresh", "desk"]);
  assert.deepEqual(all.filter((x) => x.state !== "met").map((x) => x.id), ["pace", "score", "sustained"]);
  const blind = entryChecks(coin({ marketCap: null, fdv: null, volAccel: null, netBuyRatio5m: null, buys5m: null, score: null, gatesAtScore: null, securityCheckedAt: null, jupState: undefined, sells1h: null, top10Pct: null, lastRefreshAt: null }), null, NOW);
  for (const x of blind) assert.equal(x.state, "not read", `${x.id}: missing is not a pass and not a miss`);
  for (const x of [...all, ...blind]) assert.ok(!BANNED.test(`${x.rule} ${x.now} ${x.first}`), `${x.id}: ${x.rule} ${x.now} ${x.first}`);
});

test("the record is never a rate under its gate, and always carries n", () => {
  assert.equal(recordLine(rec({}), "ok"), "no record yet, n=0");
  assert.equal(recordLine(rec({ noData: 3 }), "ok"), "3 unpriced, n=0", "plans that could not be priced are not nothing");
  assert.equal(recordLine(rec({ closed: 12, medianPct: 40 }), "ok"), "no rate yet, n=12/50");
  assert.equal(recordLine(rec({ closed: 70, noDataShare: 0.3, medianPct: 40 }), "ok"), "30% unpriced, n=70");
  assert.equal(recordLine(rec({ closed: 56, ready: true, medianPct: -12.44 }), "ok"), "middle result -12.4%, n=56");
  assert.equal(recordLine(null, "loading"), "reading");
  assert.equal(recordLine(null, "error"), "not read, server silent");
  assert.equal(recordLine(null, "ok"), "not read, load failed");
  assert.match(recordDetail(rec({ closed: 12, open: 3, noData: 2 }), "ok"), /12 finished, 3 still open, 2 could not be priced\. No rate is shown until 50 have finished with at most 20% unpriced\.$/);
  assert.match(recordDetail(rec({ closed: 56, ready: true, winShare: 0.25, meanPct: -30 }), "ok"), /25% finished above zero \(n=56\); average -30\.0%\.$/);
});

test("each cut has one line with the number read and the limit, in the engine's own order", () => {
  const cut = (o: Partial<StepCoin>) => cutReason(coin({ verdict: "PASS", verdictCode: "hard_kill", ...o }))?.line;
  assert.equal(cut({ liquidityUsd: null }), "pool size not read, so the way out is unknown");
  assert.equal(cut({ liquidityUsd: 0 }), "pool is empty, $0 read");
  assert.equal(cut({ liquidityUsd: 7_990 }), "pool $7.9K, under the $8K floor");
  assert.equal(cut({ liquidityUsd: 40 }), "pool $40, under the $8K floor");
  assert.equal(cut({ liquidityUsd: 0.4 }), "pool under $1, under the $8K floor");
  assert.equal(cut({ liquidityUsd: 999.6 }), "pool $999, under the $8K floor");
  assert.equal(cut({ marketCap: 420_000, liquidityUsd: 12_000 }), "pool is 2.8% of the cap, under 3%");
  assert.equal(cut({ mintAuthorityActive: true }), "the maker can still create more coins");
  assert.equal(cut({ freezeAuthorityActive: true }), "the maker can still lock wallets");
  assert.equal(cut({ buys1h: 30, sells1h: 0 }), "30 purchases and no sales in an hour");
  assert.equal(cut({ chg1h: -62 }), "down 62% in an hour, limit 55%");
  assert.equal(cut({}), "failed a safety rule on its last read");
  assert.equal(cut({ verdictCode: "score_low", score: 41 }), "score 41, under 50");
  assert.equal(cut({ verdictCode: "watch_faded" }), "volume pace under 1x on 3 reads in a row");
  assert.equal(cut({ verdictCode: "mcap_ceiling", marketCap: 1_300_000, score: 48 }), "cap $1.3M, over $1M, and score 48, under 55");
  assert.equal(cut({ verdictCode: "mcap_ceiling", marketCap: 1_000_400, score: 48 }), "cap $1.01M, over $1M, and score 48, under 55");
  assert.equal(cut({ verdictCode: "mcap_ceiling", marketCap: 940_000, score: 48 }), "cap was over $1M when scored, now $940K; score 48, under 55");
  assert.equal(cut({ verdictCode: "no_price" }), "no price or market cap reported");
  assert.equal(cut({ verdict: null, verdictCode: null }), "not scored yet");
  assert.equal(cutReason(coin()), null);
  const list = [coin(), coin({ verdict: "PASS", verdictCode: "score_low" }), coin({ verdict: "PASS", verdictCode: "score_low" }), coin({ verdict: "PASS", verdictCode: "hard_kill", liquidityUsd: 5_000 })];
  assert.equal(cutTally(list), "3 of the 4 coins on this list cut: 2 low score, 1 thin pool.");
  assert.equal(cutTally([]), "No coin read yet, so nothing has been cut.");
});

test("every face, in every state, is at most 40 words, with no banned word and no emoji", () => {
  const records = [rec({}), rec({ closed: 49 }), rec({ noData: 1200 }), rec({ closed: 1200, noDataShare: 0.59 }), rec({ closed: 1200, ready: true, medianPct: -100 })].map((r) => recordLine(r, "ok")).concat(recordLine(null, "loading"), recordLine(null, "error"), recordLine(null, "ok"));
  const reads: Array<Partial<StepCoin>> = [{}, { volAccel: null, ageMinutes: 4 }, { volAccel: null }, { volAccel: 9, netBuyRatio5m: null }, { volAccel: 9, netBuyRatio5m: null, buys5m: null }, { volAccel: 9, netBuyRatio5m: 0.1 }, { volAccel: 9, netBuyRatio5m: 0.9 }, { volAccel: 9, netBuyRatio5m: 0.9, score: null },
    { marketCap: null, fdv: null }, { marketCap: null, fdv: 730_000 }, { marketCap: 1_499_999 }, { liquidityUsd: null }, { liquidityUsd: 0 }, { liquidityUsd: 6_400 }, { liquidityUsd: 9_000 }, { chg1h: null, ageMinutes: null }, { chg1h: -88 }, { jupState: "diverge", jupGapPct: 140.2 }, { jupState: "no-reliable-price" }, { jupState: "failed" }, { jupState: "unchecked" },
    { sells1h: null }, { sells1h: 0 }, { mintAuthorityActive: true }, { freezeAuthorityActive: true }, { securityCheckedAt: null, mintAuthorityActive: null, freezeAuthorityActive: null }, { top10Pct: null }, { lastRefreshAt: null }];
  const desks: Array<StepDesk | null> = [ON, null, { state: "off", btcVsVwap24hPct: -11.3 }, { state: "off", btcVsVwap24hPct: null }, { state: "unknown", btcVsVwap24hPct: null }];
  let worst = { n: 0, t: "" }, faces = 0;
  for (const verdict of ["ENTER", "WATCH", "PASS", null] as const) for (const code of [...Object.keys(VERDICT_CODE_TEXT), null]) for (const r of reads) for (const d of desks) for (const line of records) {
    const t = faceText(coinFace(coin({ ...r, verdict, verdictCode: code }), d, line, NOW)), n = words(t);
    faces++;
    if (n > worst.n) worst = { n, t };
    assert.ok(!BANNED.test(t) && !EMOJI.test(t) && !/undefined|NaN|null/.test(t), t);
  }
  assert.ok(faces > 10_000);
  assert.ok(worst.n <= 40, `${worst.n} words: ${worst.t}`);
  assert.ok(words(STEPS_NOTE) <= 40 && !BANNED.test(STEPS_NOTE));
});

test("a symbol is one short word on the face, whatever the coin calls itself", () => {
  assert.deepEqual(["WIFX", "BABY DOGE COIN TO THE MOON", "ABCDEFGHIJKLMNOPQRS", "", "  "].map(symbolShort), ["WIFX", "BABY…", "ABCDEFGHIJKLM…", "unnamed", "unnamed"]);
  const t = faceText(coinFace(coin({ symbol: "a b c d e f g h i j k l m n o p q r s t" }), ON, "x", NOW));
  assert.ok(words(t) <= 40, t);
});

test("nothing has to be typed: the size comes from the pool as it is now, and a saved bankroll can only make it smaller", () => {
  assert.deepEqual(ruleSize(null, poolLimit(300, 60_000)), { sizeUsd: 300, why: "the rule book's limit: 0.5% of the pool, at most $400" });
  assert.equal(poolLimit(300, 20_000), 100, "the pool shrank after the engine sized it");
  assert.equal(poolLimit(300, 200_000), 300, "a pool that grew waits for the engine");
  assert.equal(poolLimit(300, null), null);
  assert.equal(ruleSize(1_000, 300).sizeUsd, 28); // 1% of $1,000 over a 35% exit
  assert.equal(ruleSize(1_000_000, 300).sizeUsd, 300);
  assert.match(ruleSize(null, null).why, /^not read/);
  assert.match(ruleSize(null, poolLimit(300, 0)).why, /^none: the pool is too small/);
});

test("the copied prompt and the card count from one entry cap, also for a coin above the ceiling", () => {
  const big = coin({ marketCap: 1_300_000, fdv: 1_300_000 });
  const p = buildTradePrompt({ ...big, name: "Big", chain: "solana", tokenAddress: "m", pairAddress: "p", dexId: "d", vol5m: 1, vol1h: 1, vol24h: 1, chg5m: 1, chg24h: 1, rcLpLockedPct: null, rcRisks: [], rugFlags: [], boosted: false, pumpfunGraduate: false, pumpLive: false, narrativeHits: [], verdictReasons: [] }, "$300", CRYPTO_RULES, NOW);
  assert.match(p, /from entry at the \$1\.00M entry ceiling; the coin is above it now/);
  assert.match(p, /at 2x \(\$2\.00M cap\)/); assert.match(p, /at 4x \(\$4\.00M cap\)/); assert.match(p, /at -35% \(\$650K cap\)/);
  assert.match(p, /market cap \$1,300,000/, "the cap now is still told as it is");
  assert.equal(coinSteps(big, ON, "x", NOW)!.exit.split(",")[0], "$650K");
  assert.match(planLines(planEntryCap(big))[0].text, /\$2M cap/);
});

test("the exit moves up to the entry after the first trim: on the face, in the plan's lines and in the how-to", () => {
  assert.match(coinSteps(coin(), ON, "x", NOW)!.exit, /\$420K after trim/);
  assert.match(planLines(420_000).find((l) => l.kind === "stop")!.text, /after the first trim, all out back at the entry cap/);
  assert.match(readFileSync(new URL("../../client/src/components/CryptoHowTo.tsx", import.meta.url), "utf8"), /After the first trim that moves up to the cap at entry/);
});

test("every typed box on the Crypto tab is kept, and sits behind a tap", () => {
  const src = (f: string) => readFileSync(new URL(`../../client/src/components/${f}.tsx`, import.meta.url), "utf8");
  const inside = (s: string, box: string, ids: string[]) => {
    const at = s.indexOf(`data-testid="${box}"`), end = s.indexOf("</details>", at);
    assert.ok(at > 0 && end > at, `no ${box}`);
    assert.ok(!/<details[^>]*\bopen\b/.test(s.slice(s.lastIndexOf("<details", at), at + 60)), `${box} starts closed`);
    for (const id of ids) assert.ok(s.slice(at, end).includes(id), `${id} is not in ${box}`);
    return (s.slice(at, end).match(/<(input|Input|select|textarea)\s/g) ?? []).length;
  };
  const all = (s: string) => (s.match(/<(input|Input|select|textarea)\s/g) ?? []).length;
  const p = src("CryptoPanel"), d = src("CoinDesk"), m = src("MemeStructure");
  assert.equal(inside(p, "crypto-autopsy-box", ["crypto-autopsy-input", "crypto-autopsy-run"]), 1); assert.equal(all(p), 1);
  assert.equal(inside(d, "crypto-bankroll-box", ["crypto-bankroll-input"]), 1); assert.equal(all(d), 1);
  const n = inside(m, "community-add-box", ["community-add-address", "community-add-label"]) + inside(m, "cost-box", ["cost-size", "cost-liq", "cost-preset", "cost-trades"]) + inside(m, "rotation-box", ["rotation-capture", "rotation-cost"]);
  assert.equal(n, 11); assert.equal(all(m), 11);
});

// ─── exit arithmetic, by hand ─────────────────────────────────────────────
// The book: 0.25% pool fee + 1% app fee and $0.25 on every leg; each side of the pool is half its size (Q).
// In:  x = 100 × 0.9875 − 0.25 = 98.50 reaches the pool; it holds v0 = Q·x / (Q + x) of value.
// Out: a slice worth v returns Q2·v / (Q2 + v) × 0.9875 − 0.25.
const walk = (cap: number, pool: number, path: Array<[number, number]>): PlanState => path.reduce((s, [mcap, liquidity], i) => advancePlan(s, { at: (i + 1) * 60_000, mcap, liquidity }), newPlanState(cap, pool, 0, "t")!);
const near = (a: number | null, b: number) => assert.ok(a != null && Math.abs(a - b) < 0.005, `${a} against ${b} by hand`);

test("by hand, coin 1: trims at 2x and 4x, then back under the entry", () => {
  // $400K cap, $60K pool: Q = 30,000, v0 = 30,000 × 98.5 / 30,098.5 = 98.1777.
  // Half at 2x, $84K pool: v = 98.1777 → 42,000v/(42,000 + v) = 97.9487 → ×0.9875 − 0.25 = 96.4743.
  // Quarter at 4x, $120K pool: v = 98.1777 → 98.0173 → 96.5420. Quarter at 0.95x, $58K pool: v = 23.3172 → 23.2985 → 22.7572.
  // Out 215.7736 against 100 in.
  const s = walk(400_000, 60_000, [[820_000, 84_000], [1_650_000, 120_000], [380_000, 58_000]]);
  assert.deepEqual(s.fills.map((f) => [f.kind, f.multiple, f.share]), [["trim", 2, 0.5], ["trim", 4, 0.25], ["stop", 0.95, 0.25]]);
  near(planReturnPct(s), 115.7736);
  assert.deepEqual(planLines(400_000).slice(0, 4).map((l) => l.text), ["Trim half at 2x ($800K cap)", "Trim quarter at 4x ($1.6M cap)", "The rest (25%) out at $5M cap (12.5x)", "All out 35% down ($260K cap); after the first trim, all out back at the entry cap"]);
});

test("by hand, coin 2: it goes to zero, before any trim and after the first one", () => {
  // Straight to zero: the exit level is never met on the way, nothing comes back: −100%, not −35%.
  assert.equal(planReturnPct(walk(300_000, 40_000, [[0, 0]])), -100);
  // $40K pool: v0 = 20,000 × 98.5 / 20,098.5 = 98.0173. Half at 2x on a $56K pool: v = 98.0173 → 97.6753 → × 0.9875 − 0.25 = 96.2044; the rest returns 0.
  const s = walk(300_000, 40_000, [[630_000, 56_000], [0, 0]]);
  assert.deepEqual(s.fills.map((f) => [f.kind, f.multiple, f.share]), [["trim", 2, 0.5], ["liquidityStop", 0, 0.5]]);
  near(planReturnPct(s), -3.7956);
  // The cap still quoted while the pool is gone: worth nothing all the same.
  assert.equal(planReturnPct(walk(300_000, 40_000, [[290_000, 0]])), -100);
  // The price feed going quiet is not a zero: the plan stays open and is later counted as unpriced.
  let q = newPlanState(300_000, 40_000, 0, "t")!; q = advancePlan(q, { at: 1, mcap: null, liquidity: null });
  assert.equal(planReturnPct(q), null);
  assert.equal(planSummary([q], 49 * 3600_000).noData, 1);
});

test("by hand, coin 3: a thin pool, where the way out costs more than the exit level says", () => {
  // $8.5K pool, just over the $8K floor: the size is 0.5% of it, $42. A read at $150K (0.6x) with $6.6K left in the pool.
  assert.equal(Math.floor(Math.min(8_500 * CRYPTO_RULES.sizing.poolShare, CRYPTO_RULES.sizing.maxPositionUsd)), 42);
  const s = walk(250_000, 8_500, [[150_000, 6_600]]);
  assert.deepEqual(s.fills.map((f) => [f.kind, f.multiple]), [["stop", 0.6]]);
  near(planReturnPct(s), -44.1919);   // the record's $100: v0 = 96.2688, v = 57.7613 → 56.7677 → 55.8081
  near(planReturnPct(s, 42), -43.4217); // the rule's own $42: x = 41.225, v0 = 40.8290, v = 24.4974 → 24.3169 → 23.7629
  assert.ok(planReturnPct(s, 42)! < -40, "worse than the 40% fall itself, and than the 35% exit level");
  // Three-tenths of the pool gone closes the plan even while the price holds.
  assert.equal(walk(250_000, 8_500, [[250_000, 5_950]]).fills[0].kind, "liquidityStop");
  assert.equal(walk(250_000, 8_500, [[250_000, 5_951]]).fills.length, 0);
});

test("caps print short and never as zero when unread", () => {
  assert.deepEqual([64_500, 99_960, 840_000, 999_600, 1_680_000, 5_000_000, null].map(capShort), ["$64.5K", "$100K", "$840K", "$1M", "$1.68M", "$5M", "not read"]);
});
