// shared/cryptoSteps.ts
//
// A coin's card in plain words, with nothing typed in (Build K: K1, K3, K4). Pure, no I/O.
//
// A coin the desk lists (Enter or Watch) gets five lines: the entry condition, what has to be seen first, the
// market cap at each trim, the exit, and the graded record with its n. A coin the desk rejects gets one line:
// why it was cut. Every limit is read from shared/cryptoRules.ts; this file holds no threshold of its own.
//
// The verdict stays the engine's (server/cryptoEngine.ts scoreCandidate and cryptoVerdict.ts servedVerdict): the
// "first" line follows the served verdict code, never a second opinion worked out here. A value that was not read
// says so with the reason. A value next to a limit it misses is rounded away from the limit, so 1.46x never reads
// "1.5x" beside "needs 1.5x".

import { CRYPTO_RULES, type CryptoRules } from "./cryptoRules";
import { capOf } from "./cryptoCap";
import { pairDataStale, ageMinutesCeil1 } from "./cryptoVerdict";
import { planEntryCap, planLevels, sizeFromBankroll, type PlanSummary } from "./exitPlan";

export { planEntryCap };

export interface StepCoin {
  verdict: "ENTER" | "WATCH" | "PASS" | null;
  verdictCode?: string | null;
  symbol: string;
  score: number | null;
  marketCap: number | null; fdv?: number | null; liquidityUsd: number | null; priceUsd: number | null;
  ageMinutes: number | null; chg1h: number | null;
  volAccel: number | null; netBuyRatio5m: number | null;
  buys5m: number | null; sells5m: number | null;
  buys1h?: number | null; sells1h?: number | null;
  mintAuthorityActive: boolean | null; freezeAuthorityActive: boolean | null; securityCheckedAt: number | null;
  top10Pct: number | null;
  jupState?: string; jupGapPct?: number | null;
  lastRefreshAt?: number | null;
  /** The flow readings the verdict itself saw (server gateEvidence), oldest first. */
  gatesAtScore?: { flowReadings: Array<number | null> } | null;
}

/** The desk risk as the signals payload carries it. */
export interface StepDesk { state: "on" | "off" | "unknown"; btcVsVwap24hPct: number | null }

export type StepState = "met" | "not met" | "not read";
export interface EntryCheck {
  id: "cap" | "pace" | "share" | "score" | "sustained" | "security" | "price" | "sales" | "top10" | "fresh" | "desk";
  /** The rule in plain words with its number. */
  rule: string;
  /** What was read, or why it was not. */
  now: string;
  state: StepState;
  /** Rule and reading in one short phrase, for the card's face. */
  first: string;
}

const ok = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const trim0 = (s: string) => (s.includes(".") ? s.replace(/\.?0+$/, "") : s);
/** A market cap in at most three or four figures: $840K, $64.5K, $1.68M. */
export function capShort(n: number | null | undefined): string {
  if (!ok(n)) return "not read";
  const a = Math.abs(n);
  if (a >= 999_500) return `$${trim0((n / 1e6).toFixed(2))}M`;
  if (a >= 99_950) return `$${(n / 1e3).toFixed(0)}K`;
  if (a >= 1_000) return `$${trim0((n / 1e3).toFixed(1))}K`;
  return `$${n.toFixed(0)}`;
}
const down1 = (n: number) => (Math.floor(n * 10 + 1e-9) / 10).toFixed(1);
const up1 = (n: number) => (Math.ceil(n * 10 - 1e-9) / 10).toFixed(1);
const shareWord = (s: number) => (s === 0.5 ? "half" : s === 0.25 ? "quarter" : `${Math.round(s * 100)}%`);

/** A cap over its limit, printed so that it never reads as the limit itself: $1,000,400 is "$1.01M" beside "$1M". */
function overCap(cap: number, limit: number): string {
  return capShort(cap) === capShort(limit) ? capShort(limit + limit / 100) : capShort(cap);
}
/** A pool under a limit, rounded down so that it never reads as the limit: $40, $950, $7.9K. */
const poolUnder = (n: number): string => (n < 1 ? "under $1" : n < 1_000 ? `$${Math.floor(n)}` : `$${trim0((Math.floor(n / 100) / 10).toFixed(1))}K`);

/** Every entry rule with its reading, in the order a reader checks them. */
export function entryChecks(c: StepCoin, desk: StepDesk | null, nowMs: number, rules: CryptoRules = CRYPTO_RULES): EntryCheck[] {
  const e = rules.enter, out: EntryCheck[] = [];
  const cap = capOf({ marketCap: c.marketCap, fdv: c.fdv ?? null }).cap;
  const ceil = rules.universe.enterMcapMaxUsd, ceilT = capShort(ceil);
  const add = (id: EntryCheck["id"], rule: string, state: StepState, now: string, first: string) => out.push({ id, rule, state, now, first });

  if (!ok(cap) || cap <= 0) add("cap", `market cap at most ${ceilT}`, "not read", "no market cap reported", `a market cap, none reported`);
  else {
    const over = cap > ceil, shown = over ? overCap(cap, ceil) : capShort(cap);
    add("cap", `market cap at most ${ceilT}`, over ? "not met" : "met", shown, `cap <${ceilT}, now ${shown}`);
  }

  const paceRule = `volume pace at least ${e.minVolAccel}x its last hour`;
  if (!ok(c.volAccel)) {
    const young = ok(c.ageMinutes) && c.ageMinutes < rules.flow.accelMinAgeMinutes;
    add("pace", paceRule, "not read", young ? `not read: the coin is under ${rules.flow.accelMinAgeMinutes} minutes old` : "not read: volume not reported",
      young ? `pace, not read under ${rules.flow.accelMinAgeMinutes}min` : "pace, not reported");
  } else {
    const met = c.volAccel >= e.minVolAccel;
    add("pace", paceRule, met ? "met" : "not met", `${down1(c.volAccel)}x`, `pace ${e.minVolAccel}x, now ${down1(c.volAccel)}x`);
  }

  const needShare = Math.round(e.minNetBuyRatio5m * 100);
  const shareRule = `at least ${needShare}% of trades in 5 minutes are purchases`;
  if (!ok(c.netBuyRatio5m)) {
    const none = c.buys5m != null && c.sells5m != null;
    add("share", shareRule, "not read", none ? "no trades in the last 5 minutes" : "not read: trade counts not reported", `${needShare}% purchases, ${none ? "no trades now" : "not reported"}`);
  } else {
    const v = Math.floor(c.netBuyRatio5m * 100 + 1e-9);
    add("share", shareRule, c.netBuyRatio5m >= e.minNetBuyRatio5m ? "met" : "not met", `${v}%`, `${needShare}% purchases, now ${v}%`);
  }

  add("score", `checklist score at least ${e.minScore}`, !ok(c.score) ? "not read" : c.score >= e.minScore ? "met" : "not met", ok(c.score) ? String(c.score) : "not scored yet",
    ok(c.score) ? `score ${e.minScore}, now ${c.score}` : `score ${e.minScore}, not scored yet`);

  const { window: win, need } = e.sustainedPolls;
  const reads = c.gatesAtScore?.flowReadings?.slice(-win) ?? null;
  const hot = reads ? reads.filter((x) => ok(x) && x >= e.minVolAccel).length : null;
  add("sustained", `that pace on ${need} of the last ${win} reads`, hot == null ? "not read" : hot >= need ? "met" : "not met", hot == null ? "not read: earlier reads not kept" : `${hot} of ${win}`,
    hot == null ? `pace ${need}/${win}, reads not kept` : `pace held ${hot}/${win}, needs ${need}/${win}`);

  const sec = c.securityCheckedAt == null || c.mintAuthorityActive == null || c.freezeAuthorityActive == null;
  const open = c.mintAuthorityActive === true || c.freezeAuthorityActive === true;
  add("security", "nobody can make more coins or lock wallets", open ? "not met" : sec ? "not read" : "met", open ? "still open" : sec ? "not read: the chain check is still to come" : "both switched off",
    "safety locks, not read yet");

  const lim = rules.jupiter.divergePct, js = c.jupState ?? "unchecked";
  const agree = js === "agree" || js === "watch";
  const gap = ok(c.jupGapPct) ? `${up1(Math.abs(c.jupGapPct))}%` : null;
  const why = js === "diverge" ? (gap ?? "further apart") : js === "no-reliable-price" ? "Jupiter has none" : js === "failed" ? "check failed" : "not checked yet";
  add("price", `a second price (Jupiter) within ${lim}%`, agree ? "met" : js === "diverge" ? "not met" : "not read", agree ? `${gap ?? js} apart` : js === "diverge" ? `${why} apart` : `not read: ${why}`,
    js === "diverge" ? `price gap <${lim}%, now ${gap ?? "wider"}` : `second price, ${why}`);

  add("sales", "at least one sale in the last hour", c.sells1h == null ? "not read" : c.sells1h > 0 ? "met" : "not met", c.sells1h == null ? "not read: sale count not reported" : String(c.sells1h),
    `a sale, ${c.sells1h == null ? "count not reported" : "none this hour"}`);

  add("top10", "the ten largest holders' share was read", c.top10Pct == null ? "not read" : "met", c.top10Pct == null ? "not read: the holder list did not answer" : `${c.top10Pct}%`, "top-10 holders, not read");

  const fr = pairDataStale(c.lastRefreshAt, nowMs), maxAge = rules.freshness.enterMaxAgeMinutes;
  add("fresh", `prices read in the last ${maxAge} minutes`, fr.ageMs == null ? "not read" : fr.stale ? "not met" : "met", fr.ageMs == null ? "not read: no read time" : `${ageMinutesCeil1(fr.ageMs)} minutes ago`, `a read under ${maxAge}min old`);

  const off = rules.deskRisk.offBelowPct, p = desk?.btcVsVwap24hPct;
  add("desk", `Bitcoin above ${off}% against its 24-hour average`, !desk || desk.state === "unknown" ? "not read" : desk.state === "off" ? "not met" : "met",
    !desk || desk.state === "unknown" ? "not read: the exchanges did not answer" : ok(p) ? `${p.toFixed(1)}%` : desk.state,
    desk?.state === "off" ? `Bitcoin above ${off}%, now ${ok(p) ? `${p.toFixed(1)}%` : "lower"}` : "Bitcoin's day average, not read");
  return out;
}

const CODE_CHECKS: Record<string, EntryCheck["id"][]> = {
  forming: ["pace", "share", "score"], mcap_ceiling: ["cap"], flow_not_sustained: ["sustained"], security_unread: ["security"], price_unconfirmed: ["price"],
  sells_missing: ["sales"], no_sells: ["sales"], top10_unread: ["top10"], stale_data: ["fresh"], risk_off: ["desk"], risk_unknown: ["desk"],
};

/** What has to be seen first: the rule the served verdict is waiting on. */
export function firstToSee(c: StepCoin, desk: StepDesk | null, nowMs: number, rules: CryptoRules = CRYPTO_RULES): string {
  if (c.verdict === "ENTER") return `still under ${capShort(rules.universe.enterMcapMaxUsd)}`;
  const checks = entryChecks(c, desk, nowMs, rules);
  const ids = CODE_CHECKS[c.verdictCode ?? ""] ?? [];
  const code = c.verdictCode;
  // The code is the engine's own answer: a hold is named even when a later read of the same field has moved.
  if (ids.length === 1) {
    const k = checks.find((x) => x.id === ids[0])!;
    return k.state === "met" ? "its next read" : k.id === "desk" && code === "risk_unknown" ? "Bitcoin's day average, not read" : k.first;
  }
  return ids.map((id) => checks.find((x) => x.id === id)!).find((x) => x.state !== "met")?.first ?? "its next read";
}

/** The graded record beside the plan: how the desk's own first Enter coins did, with n. Never a rate under the sample gate. */
export function recordLine(rec: PlanSummary | null | undefined, state: "ok" | "loading" | "error"): string {
  if (state === "loading") return "reading";
  if (state === "error") return "not read, server silent";
  if (!rec) return "not read, load failed";
  if (rec.closed === 0) return rec.noData > 0 ? `${rec.noData} unpriced, n=0` : "no record yet, n=0";
  if (!rec.ready) return rec.closed < rec.minSample ? `no rate yet, n=${rec.closed}/${rec.minSample}` : `${Math.round((rec.noDataShare ?? 0) * 100)}% unpriced, n=${rec.closed}`;
  return ok(rec.medianPct) ? `middle result ${rec.medianPct >= 0 ? "+" : ""}${rec.medianPct.toFixed(1)}%, n=${rec.closed}` : `not read, n=${rec.closed}`;
}

/** The same record in full, for the opened card. */
export function recordDetail(rec: PlanSummary | null | undefined, state: "ok" | "loading" | "error"): string {
  if (state !== "ok" || !rec) return `Record: ${recordLine(rec, state)}.`;
  const base = `The record follows this exit plan on the first Enter of each coin, $${CRYPTO_RULES.grading.sizeUsd} each, after fees: ${rec.closed} finished, ${rec.open} still open, ${rec.noData} could not be priced.`;
  return rec.ready ? `${base} ${Math.round((rec.winShare ?? 0) * 100)}% finished above zero (n=${rec.closed}); average ${rec.meanPct != null ? `${rec.meanPct.toFixed(1)}%` : "not read"}.`
    : `${base} No rate is shown until ${rec.minSample} have finished with at most ${Math.round(CRYPTO_RULES.grading.maxNoDataShare * 100)}% unpriced.`;
}

export interface CoinSteps { entry: string; first: string; trims: string; exit: string; record: string }
export const STEP_LABELS: Array<[keyof CoinSteps, string]> = [["entry", "Entry"], ["first", "First"], ["trims", "Trim"], ["exit", "Exit"], ["record", "Record"]];

/** The five lines of a listed coin's face; null for a coin the desk has cut or not scored. */
export function coinSteps(c: StepCoin, desk: StepDesk | null, record: string, nowMs: number, rules: CryptoRules = CRYPTO_RULES): CoinSteps | null {
  if (c.verdict !== "ENTER" && c.verdict !== "WATCH") return null;
  const at = planEntryCap(c, rules), first = firstToSee(c, desk, nowMs, rules);
  if (at == null) return { entry: "not read, no cap reported", first, trims: "not read", exit: "not read", record };
  const lv = planLevels(at, rules), trims = lv.filter((l) => l.kind === "trim"), stop = lv.find((l) => l.kind === "stop"), rest = lv.find((l) => l.kind === "target");
  return {
    entry: c.verdict === "ENTER" ? `every rule, at ${capShort(at)}` : `every rule, <${capShort(rules.universe.enterMcapMaxUsd)}`,
    first,
    trims: [...trims.map((t) => `${shareWord(t.sellShare ?? 0)} ${capShort(t.mcap)}`), ...(rest ? [`rest ${capShort(rest.mcap)}`] : [])].join(", "),
    // After the first trim the exit moves up to the entry cap (rule book exitPlan.breakevenAfterFirstTrim).
    exit: `${capShort(stop?.mcap)}, ${trims.length && rules.exitPlan.breakevenAfterFirstTrim ? `${capShort(at)} after trim, ` : ""}pool -${Math.abs(rules.sizing.liquidityExitStopPct)}%, ${rules.sizing.holdHorizonHours}h`,
    record,
  };
}

/** The exit plan in full, one level a line, for the opened card. The caps are the plan's own levels. */
export function planLines(entryCap: number | null, rules: CryptoRules = CRYPTO_RULES): Array<{ kind: string; text: string }> {
  const at = (n: number | null) => (n == null ? "" : ` (${capShort(n)} cap)`);
  return planLevels(entryCap, rules).map((l) => ({ kind: l.kind, text:
    l.kind === "trim" ? `Trim ${shareWord(l.sellShare ?? 0)} at ${l.multiple}x${at(l.mcap)}`
    : l.kind === "target" ? `The rest (${Math.round((l.sellShare ?? 0) * 100)}%) out at ${capShort(l.mcap)} cap${l.multiple ? ` (${trim0(l.multiple.toFixed(1))}x)` : ""}`
    : l.kind === "stop" ? `All out ${Math.abs(rules.sizing.suggestedStopPct)}% down${at(l.mcap)}${rules.exitPlan.breakevenAfterFirstTrim ? "; after the first trim, all out back at the entry cap" : ""}`
    : l.kind === "liquidityStop" ? `All out if the pool shrinks ${Math.abs(rules.sizing.liquidityExitStopPct)}% from its size at entry`
    : `All out after ${rules.sizing.holdHorizonHours} hours` }));
}

/** The most the rule book puts in this pool: the engine's figure, or less when the pool has shrunk since that was worked out. */
export function poolLimit(engineMaxUsd: number | null | undefined, poolNowUsd: number | null | undefined, rules: CryptoRules = CRYPTO_RULES): number | null {
  if (!ok(engineMaxUsd) || !ok(poolNowUsd)) return null;
  return Math.max(0, Math.floor(Math.min(engineMaxUsd, poolNowUsd * rules.sizing.poolShare, rules.sizing.maxPositionUsd)));
}

/** The one size on a card, with nothing typed in: the pool's limit, or less when a saved bankroll asks for less. */
export function ruleSize(bankroll: number | null, poolMaxUsd: number | null, rules: CryptoRules = CRYPTO_RULES): { sizeUsd: number | null; why: string } {
  if (poolMaxUsd == null) return { sizeUsd: null, why: "not read: no pool size to work from" };
  if (poolMaxUsd < 1) return { sizeUsd: null, why: "none: the pool is too small for even a dollar by the rule book" };
  const b = sizeFromBankroll(bankroll, poolMaxUsd, rules);
  if (b.sizeUsd != null && b.bound === "risk") return b.sizeUsd < 1 ? { sizeUsd: null, why: "none: the saved bankroll is too small for even a dollar" }
    : { sizeUsd: b.sizeUsd, why: `the ${Math.abs(rules.sizing.suggestedStopPct)}% exit would cost ${rules.exitPlan.riskPerTradePct}% of the saved bankroll` };
  return { sizeUsd: poolMaxUsd, why: `the rule book's limit: ${trim0((rules.sizing.poolShare * 100).toFixed(2))}% of the pool, at most $${rules.sizing.maxPositionUsd}` };
}

// ─── intake: why a coin was cut ──────────────────────────────────────────

export type CutKind = "thin pool" | "open safety lock" | "no sales seen" | "price collapse" | "no price" | "too large" | "slowing" | "low score" | "other safety rule" | "not scored";
export interface Cut { kind: CutKind; line: string }

/** One line: the first rule the coin failed, with the number read and the limit. Null for a listed coin. */
export function cutReason(c: StepCoin, rules: CryptoRules = CRYPTO_RULES): Cut | null {
  if (c.verdict === "ENTER" || c.verdict === "WATCH") return null;
  const cut = (kind: CutKind, line: string): Cut => ({ kind, line });
  const k = rules.hardKills, liq = c.liquidityUsd, cap = capOf({ marketCap: c.marketCap, fdv: c.fdv ?? null }).cap;
  switch (c.verdictCode) {
    case "hard_kill": {
      const floor = rules.universe.liquidityFloorUsd;
      if (liq == null) return cut("thin pool", "pool size not read, so the way out is unknown");
      if (liq === 0) return cut("thin pool", "pool is empty, $0 read");
      if (liq < floor) return cut("thin pool", `pool ${poolUnder(liq)}, under the ${capShort(floor)} floor`);
      if (ok(cap) && cap > 0 && liq / cap < k.exitDoorMinLiqToMcap) return cut("thin pool", `pool is ${down1((100 * liq) / cap)}% of the cap, under ${k.exitDoorMinLiqToMcap * 100}%`);
      if (c.mintAuthorityActive === true) return cut("open safety lock", "the maker can still create more coins");
      if (c.freezeAuthorityActive === true) return cut("open safety lock", "the maker can still lock wallets");
      if (ok(c.buys1h) && c.buys1h >= k.honeypotMinBuys1h && c.sells1h === 0) return cut("no sales seen", `${c.buys1h} purchases and no sales in an hour`);
      if (ok(c.chg1h) && c.chg1h <= k.midRugChg1hPct) return cut("price collapse", `down ${Math.abs(c.chg1h).toFixed(0)}% in an hour, limit ${Math.abs(k.midRugChg1hPct)}%`);
      return cut("other safety rule", "failed a safety rule on its last read");
    }
    case "no_price": return cut("no price", "no price or market cap reported");
    case "mcap_ceiling": {
      const lim = rules.universe.enterMcapMaxUsd, tail = `score ${c.score ?? "not read"}, under ${rules.mcapCeiling.watchMinScore}`;
      // The cap can be read again after the verdict was given: one that is no longer over the limit is not printed as over it.
      return cut("too large", !ok(cap) || cap <= lim ? `cap was over ${capShort(lim)} when scored, now ${capShort(cap)}; ${tail}` : `cap ${overCap(cap, lim)}, over ${capShort(lim)}, and ${tail}`);
    }
    case "watch_faded": return cut("slowing", `volume pace under ${rules.watch.fade.belowVolAccel}x on ${rules.watch.fade.polls} reads in a row`);
    case "score_low": return cut("low score", `score ${c.score ?? "not read"}, under ${rules.watch.minScore}`);
    default: return cut("not scored", "not scored yet");
  }
}

/** Every cut counted by its reason, most common first: "57 of 62 coins cut: 30 low score, 18 thin pool". */
export function cutTally(list: ReadonlyArray<StepCoin>, rules: CryptoRules = CRYPTO_RULES): string {
  if (!list.length) return "No coin read yet, so nothing has been cut.";
  const n = new Map<CutKind, number>();
  let cuts = 0;
  for (const c of list) { const x = cutReason(c, rules); if (x) { cuts++; n.set(x.kind, (n.get(x.kind) ?? 0) + 1); } }
  if (!cuts) return `None of the ${list.length} coins on this list was cut.`;
  return `${cuts} of the ${list.length} coins on this list cut: ${[...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([kind, c]) => `${c} ${kind}`).join(", ")}.`;
}

// ─── the card's face, as words ───────────────────────────────────────────

const ageShort = (m: number | null) => (!ok(m) ? "age not read" : m < 60 ? `${Math.round(m)}m` : m < 1440 ? `${(m / 60).toFixed(1)}h` : `${(m / 1440).toFixed(1)}d`);

/** A symbol as one short word: a coin can name itself anything. The opened card has it in full. */
export function symbolShort(sym: string): string {
  const [first = "", ...more] = String(sym ?? "").trim().split(/\s+/);
  const chars = [...first];
  return !first ? "unnamed" : chars.length > 14 ? `${chars.slice(0, 13).join("")}…` : more.length ? `${first}…` : first;
}

export interface CoinFace { score: string; symbol: string; age: string; cap: string; change: string; steps: CoinSteps | null; cut: string | null }

/** Everything a closed card says, and nothing else: the component draws this object, and the word limit is tested on it. */
export function coinFace(c: StepCoin, desk: StepDesk | null, record: string, nowMs: number, rules: CryptoRules = CRYPTO_RULES): CoinFace {
  const cap = capOf({ marketCap: c.marketCap, fdv: c.fdv ?? null });
  return {
    score: ok(c.score) ? String(c.score) : "–", symbol: symbolShort(c.symbol), age: ageShort(c.ageMinutes),
    cap: cap.cap == null ? "cap not read" : `${capShort(cap.cap)} ${cap.basis === "fdv" ? "FDV" : "cap"}`,
    change: ok(c.chg1h) ? `${c.chg1h >= 0 ? "+" : ""}${c.chg1h.toFixed(0)}% 1h` : "1h not read",
    steps: coinSteps(c, desk, record, nowMs, rules), cut: cutReason(c, rules)?.line ?? null,
  };
}

export function faceText(f: CoinFace): string {
  const steps = f.steps, body = steps ? STEP_LABELS.map(([k, l]) => `${l} ${steps[k]}`).join(" ") : f.cut ? `Cut ${f.cut}` : "";
  return [f.score, f.symbol, f.age, f.cap, f.change, body].join(" ");
}

/** The one line above the lists that says how to read the caps. */
export const STEPS_NOTE = "Dollar figures are market caps, counted from an entry now. Rule-book arithmetic, not a forecast; the desk places no orders. Pace: the last 5 minutes of trading against the last hour (or the coin's life, if shorter).";
