// The direction call: votes by stated rules, a 0-100 score that is said not to be a probability, a grade, and a record.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tickerLean, rsi, gradeLean, summarizeLeans, LEAN_WEIGHTS, volStress, leanPlain, type LeanInput } from "../../shared/tickerLean";

const rising = Array.from({ length: 40 }, (_, k) => 80 + k * 0.5 + (k % 3 === 0 ? -0.6 : 0.2));
const base: LeanInput = { spot: 101, closes: rising, todayPct: 2.4, volumePace: 1.8, ceiling: 110, floor: 97, gammaBelowOverAbove: 2, pricedMiddle: 102, flowUp: 3e6, flowDown: 1e6, strength5: 4, marketPct: 0.6, vixPct: -3 };

test("the weights sum to one; RSI needs fifteen closes and reads 100 on a straight rise", () => {
  assert.ok(Math.abs(Object.values(LEAN_WEIGHTS).reduce((s, x) => s + x, 0) - 1) < 1e-9);
  assert.equal(rsi([1, 2, 3]), null);
  assert.equal(rsi(Array.from({ length: 20 }, (_, k) => 100 + k)), 100);
  const flat = rsi(Array.from({ length: 30 }, (_, k) => 100 + (k % 2 ? 1 : -1)))!;
  assert.ok(flat > 40 && flat < 60, String(flat));
});

test("inputs that agree give a graded call; the headline says score, grade and how much was read, and never a chance", () => {
  const l = tickerLean(base);
  assert.equal(l.direction, "up");
  assert.ok(l.score > 60 && l.score <= 100, String(l.score));
  assert.equal(l.grade, "A");
  assert.equal(l.read, 8, "gamma weight and option pricing do not vote yet");
  assert.match(l.headline, /^Leans up: \d+ of 100, grade A \(\d+% of the read weight agrees; 8 of 14 inputs read\)\.$/);
  assert.match(l.note, /not a probability/);
  assert.doesNotMatch(l.headline, /chance|probab|likely|buy|sell/i);
  const votes = Object.fromEntries(l.votes.map((x) => [x.key, x.vote]));
  assert.ok((votes.volume as number) > 0 && (votes.gammaRoom as number) > 0 && (votes.flow as number) === 0.5);
  // The mirror image leans down.
  const falling = rising.map((x) => 200 - x);
  const d = tickerLean({ spot: 99, closes: falling, todayPct: -2.4, volumePace: 1.8, ceiling: 103, floor: 90, gammaBelowOverAbove: 0.5, pricedMiddle: 98, flowUp: 1e6, flowDown: 3e6, strength5: -4, marketPct: -0.6, vixPct: 3 });
  assert.equal(d.direction, "down");
  assert.ok(d.score < 40);
});

test("mixed inputs give no lean; a stretched RSI votes less; light volume votes nothing; too few inputs give no call", () => {
  const mixed = tickerLean({ ...base, todayPct: -0.2, volumePace: 0.7, ceiling: 102, floor: 90, gammaBelowOverAbove: 0.4, pricedMiddle: 100, flowUp: 1e6, flowDown: 2.5e6, strength5: -3, marketPct: -0.8, vixPct: 4 });
  assert.ok(Math.abs(mixed.score - 50) < 20, String(mixed.score));
  assert.equal(tickerLean({ ...base, volumePace: 0.6 }).votes.find((x) => x.key === "volume")!.vote, 0);
  const hot = Array.from({ length: 40 }, (_, k) => 80 + k * 1.5);
  const stretched = tickerLean({ ...base, spot: 142, closes: hot }).votes.find((x) => x.key === "rsi")!;
  assert.match(stretched.why, /stretched up/);
  assert.equal(stretched.vote, 0, "RSI 100 has faded to no vote");
  const thin = tickerLean({ spot: 50, closes: [49, 50], todayPct: null, volumePace: null, ceiling: null, floor: null, gammaBelowOverAbove: null, pricedMiddle: null, flowUp: null, flowDown: null, strength5: 1, marketPct: 0.5, vixPct: null });
  assert.deepEqual([thin.direction, thin.grade, thin.score], ["none", null, 50]);
  assert.match(thin.headline, /^No call: only 2 of 14 inputs could be read \(4 needed\)\.$/);
  assert.ok(thin.votes.every((x) => x.why.length > 0), "every input says why, read or not");
});

test("the record: right, wrong or flat against the next close, as counts", () => {
  assert.equal(gradeLean("up", 100, 101), "right");
  assert.equal(gradeLean("up", 100, 99), "wrong");
  assert.equal(gradeLean("down", 100, 99), "right");
  assert.equal(gradeLean("down", 100, 100.2), "flat");
  assert.equal(summarizeLeans([{ direction: "up", outcome: "not graded" }], "SNDK"), "Record of these calls for SNDK: not measured yet. None graded. 1 could not be graded (not read again in time).");
  const self = tickerLean({ ...base, marketIsSelf: true }).votes.find((x) => x.key === "market")!;
  assert.deepEqual([self.vote, /already counted/.test(self.why)], [null, true]);
  const early = tickerLean({ ...base, volumePace: null, volumeWhy: "not read before 10:30 AM ET (the open carries more than its share of the day's volume)" }).votes.find((x) => x.key === "volume")!;
  assert.match(early.why, /^not read before 10:30 AM ET/);
  for (const k of ["gammaWeight", "pricing"] as const) assert.equal(tickerLean(base).votes.find((x) => x.key === k)!.vote, null);
  assert.match(summarizeLeans([], "SNDK"), /^Record of these calls for SNDK: not measured yet\. A call is saved/);
  assert.equal(summarizeLeans([{ direction: "up", outcome: null }, { direction: "none", outcome: null }], "SNDK"), "Record of these calls for SNDK: not measured yet. 1 saved, waiting for the next session's close.");
  assert.equal(summarizeLeans([{ direction: "up", outcome: "right" }, { direction: "down", outcome: "wrong" }, { direction: "up", outcome: "flat" }, { direction: "up", outcome: null }], "every ticker read"),
    "Record of these calls for every ticker read: right in 1 and wrong in 1 of 2 decided (1 more closed flat). Too few to read (under 20). 1 more waiting.");
});

test("the sector fund and the volatility curve vote, and say so when they were not read", () => {
  const closes = Array.from({ length: 30 }, (_, k) => 100 + k * 0.5);
  const base: LeanInput = { spot: 116, closes, todayPct: 1, volumePace: null, ceiling: null, floor: null, gammaBelowOverAbove: null, pricedMiddle: null, flowUp: null, flowDown: null, strength5: 2, marketPct: 0.5, vixPct: -2 };
  const bare = tickerLean(base);
  const by = (l: ReturnType<typeof tickerLean>, k: string) => l.votes.find((x) => x.key === k)!;
  assert.equal(by(bare, "sector").vote, null);
  assert.match(by(bare, "sector").why, /no sector on the desk's list/);
  assert.equal(by(bare, "volRegime").vote, null);
  const full = tickerLean({ ...base, sector5: 1.5, sectorFund: "SMH", sectorName: "semiconductors", vix: 16.4, vix3m: 20, vvix: 95 });
  assert.equal(by(full, "sector").vote, 0.5);
  assert.equal(by(full, "sector").why, "SMH (semiconductors) +1.5% against SPY over 5 sessions");
  // 16.4 / 20 = 0.82: ten points under the 0.92 neutral line is a full up vote.
  assert.ok(Math.abs((by(full, "volRegime").vote as number) - 1) < 1e-9);
  assert.match(by(full, "volRegime").why, /^30-day fear gauge 16\.4 against 20\.0 for three months \(82% of it\); VVIX 95$/);
  // Above its three-month reading it votes down.
  assert.ok((by(tickerLean({ ...base, vix: 26, vix3m: 24 }), "volRegime").vote as number) < 0);
});

test("a stressed volatility market holds the grade at B and says why; a calm one leaves it", () => {
  const closes = Array.from({ length: 30 }, (_, k) => 100 + k * 0.5);
  const base: LeanInput = { spot: 118, closes, todayPct: 1.5, volumePace: 2, ceiling: 130, floor: 116, gammaBelowOverAbove: null, pricedMiddle: null, flowUp: null, flowDown: null, strength5: 4, marketPct: 1, vixPct: -4, sector5: 2, sectorFund: "XLK", sectorName: "technology" };
  const calm = tickerLean({ ...base, vvix: 90 });
  assert.equal(calm.grade, "A");
  assert.equal(calm.gradeCap, null);
  const hot = tickerLean({ ...base, vvix: 125 });
  assert.equal(hot.score, calm.score);
  assert.equal(hot.grade, "B");
  assert.equal(hot.gradeCap, "Grade held at B (it would be A): VVIX is 125 (120 or more).");
  assert.match(hot.headline, /grade B/);
  assert.equal(volStress({ vix: 25, vix3m: 22, vvix: null })!.why, "the 30-day fear gauge (25.0) is above its three-month reading (22.0)");
  assert.equal(volStress({ vix: null, vix3m: null, vvix: null }), null);
});

test("the plain version: one sentence, up to three reasons for, one against, and what one input turning would do", () => {
  const closes = Array.from({ length: 30 }, (_, k) => 100 + k * 0.5);
  const l = tickerLean({ spot: 118, closes, todayPct: 1.5, volumePace: null, ceiling: null, floor: null, gammaBelowOverAbove: null, pricedMiddle: null, flowUp: null, flowDown: null, strength5: -3, marketPct: 1, vixPct: -4 });
  const p = leanPlain(l, "TEST");
  assert.equal(l.direction, "up");
  assert.match(p.sentence, /^TEST leans up right now: a (slight|clear|strong) lean \(\d+ of 100, where 50 is the middle\)\.$/);
  assert.ok(p.forIt.length >= 1 && p.forIt.length <= 3);
  assert.ok(p.forIt.every((x) => (x.vote as number) > 0));
  assert.equal(p.against!.key, "strength");
  // The stated "would be" score is the same average with the heaviest agreeing vote turned.
  const top = p.forIt[0], read = l.votes.filter((x) => x.vote != null), w = read.reduce((s, x) => s + x.weight, 0);
  const sc = Math.round(50 + 50 * read.reduce((s, x) => s + x.weight * (x === top ? -(x.vote as number) : (x.vote as number)), 0) / w);
  assert.ok(p.change!.includes(`the score would be ${sc} of 100`));
  assert.ok(sc < l.score);
  const flat = tickerLean({ spot: 107.3, closes, todayPct: 0, volumePace: null, ceiling: null, floor: null, gammaBelowOverAbove: null, pricedMiddle: null, flowUp: null, flowDown: null, strength5: 0, marketPct: 0, vixPct: 0 });
  if (flat.direction === "none") { const q = leanPlain(flat, "TEST"); assert.match(q.sentence, /^No clear lean on TEST right now/); assert.equal(q.change, null); assert.equal(q.strength, null); }
  const thin = leanPlain(tickerLean({ spot: 100, closes: [99, 100], todayPct: null, volumePace: null, ceiling: null, floor: null, gammaBelowOverAbove: null, pricedMiddle: null, flowUp: null, flowDown: null, strength5: null, marketPct: null, vixPct: null }), "TEST");
  assert.match(thin.sentence, /^No call on TEST right now/);
});

test("the plain version never says 'still' when turning the heaviest input would reverse the call", () => {
  const closes = Array.from({ length: 30 }, () => 100);
  let seen = 0;
  for (const spot of [80, 90, 95, 105, 110, 125]) {
    const x = tickerLean({ spot, closes, todayPct: 0, volumePace: null, ceiling: null, floor: null, gammaBelowOverAbove: null, pricedMiddle: null, flowUp: null, flowDown: null, strength5: null, marketPct: null, vixPct: null, sector5: spot > 100 ? -3 : 3, sectorFund: "XLK", sectorName: "technology", vix: 20, vix3m: 20 });
    const c = leanPlain(x, "TEST").change;
    if (!c) continue;
    seen++;
    const m = c.match(/the score would be (\d+) of 100: (.+)\.$/)!;
    const sc = Number(m[1]), side = sc >= 58 ? "up" : sc <= 42 ? "down" : null;
    assert.equal(m[2], side == null ? "no lean" : side === x.direction ? `still a lean ${side}` : `a lean ${side} instead`);
  }
  assert.ok(seen > 0);
});

test("the gamma regime has no vote and moves the weight of trend, momentum and RSI; charm and vanna vote from the map's model", () => {
  const closes = Array.from({ length: 30 }, (_, k) => 100 + k * 0.5);
  const base: LeanInput = { spot: 118, closes, todayPct: 1, volumePace: null, ceiling: null, floor: null, gammaBelowOverAbove: null, pricedMiddle: null, flowUp: null, flowDown: null, strength5: -3, marketPct: -0.5, vixPct: -5 };
  const by = (l: ReturnType<typeof tickerLean>, k: string) => l.votes.find((x) => x.key === k)!;
  const none = tickerLean(base);
  assert.equal(by(none, "gammaWeight").why, "gamma map not read");
  assert.equal(by(none, "charm").vote, null);
  assert.equal(by(none, "trend").weight, LEAN_WEIGHTS.trend);
  const long = tickerLean({ ...base, dealerGamma: 0.6 }), short = tickerLean({ ...base, dealerGamma: -0.6 });
  assert.equal(by(long, "gammaWeight").vote, null);
  assert.match(by(long, "gammaWeight").why, /net long gamma in the model \(60% of the gamma across the whole map, net; not the reading at the price alone\).*count less$/);
  assert.match(by(short, "gammaWeight").why, /net short gamma.*count more$/);
  for (const k of ["trend", "momentum", "rsi"] as const) {
    assert.ok(Math.abs(by(long, k).weight - LEAN_WEIGHTS[k] * 0.7) < 1e-12);
    assert.ok(Math.abs(by(short, k).weight - LEAN_WEIGHTS[k] * 1.3) < 1e-12);
  }
  assert.equal(by(long, "strength").weight, LEAN_WEIGHTS.strength);
  // The up-trending inputs count less under long gamma, so the same inputs score lower than under short gamma.
  assert.ok(long.score < none.score && none.score < short.score);
  // Charm: dealers' delta falling over the day (negative) has them buying, an up vote.
  assert.equal(by(tickerLean({ ...base, dealerCharm: -0.4 }), "charm").vote, 0.4);
  assert.match(by(tickerLean({ ...base, dealerCharm: -0.4 }), "charm").why, /dealers buying over the next day \(net 40% of the map's charm\)/);
  assert.equal(by(tickerLean({ ...base, dealerCharm: 0.4 }), "charm").vote, -0.4);
  // Vanna: positive with volatility falling is buying; with volatility rising, selling; without the gauge, no vote.
  assert.equal(by(tickerLean({ ...base, dealerVanna: 0.5 }), "vanna").vote, 0.5);
  assert.equal(by(tickerLean({ ...base, dealerVanna: 0.5, vixPct: 5 }), "vanna").vote, -0.5);
  assert.equal(by(tickerLean({ ...base, dealerVanna: 0.5, vixPct: null }), "vanna").vote, null);
  assert.ok(Math.abs(Object.values(LEAN_WEIGHTS).reduce((s2, x) => s2 + x, 0) - 1) < 1e-9);
});

test("option flow votes only above a floor of contracts and dollars, with a small weight; option pricing never votes", () => {
  const closes = Array.from({ length: 30 }, (_, k) => 100 + k * 0.5);
  const base: LeanInput = { spot: 116, closes, todayPct: 1, volumePace: null, ceiling: null, floor: null, gammaBelowOverAbove: null, pricedMiddle: 110, flowUp: null, flowDown: null, strength5: 2, marketPct: 0.5, vixPct: -2 };
  const by = (l: ReturnType<typeof tickerLean>, k: string) => l.votes.find((x) => x.key === k)!;
  assert.equal(by(tickerLean(base), "flow").vote, null);
  assert.equal(by(tickerLean({ ...base, flowWhy: "unusual option activity not read just now" }), "flow").why, "unusual option activity not read just now");
  const big = tickerLean({ ...base, flowUp: 11.4e6, flowDown: 59.1e6, flowContracts: 68 });
  assert.ok(Math.abs((by(big, "flow").vote as number) - (11.4 - 59.1) / 70.5) < 1e-9);
  assert.match(by(big, "flow").why, /^unusual contracts expiring within 15 days: \$11\.4M last traded as a call at the ask or a put at the bid, \$59\.1M as a put at the ask or a call at the bid \(one print per contract; it does not say who traded or why\)$/);
  assert.equal(by(big, "flow").weight, 0.05);
  // Too few contracts, or too few dollars: no vote, and it says so.
  assert.equal(by(tickerLean({ ...base, flowUp: 3e6, flowDown: 1e6, flowContracts: 4 }), "flow").vote, null);
  assert.match(by(tickerLean({ ...base, flowUp: 0.9e6, flowDown: 0.9e6, flowContracts: 20 }), "flow").why, /^too little to count \(under 5 unusual near-dated contracts or under \$2M placed at the bid or ask\)$/);
  assert.equal(by(big, "pricing").vote, null);
  assert.equal(by(big, "pricing").weight, 0);
  assert.match(by(big, "pricing").why, /^does not vote: /);
  assert.ok(Math.abs(Object.values(LEAN_WEIGHTS).reduce((s2, x) => s2 + x, 0) - 1) < 1e-9);
});
