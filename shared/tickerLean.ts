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

export type VoteKey = "trend" | "momentum" | "rsi" | "volume" | "gammaRoom" | "gammaWeight" | "pricing" | "flow" | "strength" | "market";
export interface Vote { key: VoteKey; name: string; weight: number; vote: number | null; why: string }

/** Hand-set weights. They sum to 1 across all inputs; a missing input's weight is left out of the average. */
export const LEAN_WEIGHTS: Record<VoteKey, number> = {
  trend: 0.14, momentum: 0.12, rsi: 0.08, volume: 0.1, gammaRoom: 0.1, gammaWeight: 0.08, pricing: 0.1, flow: 0.1, strength: 0.08, market: 0.1,
};
/** From this far from 50 the card says "leans"; inside it, "no lean". Hand-set. */
export const LEAN_BAND = 8;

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
}

export interface Lean {
  score: number;                       // 0..100, 50 = no lean
  direction: "up" | "down" | "none";
  grade: "A" | "B" | "C" | null;
  /** Share of the read weight that votes the lean's way. */
  agreement: number | null;
  votes: Vote[];
  read: number; total: number;
  headline: string;
  note: string;
}

export const LEAN_NOTE =
  "A score from stated rules and hand-set weights, not a probability: 50 is no lean, and 68 does not mean a 68% chance. Each input votes up or down by its own rule and the score is their weighted average. Every call is saved at the first read of a regular session and graded against the next session's close; the record below is the only measure of how often a score like this has been right. Option flow, charm and vanna do not vote yet.";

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
  else add("volume", "Volume", null, "volume pace not read");
  // Gamma room: more room to the ceiling than to the floor votes up.
  if (i.ceiling != null && i.floor != null && i.ceiling > i.spot && i.floor < i.spot) { const upRoom = i.ceiling - i.spot, dnRoom = i.spot - i.floor; add("gammaRoom", "Gamma map: room", (upRoom - dnRoom) / (upRoom + dnRoom), `${((upRoom / i.spot) * 100).toFixed(1)}% to the ceiling, ${((dnRoom / i.spot) * 100).toFixed(1)}% to the floor`); }
  else add("gammaRoom", "Gamma map: room", null, "no ceiling above and floor below the price");
  // Gamma weight: in the model more hedging mapped below than above is support under the price, and the reverse a lid.
  if (i.gammaBelowOverAbove != null && i.gammaBelowOverAbove > 0) { const lr = Math.log(i.gammaBelowOverAbove); add("gammaWeight", "Gamma map: weight", lr / Math.log(3), i.gammaBelowOverAbove >= 1 ? `${i.gammaBelowOverAbove.toFixed(1)}x more hedging mapped below the price than above` : `${(1 / i.gammaBelowOverAbove).toFixed(1)}x more hedging mapped above the price than below`); }
  else add("gammaWeight", "Gamma map: weight", null, "gamma map not read on both sides");
  // Option pricing: the priced middle against the price; 2% is a full vote.
  if (i.pricedMiddle != null && i.pricedMiddle > 0) { const d = (i.pricedMiddle / i.spot - 1) * 100; add("pricing", "Option pricing", d / 2, `the priced middle for the week is ${pc(d)} from the price`); }
  else add("pricing", "Option pricing", null, "this week's pricing not readable");
  // Flow: the up group's dollars against the down group's.
  if (i.flowUp != null && i.flowDown != null && i.flowUp + i.flowDown > 0) { add("flow", "Option flow", (i.flowUp - i.flowDown) / (i.flowUp + i.flowDown), `${Math.round((i.flowUp / (i.flowUp + i.flowDown)) * 100)}% of the placed unusual near-dated dollars are in the up group`); }
  else add("flow", "Option flow", null, "not part of the call yet");
  // Relative strength: against SPY over 5 sessions; 6 points is a full vote.
  if (i.strength5 != null) add("strength", "Against the market", i.strength5 / 6, `${pc(i.strength5)} against SPY over 5 sessions`);
  else add("strength", "Against the market", null, "comparison with SPY not read");
  // Market backdrop: SPY up and the fear gauge down votes up; 1% and 5% are full votes.
  if (i.marketPct != null) { const m = clamp(i.marketPct / 1), x = i.vixPct != null ? clamp(-i.vixPct / 5) : 0; add("market", "Market backdrop", i.vixPct != null ? (m + x) / 2 : m, `SPY ${pc(i.marketPct)} today${i.vixPct != null ? `, fear gauge ${pc(i.vixPct)}` : ""}`); }
  else add("market", "Market backdrop", null, "SPY's change today not read");

  const got = v.filter((x) => x.vote != null);
  const w = got.reduce((s, x) => s + x.weight, 0);
  if (got.length < 4 || !(w > 0)) {
    return { score: 50, direction: "none", grade: null, agreement: null, votes: v, read: got.length, total: v.length, headline: `No call: only ${got.length} of ${v.length} inputs could be read (4 needed).`, note: LEAN_NOTE };
  }
  const avg = got.reduce((s, x) => s + x.weight * (x.vote as number), 0) / w;
  const score = Math.round(50 + 50 * avg);
  const direction = score >= 50 + LEAN_BAND ? "up" as const : score <= 50 - LEAN_BAND ? "down" as const : "none" as const;
  const sign = direction === "up" ? 1 : direction === "down" ? -1 : 0;
  const agree = sign === 0 ? null : got.filter((x) => (x.vote as number) * sign > 0.05).reduce((s, x) => s + x.weight, 0) / w;
  const grade = agree == null ? null : agree >= 0.75 ? "A" as const : agree >= 0.55 ? "B" as const : "C" as const;
  const headline = direction === "none"
    ? `No lean: ${score} of 100 (${got.length} of ${v.length} inputs read).`
    : `Leans ${direction}: ${score} of 100, grade ${grade} (${Math.round((agree as number) * 100)}% of the read weight agrees; ${got.length} of ${v.length} inputs read).`;
  return { score, direction, grade, agreement: agree, votes: v, read: got.length, total: v.length, headline, note: LEAN_NOTE };
}

// ── the record ───────────────────────────────────────────────────────────────────────────────────────────
export type LeanOutcome = "right" | "wrong" | "flat";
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
  const graded = calls.filter((r) => r.outcome != null);
  const head = `Record of these calls for ${scope}`;
  if (!calls.length) return `${head}: not measured yet. A call is saved at the first read in a regular session and graded against the next session's close.`;
  if (!graded.length) return `${head}: not measured yet. ${calls.length} saved, waiting for the next session's close.`;
  const right = graded.filter((r) => r.outcome === "right").length, wrong = graded.filter((r) => r.outcome === "wrong").length, flat = graded.length - right - wrong;
  const few = right + wrong < LEAN_RECORD_MIN ? ` Too few to read (under ${LEAN_RECORD_MIN}).` : "";
  const wait = calls.length > graded.length ? ` ${calls.length - graded.length} more waiting.` : "";
  return `${head}: right in ${right} and wrong in ${wrong} of ${right + wrong} decided${flat ? ` (${flat} more closed flat)` : ""}.${few}${wait}`;
}
