// The direction call for one ticker.
//
// Owner, 2026-12-03: "we should be a lot more confident in the direction ... upside velocity due to volume
// increasing, RSI, the gamma map, charm, vanna, SPX flows ... a more graded outlook ... it doesn't matter if
// you're right or wrong, it just matters that we're using a system". This replaces the earlier rule of no
// score and no direction on the ticker read, by the owner's instruction.
//
// How it works: each input casts a vote from -1 (down) to +1 (up) by a stated rule, with a stated weight.
// The lean is the weighted average of the votes that could be read, shown as 0 to 100 (50 is no lean). The
// grade says how much of the weight agrees with the lean. Inputs that could not be read are listed as that
// and take no part.
//
// What it is not: a probability. "68 of 100" is a score from hand-set rules and weights. Each call is saved
// and graded against the next session's close; only that record can say how often a given score was right,
// and the card shows the record beside the call. Charm and vanna do not vote yet: their sign conventions
// are to be checked first. Pure, no I/O.

import { levelCalcWord } from "./levelPlainName";
import { etDate, isCovered, isRegularSessionOpen, isTradingDay, nextTradingDay, sessionOpenMs } from "./exchangeCalendar";
import { fullDate } from "./fullDate";
import { etDayTimeLabel, etFullLabel } from "./etTime";

export type VoteKey = "trend" | "momentum" | "rsi" | "volume" | "gammaRoom" | "gammaWeight" | "pricing" | "flow" | "strength" | "market" | "sector" | "volRegime" | "charm" | "vanna";
export interface Vote { key: VoteKey; name: string; weight: number; vote: number | null; why: string }

/** Hand-set weights. They sum to 1 across all inputs; a missing input's weight is left out of the average. */
export const LEAN_WEIGHTS: Record<VoteKey, number> = {
  trend: 0.15, momentum: 0.13, rsi: 0.08, volume: 0.1, gammaRoom: 0.1, gammaWeight: 0, pricing: 0, flow: 0.05, strength: 0.09, market: 0.1, sector: 0.07, volRegime: 0.05, charm: 0.04, vanna: 0.04,
};
/** Inputs that can vote (weight above zero). Gamma regime and Option pricing are listed with what they read but never vote. */
export const LEAN_VOTING = Object.values(LEAN_WEIGHTS).filter((w) => w > 0).length;
/** From this far from 50 the card says "leans"; inside it, "no lean". Hand-set. */
export const LEAN_BAND = 8;
/** Fewer inputs read than this: no call at all. Hand-set. */
export const LEAN_MIN_READ = 4;

const clamp = (x: number) => Math.max(-1, Math.min(1, x));
const pc = (x: number) => `${x >= 0 ? "+" : "-"}${Math.abs(x).toFixed(1)}%`;

/** Wilder's RSI over `n` sessions from closes (oldest first); null with too few. */
export function rsi(closes: readonly number[], n = 14): number | null {
  if (closes.length < n + 1) return null;
  let up = 0, dn = 0;
  for (let k = 1; k <= n; k++) { const d = closes[k] - closes[k - 1]; if (d >= 0) up += d; else dn -= d; }
  up /= n; dn /= n;
  for (let k = n + 1; k < closes.length; k++) { const d = closes[k] - closes[k - 1]; up = (up * (n - 1) + Math.max(d, 0)) / n; dn = (dn * (n - 1) + Math.max(-d, 0)) / n; }
  return dn === 0 ? 100 : 100 - 100 / (1 + up / dn);
}

export interface LeanInput {
  spot: number;
  /** Settled daily closes, oldest first (the price's own session is not in it). */
  closes: readonly number[];
  /** Today's change, percent. */
  todayPct: number | null;
  /** Today's volume against the 20-session average at the same point of the day (1 = on pace); null when not read. */
  volumePace: number | null;
  /** Why the volume pace was not read, when there is a specific reason. */
  volumeWhy?: string | null;
  ceiling: number | null; floor: number | null;
  /** Hedging dollars mapped below the price against above (the map's own figure); >1 means heavier below. */
  gammaBelowOverAbove: number | null;
  /** The middle of this week's option-implied distribution. */
  pricedMiddle: number | null;
  flowUp: number | null; flowDown: number | null;
  /** Ticker minus SPY, percent, over 5 sessions. */
  strength5: number | null;
  /** SPY's change today and the fear gauge's change today, percent. */
  marketPct: number | null; vixPct: number | null;
  /** True for SPY, QQQ and the S&P 500 index: the market's move is their own and must not be counted twice. */
  marketIsSelf?: boolean;
  /** The ticker's sector fund against SPY over 5 sessions, percent, with the fund and sector named; null when not read. */
  sector5?: number | null; sectorFund?: string | null; sectorName?: string | null;
  /** Why there is no sector reading, when there is a specific reason. */
  sectorWhy?: string | null;
  /** The fear gauge (30-day), its three-month reading and the gauge of its own swings (VVIX); null when not read. */
  vix?: number | null; vix3m?: number | null; vvix?: number | null;
  /**
   * The gamma map's net over its gross for gamma, charm and vanna, each from -1 to 1, in the map's own
   * model (dealers taken as long every call and short every put; nobody outside the dealers knows their
   * real book). Null when the map was not read.
   */
  dealerGamma?: number | null; dealerCharm?: number | null; dealerVanna?: number | null;
  /** Unusual near-dated contracts counted for the flow vote, and why there is no reading when there is none. */
  flowContracts?: number | null; flowWhy?: string | null;
}

/** The flow vote needs at least this many unusual near-dated contracts and this many dollars placed at the bid or ask. Hand-set. */
export const FLOW_MIN_CONTRACTS = 5;
export const FLOW_MIN_DOLLARS = 2_000_000;

/** How far the gamma regime moves the weights of trend, momentum and RSI: at a full net reading, by this share. Hand-set. */
export const GAMMA_REGIME_SHIFT = 0.5;

/** The curve reading where the volatility vote is zero: the 30-day gauge at this share of the three-month one. Hand-set. */
export const VOL_CURVE_NEUTRAL = 0.92;
/** From this VVIX the volatility market counts as stressed. Hand-set. */
export const VVIX_STRESS = 120;
/** Stressed: the 30-day gauge above the three-month one, or VVIX at or above its line. Null when neither could be read. */
export function volStress(i: Pick<LeanInput, "vix" | "vix3m" | "vvix">): { stressed: boolean; why: string } | null {
  const curve = i.vix != null && i.vix3m != null && i.vix > 0 && i.vix3m > 0 ? i.vix / i.vix3m : null;
  if (curve == null && i.vvix == null) return null;
  const parts: string[] = [];
  if (curve != null && curve > 1) parts.push(`the 30-day fear gauge (${(i.vix as number).toFixed(1)}) is above its three-month reading (${(i.vix3m as number).toFixed(1)})`);
  if (i.vvix != null && i.vvix >= VVIX_STRESS) parts.push(`VVIX is ${i.vvix.toFixed(0)} (${VVIX_STRESS} or more)`);
  return { stressed: parts.length > 0, why: parts.join(" and ") };
}

export interface Lean {
  score: number;                       // 0..100, 50 = no lean
  direction: "up" | "down" | "none";
  grade: "A" | "B" | "C" | null;
  /** Set when the grade was held down by the volatility rule; says why. */
  gradeCap?: string | null;
  /** Share of the read weight that votes the lean's way. */
  agreement: number | null;
  votes: Vote[];
  read: number; total: number;
  headline: string;
  note: string;
}

export const LEAN_NOTE =
  "A score from stated rules and hand-set weights, not a probability: 50 is no lean, and 68 does not mean a 68% chance. Each input votes up or down by its own rule and the score is their weighted average. Two of the fourteen listed never vote: Gamma regime (it only changes how much trend, momentum and RSI count) and Option pricing. So a complete read is 12 of 12. Every call is saved at the first read of a regular session and graded against the next session's close, measured from the price when the call was saved; the record below is the only measure of how often a score like this has been right. The sector vote reads the ticker's sector fund against SPY; a ticker with no sector on the desk's list has none. The volatility vote reads the 30-day fear gauge against its three-month reading: well below it votes up, above it votes down. While the volatility market is stressed (the 30-day gauge above the three-month one, or VVIX at 120 or more) the grade is held at B at most: a hand-set rule, not a measured one. Charm and vanna vote from the gamma map's own model, which takes dealers as long every call and short every put; nobody outside the dealers knows their real book, so these two carry small weights. The gamma regime does not vote: a net long reading takes weight off trend, momentum and RSI (in the model, dealer hedging then leans against moves) and a net short one adds to it. Option flow votes with a small weight from unusual contracts expiring within 15 days, each filed by its last trade only, which is one print and does not say who traded or why. Option pricing does not vote: option prices sit lower than the stock price for almost every volatile stock, so alone they do not point a direction.";

export function tickerLean(i: LeanInput): Lean {
  const c = i.closes.filter((v) => Number.isFinite(v) && v > 0);
  const v: Vote[] = [];
  const add = (key: VoteKey, name: string, vote: number | null, why: string) => v.push({ key, name, weight: LEAN_WEIGHTS[key], vote: vote == null || !Number.isFinite(vote) ? null : clamp(vote), why });

  // Trend: the price against its 20-session average; 5% away is a full vote.
  if (c.length >= 20) { const avg = c.slice(-20).reduce((s, x) => s + x, 0) / 20; const d = (i.spot / avg - 1) * 100; add("trend", "Trend", d / 5, `price is ${pc(d)} from its 20-session average`); }
  else add("trend", "Trend", null, "fewer than 20 settled sessions");
  // Momentum: the 5-session change; 8% is a full vote.
  if (c.length >= 5) { const d = (i.spot / c[c.length - 5] - 1) * 100; add("momentum", "Momentum", d / 8, `${pc(d)} over 5 sessions`); }
  else add("momentum", "Momentum", null, "fewer than 5 settled sessions");
  // RSI: above 50 votes up, but stretched readings vote less (above 70 or under 30 the vote fades to zero at 85 and 15).
  const r = rsi([...c, i.spot]);
  if (r != null) { const base = (r - 50) / 20; const fade = r > 70 ? Math.max(0, (85 - r) / 15) : r < 30 ? Math.max(0, (r - 15) / 15) : 1; add("rsi", "RSI (14)", clamp(base) * fade, `RSI ${r.toFixed(0)}${r > 70 ? ", stretched up" : r < 30 ? ", stretched down" : ""}`); }
  else add("rsi", "RSI (14)", null, "fewer than 15 settled sessions");
  // Volume: heavy volume votes with today's move, light volume votes nothing.
  if (i.volumePace != null && i.todayPct != null) { const heavy = clamp((i.volumePace - 1) / 1); add("volume", "Volume", Math.max(0, heavy) * Math.sign(i.todayPct) * Math.min(1, Math.abs(i.todayPct) / 2), `volume ${i.volumePace.toFixed(1)}x its 20-session pace on a ${pc(i.todayPct)} day`); }
  else add("volume", "Volume", null, i.volumeWhy ?? "volume pace not read");
  // Gamma room: more room to the ceiling than to the floor votes up.
  if (i.ceiling != null && i.floor != null && i.ceiling > i.spot && i.floor < i.spot) { const upRoom = i.ceiling - i.spot, dnRoom = i.spot - i.floor; add("gammaRoom", "Gamma map: room", (upRoom - dnRoom) / (upRoom + dnRoom), `${((upRoom / i.spot) * 100).toFixed(1)}% to the ${levelCalcWord("map-calming-above")}, ${((dnRoom / i.spot) * 100).toFixed(1)}% to the ${levelCalcWord("map-swing-below")}`); }
  else add("gammaRoom", "Gamma map: room", null, `no ${levelCalcWord("map-calming-above")} and ${levelCalcWord("map-swing-below")} around the price`);
  // Gamma weight does not vote: dollars mapped below the price are mostly puts, which in the model's own
  // convention is hedging that adds to moves, not support, so "heavier below" has no agreed direction yet.
  // The gamma regime has no direction of its own, so it does not vote. In the model, dealers who are net
  // long gamma hedge against moves and dealers who are net short hedge with them; so a long reading takes
  // weight off the inputs that follow the move (trend, momentum, RSI) and a short one adds to it. Applied
  // below, once all three are in.
  const g = i.dealerGamma != null && Number.isFinite(i.dealerGamma) ? clamp(i.dealerGamma) : null;
  if (g == null) add("gammaWeight", "Gamma regime", null, "gamma map not read");
  else {
    const share = `${Math.round(Math.abs(g) * 100)}% of the gamma across the whole map, net; not the reading at the price alone`;
    add("gammaWeight", "Gamma regime", null, Math.abs(g) < 0.1
      ? `no vote of its own: dealers about flat gamma in the model (${share}), weights unchanged`
      : g > 0
        ? `no vote of its own: dealers net long gamma in the model (${share}), where their hedging leans against moves; trend, momentum and RSI count less`
        : `no vote of its own: dealers net short gamma in the model (${share}), where their hedging adds to moves; trend, momentum and RSI count more`);
  }
  // Charm: how dealers' hedges drift over the next day with price and volatility unchanged. A net fall in
  // their delta means they buy shares to stay hedged (votes up); a net rise means they sell.
  if (i.dealerCharm != null && Number.isFinite(i.dealerCharm)) add("charm", "Charm (hedges over time)", -i.dealerCharm, `in the model, time passing alone has dealers ${i.dealerCharm < -0.05 ? "buying" : i.dealerCharm > 0.05 ? "selling" : "doing little"} over the next day (net ${Math.round(Math.abs(i.dealerCharm) * 100)}% of the map's charm)`);
  else add("charm", "Charm (hedges over time)", null, "gamma map not read");
  // Vanna: how dealers' hedges move when implied volatility moves. Net positive vanna with volatility
  // falling has them buying; with volatility rising, selling. The fear gauge's change today stands in for
  // the direction of volatility (a single stock's own implied volatility can differ).
  if (i.dealerVanna != null && Number.isFinite(i.dealerVanna) && i.vixPct != null) { const dir = clamp(-i.vixPct / 5); add("vanna", "Vanna (hedges and volatility)", clamp(i.dealerVanna) * dir, `in the model, with the fear gauge ${pc(i.vixPct)} today dealers are ${clamp(i.dealerVanna) * dir > 0.05 ? "buying" : clamp(i.dealerVanna) * dir < -0.05 ? "selling" : "doing little"} as volatility moves (net ${Math.round(Math.abs(i.dealerVanna) * 100)}% of the map's vanna)`); }
  else add("vanna", "Vanna (hedges and volatility)", null, i.dealerVanna == null ? "gamma map not read" : "the fear gauge's change today not read");
  // Option pricing does not vote: the middle of an option-implied distribution sits below the price by an
  // amount set by volatility alone (about 0.7% for a week at 100%), so it would lean down on every volatile name.
  add("pricing", "Option pricing", null, "does not vote: option prices sit lower than the stock price for almost every volatile stock, so on their own they do not point a direction");
  // Flow: among unusual contracts expiring within 15 days, the dollars whose last trade was a call at the
  // ask or a put at the bid against those whose last trade was a put at the ask or a call at the bid. Each
  // contract's whole session is filed by one print, so the weight is small and it needs a floor of both
  // contracts and dollars before it votes at all.
  const fu = i.flowUp, fd = i.flowDown, fn = i.flowContracts ?? null;
  if (fu != null && fd != null && fu + fd >= FLOW_MIN_DOLLARS && (fn == null || fn >= FLOW_MIN_CONTRACTS)) {
    const m = (x: number) => (x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : `$${Math.round(x / 1e3)}K`);
    add("flow", "Option flow", (fu - fd) / (fu + fd), `unusual contracts expiring within 15 days: ${m(fu)} last traded as a call at the ask or a put at the bid, ${m(fd)} as a put at the ask or a call at the bid (one print per contract; it does not say who traded or why)`);
  } else add("flow", "Option flow", null, fu == null || fd == null ? (i.flowWhy ?? "unusual option activity not read") : `too little to count (under ${FLOW_MIN_CONTRACTS} unusual near-dated contracts or under $${FLOW_MIN_DOLLARS / 1e6}M placed at the bid or ask)`);
  // Relative strength: against SPY over 5 sessions; 6 points is a full vote.
  if (i.strength5 != null) add("strength", "Against the market", i.strength5 / 6, `${pc(i.strength5)} against SPY over 5 sessions`);
  else add("strength", "Against the market", null, i.marketIsSelf ? "this is the market itself" : "comparison with SPY not read");
  // Market backdrop: SPY up and the fear gauge down votes up; 1% and 5% are full votes.
  if (i.marketIsSelf) add("market", "Market backdrop", null, "this is the market itself: its own move is already counted above");
  else if (i.marketPct != null) { const m = clamp(i.marketPct / 1), x = i.vixPct != null ? clamp(-i.vixPct / 5) : 0; add("market", "Market backdrop", i.vixPct != null ? (m + x) / 2 : m, `SPY ${pc(i.marketPct)} today${i.vixPct != null ? `, fear gauge ${pc(i.vixPct)}` : ""}`); }
  else add("market", "Market backdrop", null, "SPY's change today not read");

  // Sector: the sector fund against SPY over 5 sessions; 3 points is a full vote.
  if (i.sector5 != null && i.sectorFund) add("sector", "Its sector", i.sector5 / 3, `${i.sectorFund} (${i.sectorName ?? "sector fund"}) ${pc(i.sector5)} against SPY over 5 sessions`);
  else add("sector", "Its sector", null, i.sectorWhy ?? (i.marketIsSelf ? "this is the market itself" : "no sector on the desk's list for this ticker"));
  // Market volatility: the 30-day fear gauge against its three-month reading. At 92% of it the vote is zero;
  // ten points of the ratio either way is a full vote (below votes up, above votes down).
  if (i.vix != null && i.vix3m != null && i.vix > 0 && i.vix3m > 0) { const r = i.vix / i.vix3m; add("volRegime", "Market volatility", (VOL_CURVE_NEUTRAL - r) / 0.1, `30-day fear gauge ${i.vix.toFixed(1)} against ${i.vix3m.toFixed(1)} for three months (${Math.round(r * 100)}% of it)${i.vvix != null ? `; VVIX ${i.vvix.toFixed(0)}` : ""}`); }
  else add("volRegime", "Market volatility", null, "the three-month fear gauge was not read");

  if (g != null) for (const x of v) if (x.key === "trend" || x.key === "momentum" || x.key === "rsi") x.weight = LEAN_WEIGHTS[x.key] * (1 - GAMMA_REGIME_SHIFT * g);

  const got = v.filter((x) => x.vote != null);
  const w = got.reduce((s, x) => s + x.weight, 0);
  if (got.length < LEAN_MIN_READ || !(w > 0)) {
    return { score: 50, direction: "none", grade: null, agreement: null, votes: v, read: got.length, total: LEAN_VOTING, headline: `No call: only ${got.length} of ${LEAN_VOTING} inputs could be read (${LEAN_MIN_READ} needed).`, note: LEAN_NOTE };
  }
  const avg = got.reduce((s, x) => s + x.weight * (x.vote as number), 0) / w;
  const score = Math.round(50 + 50 * avg);
  const direction = score >= 50 + LEAN_BAND ? "up" as const : score <= 50 - LEAN_BAND ? "down" as const : "none" as const;
  const sign = direction === "up" ? 1 : direction === "down" ? -1 : 0;
  const agree = sign === 0 ? null : got.filter((x) => (x.vote as number) * sign > 0.05).reduce((s, x) => s + x.weight, 0) / w;
  const raw = agree == null ? null : agree >= 0.75 ? "A" as const : agree >= 0.55 ? "B" as const : "C" as const;
  const stress = volStress(i);
  const capped = raw === "A" && stress != null && stress.stressed;
  const grade = capped ? "B" as const : raw;
  const gradeCap = capped ? `Grade held at B (it would be A): ${(stress as { why: string }).why}.` : null;
  const headline = direction === "none"
    ? `No lean: ${score} of 100 (${got.length} of ${LEAN_VOTING} inputs read).`
    : `Leans ${direction}: ${score} of 100, grade ${grade} (${Math.round((agree as number) * 100)}% of the read weight agrees; ${got.length} of ${LEAN_VOTING} inputs read).`;
  return { score, direction, grade, gradeCap, agreement: agree, votes: v, read: got.length, total: LEAN_VOTING, headline, note: LEAN_NOTE };
}

// ── the record ───────────────────────────────────────────────────────────────────────────────────────────
export type LeanOutcome = "right" | "wrong" | "flat" | "not graded";
/** A call still ungraded this many days after it was saved is marked "not graded" and counted apart. */
export const LEAN_GIVE_UP_DAYS = 21;
/** A close within this percent of the saved price counts as flat: neither right nor wrong. Hand-set. */
export const LEAN_FLAT_PCT = 0.25;
export function gradeLean(direction: "up" | "down", spot: number, nextClose: number): LeanOutcome {
  const d = (nextClose / spot - 1) * 100;
  if (Math.abs(d) < LEAN_FLAT_PCT) return "flat";
  return (d > 0) === (direction === "up") ? "right" : "wrong";
}
export const LEAN_RECORD_MIN = 20;
export function summarizeLeans(rows: ReadonlyArray<{ direction: "up" | "down" | "none"; outcome: LeanOutcome | null }>, scope: string): string {
  const calls = rows.filter((r) => r.direction !== "none");
  const lostN = calls.filter((r) => r.outcome === "not graded").length;
  const graded = calls.filter((r) => r.outcome != null && r.outcome !== "not graded");
  const lost = lostN ? ` ${lostN} could not be graded (not read again in time).` : "";
  const head = `Record of these calls for ${scope}`;
  if (!calls.length) return `${head}: not measured yet. A call is saved at the first read in a regular session and graded against the next session's close.`;
  if (!graded.length) return `${head}: not measured yet. ${calls.length - lostN ? `${calls.length - lostN} saved, waiting for the next session's close.` : "None graded."}${lost}`;
  const right = graded.filter((r) => r.outcome === "right").length, wrong = graded.filter((r) => r.outcome === "wrong").length, flat = graded.length - right - wrong;
  const few = right + wrong < LEAN_RECORD_MIN ? ` Too few to read (under ${LEAN_RECORD_MIN}).` : "";
  const wait = `${calls.length - lostN > graded.length ? ` ${calls.length - lostN - graded.length} more waiting.` : ""}${lost}`;
  return `${head}: right in ${right} and wrong in ${wrong} of ${right + wrong} decided${flat ? ` (${flat} more closed flat)` : ""}.${few}${wait}`;
}

export interface LeanCounts { up: number; down: number; none: number; notMade: number; /** Trading sessions counted: the four together. */ n: number; since: string | null }
/**
 * How often each lean has been the saved one, over the sessions from the first saved call to `through` (today once a call
 * is saved in it, else the last finished session). A session with no saved call is "not made": the ticker was not opened
 * in it, or fewer than LEAN_MIN_READ inputs were read. The store keeps no row for either, so the two are not told apart,
 * and neither is counted as "none".
 */
export function countLeans(rows: ReadonlyArray<{ day: string; direction: "up" | "down" | "none" }>, today: string): LeanCounts {
  const c: LeanCounts = { up: 0, down: 0, none: 0, notMade: 0, n: 0, since: null }, by = new Map(rows.filter((r) => r.day <= today).map((r) => [r.day, r.direction]));
  const days = [...by.keys()].sort();
  if (!days.length) return c;
  c.since = days[0];
  for (const d of by.values()) c[d]++;
  for (let d = nextTradingDay(days[0]); d < today && isCovered(d); d = nextTradingDay(d)) if (!by.has(d)) c.notMade++;
  c.n = c.up + c.down + c.none + c.notMade;
  return c;
}
/** The counts as one line. Counts only: no share is given. */
export function leanCountLine(c: LeanCounts, scope: string): string {
  if (!c.n) return `Saved calls for ${scope}: none yet (n=0).`;
  return `Saved calls for ${scope} since ${fullDate(c.since!)}, on the rules in use: up ${c.up}, down ${c.down}, no lean ${c.none}, not made ${c.notMade} (n=${c.n} sessions). Not made: the ticker was not opened that session, or fewer than ${LEAN_MIN_READ} inputs were read.`;
}

// ── the plain version, for someone new to this ───────────────────────────────────────────────────────────
export interface LeanPlain {
  /** One sentence: which way and how firmly. */
  sentence: string;
  /** "slight" | "clear" | "strong" for a lean; null for none. From the score's distance from 50 (8, 16, 30). Hand-set. */
  strength: "slight" | "clear" | "strong" | null;
  /** Up to three inputs pulling the call's way, heaviest first, and the heaviest one pulling against. */
  forIt: Vote[]; against: Vote | null;
  /** What the score would be with the heaviest agreeing input turned the other way; null when there is no lean. */
  change: string | null;
}
const pull = (x: Vote) => x.weight * Math.abs(x.vote as number);
/** `live` false (the call is not from a live, fresh read: see leanLive) drops "right now" and puts the sentence in the past. */
export function leanPlain(l: Lean, name: string, live = true): LeanPlain {
  const now = live ? "right now" : "at the last read";
  const got = l.votes.filter((x) => x.vote != null && Math.abs(x.vote) > 0.05);
  if (!leanMade(l)) return { sentence: `No call on ${name} ${now}: too few inputs could be read.`, strength: null, forIt: [], against: null, change: null };
  if (l.direction === "none") {
    const up = got.filter((x) => (x.vote as number) > 0).sort((a, b) => pull(b) - pull(a)), dn = got.filter((x) => (x.vote as number) < 0).sort((a, b) => pull(b) - pull(a));
    return { sentence: live ? `No clear lean on ${name} right now: the inputs pull both ways and about cancel (${l.score} of 100, where 50 is the middle).` : `No clear lean on ${name} at the last read: the inputs pulled both ways and about cancelled (${l.score} of 100, where 50 is the middle).`, strength: null, forIt: up.slice(0, 2), against: dn[0] ?? null, change: null };
  }
  const sign = l.direction === "up" ? 1 : -1;
  const d = Math.abs(l.score - 50);
  const strength = d >= 30 ? "strong" as const : d >= 16 ? "clear" as const : "slight" as const;
  const forIt = got.filter((x) => (x.vote as number) * sign > 0).sort((a, b) => pull(b) - pull(a));
  const against = got.filter((x) => (x.vote as number) * sign < 0).sort((a, b) => pull(b) - pull(a))[0] ?? null;
  let change: string | null = null;
  const top = forIt[0];
  if (top) {
    // The same weighted average with that one vote's sign turned.
    const read = l.votes.filter((x) => x.vote != null);
    const w = read.reduce((s, x) => s + x.weight, 0);
    const avg = read.reduce((s, x) => s + x.weight * (x === top ? -(x.vote as number) : (x.vote as number)), 0) / w;
    const sc = Math.round(50 + 50 * avg);
    const side = sc >= 50 + LEAN_BAND ? "up" : sc <= 50 - LEAN_BAND ? "down" : null;
    const then = side == null ? "no lean" : side === l.direction ? `still a lean ${side}` : `a lean ${side} instead`;
    change = `The heaviest input behind this is ${top.name.toLowerCase() === top.name ? top.name : top.name.charAt(0).toLowerCase() + top.name.slice(1)}. If it read the opposite way by the same amount, the score would be ${sc} of 100: ${then}.`;
  }
  return { sentence: live ? `${name} leans ${l.direction} right now: a ${strength} lean (${l.score} of 100, where 50 is the middle).` : `At the last read, ${name} leaned ${l.direction}: a ${strength} lean (${l.score} of 100, where 50 is the middle).`, strength, forIt: forIt.slice(0, 3), against, change };
}

// ── how the call is shown (owner, 2026-12-07: "confident leans need to be highlighted or look good") ──────
// Three looks from facts the call already carries: how far the score is from 50 (leanPlain's "strong" is 30
// points or more), the grade (A is 75% or more of the read weight agreeing), how many inputs were read, and
// whether the read is live. No new number and no new claim: the look only follows them. It is still a score
// from stated rules, not a probability.
//
// Review, 2026-12-07: the strong look must never sit on a stale read. At weekends and outside the session the
// call is built from the last session's price; mid-session a quote can stall; a later request can fail and the
// screen keeps the earlier answer. So the poster and badge need a live read, and anything else is shown in the
// moderate look with the read's full date and time.

/** A live read's price is at most this old. Hand-set (about two quote refreshes), not fitted to data. */
export const LEAN_LIVE_MAX_AGE_MS = 2 * 60_000;
/** The strong look needs at least this many inputs read (of the 12 that vote). Hand-set, not fitted to data. */
export const LEAN_POSTER_MIN_READ = 8;

// The age our own caching and fetching can add to the price behind a call, so a healthy session never trips the
// limit above. Review, 2026-12-07: with a 60-second server cache on the call and another on the ticker context it
// read, a call could arrive with a price about 2 minutes old and drop the strong look every minute with nothing
// stalled. Second review: the sum must also allow for the time a build and its answer take.
/** The server holds a built call this long, counted from the end of the build (server/tickerLean.ts). */
export const LEAN_SERVER_CACHE_MS = 20_000;
/** A call is built on a quote fetched no longer ago than this (server/tickerContext.ts priceMaxAgeMs; getQuotes maxAgeMs). */
export const LEAN_PRICE_FETCH_MAX_MS = 20_000;
/** In the session the card asks for the call this often (TickerReadCard.tsx; was 60 seconds). */
export const LEAN_REFETCH_LIVE_MS = 45_000;
/**
 * Time for a build after its price is read and for the answer to reach the card: a wait for a slot in the request
 * budget (up to 15 seconds) and about 15 seconds more for the rest of the build, the network and a device clock a
 * few seconds fast. Hand-set. A slower build (a chain request that times out after 30 seconds) can still show the
 * price as old; the card then says how old, which is true.
 */
export const LEAN_LATENCY_ALLOWANCE_MS = 30_000;
/** The most our caching and fetching add to the price's age before the card's next answer lands. */
export const leanCacheAgeWorstMs = (): number => LEAN_PRICE_FETCH_MAX_MS + LEAN_SERVER_CACHE_MS + LEAN_REFETCH_LIVE_MS + LEAN_LATENCY_ALLOWANCE_MS;
/** The tap definition beside the counts: what the strong look needs, and which numbers are hand-set. */
export const LEAN_STRONG_DEFINITION =
  `The large headline and the badge need all four: a score 30 points or more from 50; grade A (75% or more of the read weight agreeing); at least ${LEAN_POSTER_MIN_READ} of the ${LEAN_VOTING} voting inputs read; and a live read, meaning the regular session is open and the price behind the call is no more than ${LEAN_LIVE_MAX_AGE_MS / 60_000} minutes old. The ${LEAN_POSTER_MIN_READ} inputs and the ${LEAN_LIVE_MAX_AGE_MS / 60_000} minutes are hand-set, not fitted to data or tested against what followed. Any other lean is shown smaller. Either way it is a score from stated rules, not a probability.`;

export type LeanSession = "open" | "before the open" | "after the close" | "no session today";
/** Where the regular session stands at an instant (New York calendar, holidays and early closes included). */
export function leanSession(nowMs: number): LeanSession {
  const d = etDate(nowMs);
  if (!isTradingDay(d)) return "no session today";
  if (isRegularSessionOpen(nowMs)) return "open";
  const open = sessionOpenMs(d);
  return open != null && nowMs < open ? "before the open" : "after the close";
}

export interface LeanWhen {
  /** When the price behind the call was read (the response's priceTimeMs); null when not known. */
  priceTimeMs: number | null;
  nowMs: number;
  /** Where the session stands now; worked out from nowMs when not given. */
  session?: LeanSession;
  /** Set when the latest request for the call failed and an earlier answer is on screen: when that answer arrived. */
  heldFromMs?: number | null;
}

/** Set when the latest request failed and an earlier answer is on screen: says so, with that answer's time. */
export function leanHeld(w: LeanWhen): string | null {
  if (w.heldFromMs == null) return null;
  const at = etFullLabel(w.heldFromMs);
  return `Held from an earlier fetch${at ? ` at ${at}` : ""}: the latest request for the call failed, so this is not a live read.`;
}
/** Why the price behind a read is not live (session closed, stalled or unknown), in plain words; null when it is. */
export function leanNotLive(w: LeanWhen): string | null {
  const session = w.session ?? leanSession(w.nowMs);
  const p = w.priceTimeMs;
  if (session === "no session today") return "The market is closed today, so this is the call from the last session's price, not a live read.";
  if (session === "before the open") return "Today's session has not opened, so this is the call from the last session's price, not a live read.";
  if (session === "after the close") return "The session has closed, so this is the call from its last price, not a live read.";
  if (p == null || !Number.isFinite(p)) return "The time of the price behind the call is not known, so it is not shown as a live read.";
  if (p - w.nowMs > 60_000) return "The price time is ahead of this device's clock, so it is not shown as a live read.";
  if (etDate(p) !== etDate(w.nowMs) || !isRegularSessionOpen(p)) return "The price behind the call is from before today's session opened, so it is not a live read.";
  const age = w.nowMs - p;
  if (age > LEAN_LIVE_MAX_AGE_MS) {
    const min = Math.floor(age / 60_000);
    const old = min >= 120 ? `more than ${Math.floor(min / 60)} hours` : `more than ${min} minute${min === 1 ? "" : "s"}`;
    return `The price behind the call is ${old} old (a live read is ${LEAN_LIVE_MAX_AGE_MS / 60_000} minutes or less, a hand-set limit), so it is not shown as a live read.`;
  }
  return null;
}
/** A live read: the session is open, the latest request worked, and the price is from today's session and fresh. */
export const leanLive = (w: LeanWhen): boolean => leanHeld(w) == null && leanNotLive(w) == null;

/** Too few inputs could be read for a call. That is missing data: it is never shown as a score of 50 or as "no lean". */
export const leanMade = (l: Pick<Lean, "direction" | "grade" | "read">): boolean => !(l.direction === "none" && l.grade == null && l.read < LEAN_MIN_READ);

export type LeanTier = "strong" | "moderate" | "quiet";
export interface LeanDisplay {
  tier: LeanTier;
  /** The headline in a few words; drawn in poster capitals when there is a lean. Past tense when not live. */
  poster: string;
  /** A short badge for a strong, grade A lean on a live read with enough inputs; null otherwise. */
  badge: string | null;
  /** The counts behind the call, always shown: what share of the read weight agrees and how many inputs were read. */
  counts: string;
  /** Whether the read is live (see leanLive). "Right now" wording only when true. */
  live: boolean;
  /** "Read at 3:59 PM Eastern, Monday, December 7, 2026"; null when the price time is not known. */
  readAt: string | null;
  /** Why the price behind the read is not live (closed, stalled, unknown); null when it is. */
  stale: string | null;
  /** Set when the latest request failed and the call on screen is from an earlier one, with that one's time. */
  held: string | null;
  /** Set when a lean has fewer inputs read than the strong look needs; says so with the count. */
  thin: string | null;
}
export function leanDisplay(l: Lean, name: string, w: LeanWhen): LeanDisplay {
  const counts = l.agreement != null
    ? `${Math.round(l.agreement * 100)}% of the read weight agrees; ${l.read} of ${l.total} inputs read`
    : `${l.read} of ${l.total} inputs read`;
  const stale = leanNotLive(w), held = leanHeld(w), live = stale == null && held == null;
  const at = etFullLabel(w.priceTimeMs);
  const base = { counts, live, readAt: at ? `Read at ${at}` : null, stale, held, thin: null as string | null };
  if (l.direction === "none") return { ...base, tier: "quiet", poster: leanMade(l) ? "No lean" : "No call: too few inputs", badge: null };
  const thin = l.read < LEAN_POSTER_MIN_READ
    ? `Only ${l.read} of ${l.total} inputs were read; the strong look needs at least ${LEAN_POSTER_MIN_READ} (a hand-set minimum).`
    : null;
  const strong = Math.abs(l.score - 50) >= 30 && l.grade === "A" && thin == null && live;
  return { ...base, thin, tier: strong ? "strong" : "moderate", poster: live ? `${name} leans ${l.direction}` : `${name} leaned ${l.direction}`, badge: strong ? `Strong lean ${l.direction} · grade A` : null };
}

/** What heads the shared picture of the read: its price, its read time and a note under them. */
export interface LeanShareHead { price: number | null; readLabel: string; priceNote: string | null }
/**
 * With a call, the picture is headed by the call's own price and its full Eastern read time, live or not, so the
 * sentence, the price and the time are about the same read ("time not known" when the feed gave none). The level
 * lines are measured from the card's price (the latest trade outside regular hours when there is one); when that
 * is not the call's price the note says which price they are measured from. Without a call, the card's price.
 */
export function leanShareHead(i: {
  /** The call's own price and its read time; null price when no call is shown. */
  callSpot: number | null; callTimeMs: number | null;
  /** The price the card's levels are measured from, and its read time. */
  cardSpot: number | null; cardTimeMs: number | null;
  /** Set when the card's price is the latest trade outside regular hours. */
  afterHours: boolean;
}): LeanShareHead {
  const fp = (n: number) => (n >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : n.toFixed(2));
  if (i.callSpot == null) return { price: i.cardSpot, readLabel: etDayTimeLabel(i.cardTimeMs), priceNote: i.afterHours ? "The price is the latest trade outside regular hours" : null };
  const measured = i.cardSpot != null && i.cardSpot !== i.callSpot
    ? `The levels below are measured from ${i.afterHours ? "the latest trade outside regular hours" : "the price the card shows"}, ${fp(i.cardSpot)}${etFullLabel(i.cardTimeMs) ? `, read at ${etFullLabel(i.cardTimeMs)}` : ""}.`
    : null;
  return {
    price: i.callSpot,
    readLabel: etFullLabel(i.callTimeMs) || "time not known",
    priceNote: measured ? `This is the price the call was built on. ${measured}` : null,
  };
}
