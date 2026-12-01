// TR2: the read for one ticker, at the top of the Chart tab's one-ticker desk.
//
// Owner, 2026-12-01: pair the gamma map's levels with chart levels, the option-implied pricing, how the
// ticker is doing against the market, the fear gauge, and what is scheduled, "to formulate a more defined
// output". A friend's challenge: "show me this information is useful".
//
// What this does: puts every level on one list, each tagged with where it comes from, ordered by distance
// from the price, with the priced chance of the week finishing past it (the priced range's own ends are not
// levels: a quantile is 10% by construction and moves with volatility); marks where two different sources
// land on about the same price; and says the rest as short sentences in a fixed order. A line appears only
// when it has something to say.
//
// What it does not do: add the sources into a score, pick a direction, or call a level strong. A level's
// strength is its own record, and until that is measured the only ranking is agreement between sources.
// Pure, no I/O.
import { chanceAbove, type RangeBucket } from "./impliedRange";
import { etDate, isTradingDay, prevTradingDay, sessionOpenMs } from "./exchangeCalendar";

export type LevelSource = "gamma map" | "chart" | "off-exchange";
export interface SourcedLevel { price: number; name: string; source: LevelSource }

/** Which source's price a merged line shows first. */
const ORDER: LevelSource[] = ["gamma map", "chart", "off-exchange"];

export interface ReadLevel {
  /** The price shown: the first source's by the order above. */
  price: number;
  side: "above" | "below";
  parts: SourcedLevel[];
  /** Two or more different sources within the merge distance. */
  agrees: boolean;
  distance: number; distancePct: number;
  /** Priced chance of finishing past it this week (above it for a level above, below it for one below); null when not readable. */
  chancePast: number | null;
}

/** Levels closer than this share of the price are one line. Hand-set. */
export const MERGE_PCT = 0.0025;

const fmt = (n: number, spot: number) => (spot >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : n.toFixed(2));
const pct1 = (n: number) => `${n >= 0 ? "+" : "-"}${Math.abs(n).toFixed(1)}%`;

/**
 * One list from every source. Levels within the merge distance (0.25% of the price, or one strike step when
 * that is larger) become one line; a line with two different sources is marked as agreeing. A level at the
 * price itself (within a hundredth of a percent) is left out: it is neither above nor below.
 */
export function mergeLevels(spot: number, levels: readonly SourcedLevel[], opts?: { step?: number | null; buckets?: readonly RangeBucket[] | null }): ReadLevel[] {
  if (!(spot > 0)) return [];
  const tol = Math.max(MERGE_PCT * spot, opts?.step != null && opts.step > 0 ? opts.step / 2 : 0);
  const good = levels.filter((l) => l && Number.isFinite(l.price) && l.price > 0 && Math.abs(l.price - spot) > 1e-4 * spot)
    .slice().sort((a, b) => a.price - b.price);
  const groups: SourcedLevel[][] = [];
  for (const l of good) {
    const g = groups[groups.length - 1];
    // Never merge across the price: a level above and one below are different lines however close.
    if (g && l.price - g[0].price <= tol && (g[0].price > spot) === (l.price > spot)) g.push(l); else groups.push([l]);
  }
  const out: ReadLevel[] = groups.map((g) => {
    const parts = g.slice().sort((a, b) => ORDER.indexOf(a.source) - ORDER.indexOf(b.source) || Math.abs(a.price - spot) - Math.abs(b.price - spot));
    const price = parts[0].price;
    const side = price > spot ? "above" as const : "below" as const;
    const c = opts?.buckets?.length ? chanceAbove(opts.buckets, price) : null;
    return {
      price, side, parts, agrees: new Set(parts.map((p) => p.source)).size >= 2,
      distance: Math.abs(price - spot), distancePct: (Math.abs(price - spot) / spot) * 100,
      chancePast: c == null ? null : side === "above" ? c : 1 - c,
    };
  });
  return out.sort((a, b) => a.distance - b.distance);
}

/** "95.00: ceiling (gamma map) + prior-day high 94.80 (chart) · 1.9% above · sources agree · priced 31% to finish above" */
export function levelLine(l: ReadLevel, spot: number): string {
  const first = l.parts[0];
  const names = l.parts.map((p, i) => `${p.name}${i > 0 && Math.abs(p.price - first.price) > 1e-9 ? ` ${fmt(p.price, spot)}` : ""} (${p.source})`).join(" + ");
  const bits = [`${fmt(l.price, spot)}: ${names}`, `${l.distancePct.toFixed(1)}% ${l.side}`];
  if (l.agrees) bits.push("sources agree");
  if (l.chancePast != null) bits.push(`priced ${Math.round(l.chancePast * 100)}% to finish ${l.side} it`);
  return bits.join(" · ");
}

export interface StrengthRow { label: string; ticker: number | null; market: number | null }

export interface TickerReadInput {
  symbol: string;
  spot: number;
  levels: readonly SourcedLevel[];
  step?: number | null;
  /** This week's option-implied distribution, when readable. */
  buckets?: readonly RangeBucket[] | null;
  /** "by the close on Fri Dec 4" / "at today's close". */
  when?: string | null;
  range?: { q10: number | null; q25: number | null; q75: number | null; q90: number | null } | null;
  /** The gamma map's turning point and which way the model's hedging leans on each side of it. */
  turningPoint?: number | null;
  /** Percent changes: the ticker against the market (SPY). */
  strength?: readonly StrengthRow[] | null;
  marketName?: string;
  /** Already worded: "Earnings Dec 9 after the close" ... */
  scheduled?: readonly string[] | null;
}

export interface TickerRead {
  lines: Array<{ key: "range" | "regime" | "above" | "below" | "strength" | "scheduled" | "ifthen"; text: string }>;
  levels: ReadLevel[];
  /** How many lines have two sources on one price. */
  agreeing: number;
}

/** Shown under the list: what the tags mean and what they do not. */
export const READ_BASIS =
  "Each level is tagged with where it comes from: the gamma map (a model of option positioning), the chart (prices the ticker actually turned at or closed at), and off-exchange trading (where the most sampled dollars changed hands). 'Sources agree' means two different sources land within a quarter of a percent of each other; it is not a strength rating. A priced chance comes from this week's option prices and is of the week's close being past the level, not of the price touching it. The ends of the priced range are not listed as levels: they are not prices anything turned at. Nothing here is added into a score or a direction.";

export function tickerRead(i: TickerReadInput): TickerRead {
  const p = (n: number) => fmt(n, i.spot);
  const levels = mergeLevels(i.spot, i.levels, { step: i.step, buckets: i.buckets });
  const lines: TickerRead["lines"] = [];
  const r = i.range;
  if (r && i.when && r.q10 != null && r.q90 != null) {
    lines.push({ key: "range", text: `Options price ${i.symbol} to finish ${i.when} between ${p(r.q10)} and ${p(r.q90)} (the middle 80% of the pricing)${r.q25 != null && r.q75 != null ? `, most tightly ${p(r.q25)} to ${p(r.q75)} (the middle half)` : ""}.` });
  }
  const tp = i.turningPoint;
  if (tp != null && Number.isFinite(tp) && tp > 0) {
    // Which way hedging leans on each side is not said: the turning point is the sign change nearest the
    // price, and with more than one such price the side alone does not decide the sign.
    const d = ((tp - i.spot) / i.spot) * 100;
    lines.push({ key: "regime", text: `The gamma map's turning point is ${p(tp)}, ${Math.abs(d).toFixed(1)}% ${d >= 0 ? "above" : "below"} the price: where the model's dealer hedging switches between leaning against moves and adding to them. A model of positioning, not a measurement.` });
  }
  const up = levels.filter((l) => l.side === "above"), down = levels.filter((l) => l.side === "below");
  if (up[0]) lines.push({ key: "above", text: `Nearest level above: ${levelLine(up[0], i.spot)}.` });
  if (down[0]) lines.push({ key: "below", text: `Nearest level below: ${levelLine(down[0], i.spot)}.` });
  const s = (i.strength ?? []).filter((x) => x.ticker != null && x.market != null && Number.isFinite(x.ticker) && Number.isFinite(x.market));
  if (s.length) {
    lines.push({ key: "strength", text: `${i.symbol} against ${i.marketName ?? "SPY"}: ${s.map((x) => `${x.label} ${pct1(x.ticker as number)} against ${pct1(x.market as number)}`).join("; ")}.` });
  }
  const sch = (i.scheduled ?? []).filter(Boolean);
  if (sch.length) lines.push({ key: "scheduled", text: `Scheduled: ${sch.join("; ")}.` });
  if (up[0] || down[0]) {
    const next = (xs: ReadLevel[]) => (xs[1] ? `the next labelled level is ${p(xs[1].price)}` : "no labelled level is mapped beyond it");
    const parts: string[] = [];
    if (up[0]) parts.push(`Past ${p(up[0].price)} on the way up, ${next(up)}`);
    if (down[0]) parts.push(`${up[0] ? "under" : "Under"} ${p(down[0].price)} on the way down, ${next(down)}`);
    lines.push({ key: "ifthen", text: `${parts.join("; ")}. These are where the listed sources put the next level, not a call that the price goes there.` });
  }
  return { lines, levels, agreeing: levels.filter((l) => l.agrees).length };
}

// ── chart levels and strength from daily bars ────────────────────────────────────────────────────────────
export interface DayBar { day: string; high: number; low: number; close: number }

/** Prior session's high, low and close, and the 20-session high and low (prior sessions only). */
export function chartLevels(bars: readonly DayBar[]): SourcedLevel[] {
  const b = bars.filter((x) => x && [x.high, x.low, x.close].every((v) => Number.isFinite(v) && v > 0));
  if (!b.length) return [];
  const last = b[b.length - 1];
  const out: SourcedLevel[] = [
    { price: last.high, name: "prior-day high", source: "chart" },
    { price: last.low, name: "prior-day low", source: "chart" },
    { price: last.close, name: "prior-day close", source: "chart" },
  ];
  const win = b.slice(-20);
  if (win.length >= 10) {
    const hi = Math.max(...win.map((x) => x.high)), lo = Math.min(...win.map((x) => x.low));
    if (Math.abs(hi - last.high) > 1e-9) out.push({ price: hi, name: `${win.length}-session high`, source: "chart" });
    if (Math.abs(lo - last.low) > 1e-9) out.push({ price: lo, name: `${win.length}-session low`, source: "chart" });
  }
  return out;
}

/** Percent change of `now` against the close `back` sessions before the last bar; null when the history is too short. */
export function changeOver(closes: readonly number[], now: number, back: number): number | null {
  // closes are prior settled sessions, oldest first; back = 1 is against the last of them.
  const base = closes[closes.length - back];
  return base != null && base > 0 && now > 0 ? (now / base - 1) * 100 : null;
}

/**
 * The session a quote's regular-session price belongs to. A regular-session trade time says it outright. A
 * streamed quote has none: its price is today's only once today's session has opened; before the open, at a
 * weekend or on a holiday it is the last session's close, whatever the quote's own time says.
 */
export function priceSession(q: { price: number | null | undefined; tradeMs?: number | null; quoteMs?: number | null }): { price: number; when: number | null; day: string } | null {
  if (!(typeof q.price === "number" && q.price > 0)) return null;
  if (typeof q.tradeMs === "number" && Number.isFinite(q.tradeMs)) return { price: q.price, when: q.tradeMs, day: etDate(q.tradeMs) };
  if (!(typeof q.quoteMs === "number" && Number.isFinite(q.quoteMs))) return null;
  const qDay = etDate(q.quoteMs);
  const openMs = isTradingDay(qDay) ? sessionOpenMs(qDay) : null;
  if (openMs != null && q.quoteMs >= openMs) return { price: q.price, when: q.quoteMs, day: qDay };
  return { price: q.price, when: null, day: prevTradingDay(qDay) };
}

// ── how to play the levels, and macro ties ───────────────────────────────────────────────────────────────
// Owner, 2026-12-01: "a more defined summary of the stock levels to see how to play it ... how to trade this
// ticker", for every ticker, "factoring macro things for tickers that are more macro involved".
// The plan is the level list said as scenarios: where the price sits, what is next on each side and how the
// options market prices finishing past it, and what is scheduled that could change it. Scenarios with their
// numbers; never an instruction to buy or sell.

export interface GamePlanInput {
  symbol: string; spot: number;
  levels: readonly ReadLevel[];
  range?: { q10: number | null; q90: number | null } | null;
  /** "by the close on Fri Dec 4" */
  when?: string | null;
  /** Already worded things that could change the picture: earnings, a macro release. */
  watch?: readonly string[] | null;
}

const what = (l: ReadLevel) => l.parts.map((p) => `${p.name}, ${p.source}`).join(" + ");

export function gamePlan(i: GamePlanInput): string[] {
  const p = (n: number) => fmt(n, i.spot);
  const up = i.levels.filter((l) => l.side === "above"), down = i.levels.filter((l) => l.side === "below");
  if (!up.length && !down.length) return [];
  const out: string[] = [];
  if (up[0] && down[0]) out.push(`Now: ${i.symbol} is between ${p(down[0].price)} (${what(down[0])}) and ${p(up[0].price)} (${what(up[0])}).`);
  const side = (xs: ReadLevel[], dir: "above" | "below") => {
    const a = xs[0]; if (!a) return;
    const chance = a.chancePast != null ? ` Options price a ${Math.round(a.chancePast * 100)}% chance of the week finishing ${dir} it.` : "";
    const next = xs[1] ? `the next level is ${p(xs[1].price)} (${what(xs[1])})` : "no further level is mapped";
    const end = dir === "above" ? i.range?.q90 : i.range?.q10;
    const edge = end != null && i.when ? ` The priced range ${i.when} ${dir === "above" ? "tops out" : "bottoms out"} near ${p(end)}${xs[1] && (dir === "above" ? xs[1].price > end : xs[1].price < end) ? ", short of that next level" : ""}.` : "";
    out.push(`${dir === "above" ? "If it gets above" : "If it gets below"} ${p(a.price)}${a.agrees ? " (two sources agree on this level)" : ""}: ${next}.${chance}${edge}`);
  };
  side(up, "above"); side(down, "below");
  const w = (i.watch ?? []).filter(Boolean);
  if (w.length) out.push(`What could change this: ${w.join("; ")}.`);
  out.push("Scenarios from the levels and option prices above, not instructions: where to act, and whether to, is the reader's call.");
  return out;
}

export interface MacroFactor { key: string; name: string; closes: Readonly<Record<string, number>> }
export interface MacroTie { key: string; name: string; days: number; sameWay: number; opposite: number; beta: number; corr: number; tied: "with" | "against" | null }

/** A tie is called only from this many shared sessions. Hand-set. */
export const MACRO_MIN_DAYS = 40;
/** ...and when the two moved the same way (or opposite ways) on at least this share of them, with this correlation. Hand-set. */
export const MACRO_SAME_SHARE = 0.62;
export const MACRO_MIN_CORR = 0.45;

/** Daily percent changes on the days both have, most recent `window` of them. */
export function macroTie(ticker: Readonly<Record<string, number>>, f: MacroFactor, window = 60): MacroTie {
  const days = Object.keys(ticker).filter((d) => f.closes[d] != null).sort();
  const a: number[] = [], b: number[] = [];
  for (let k = 1; k < days.length; k++) {
    const t0 = ticker[days[k - 1]], t1 = ticker[days[k]], m0 = f.closes[days[k - 1]], m1 = f.closes[days[k]];
    if (![t0, t1, m0, m1].every((v) => Number.isFinite(v) && v > 0)) continue;
    a.push(t1 / t0 - 1); b.push(m1 / m0 - 1);
  }
  const x = a.slice(-window), y = b.slice(-window), n = x.length;
  if (n < 2) return { key: f.key, name: f.name, days: n, sameWay: 0, opposite: 0, beta: 0, corr: 0, tied: null };
  const mx = x.reduce((s, v) => s + v, 0) / n, my = y.reduce((s, v) => s + v, 0) / n;
  // A day when either side did not move is neither the same way nor the opposite way.
  let sxy = 0, sxx = 0, syy = 0, same = 0, opp = 0;
  for (let k = 0; k < n; k++) { sxy += (x[k] - mx) * (y[k] - my); sxx += (x[k] - mx) ** 2; syy += (y[k] - my) ** 2; if (x[k] * y[k] > 0) same++; else if (x[k] * y[k] < 0) opp++; }
  const corr = sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0, beta = syy > 0 ? sxy / syy : 0;
  const tied = n >= MACRO_MIN_DAYS && Math.abs(corr) >= MACRO_MIN_CORR ? (corr > 0 && same / n >= MACRO_SAME_SHARE ? "with" as const : corr < 0 && opp / n >= MACRO_SAME_SHARE ? "against" as const : null) : null;
  return { key: f.key, name: f.name, days: n, sameWay: same, opposite: opp, beta, corr, tied };
}

/** One sentence, only when at least one tie is called; null otherwise (the line then does not appear). */
export function macroLine(symbol: string, ties: readonly MacroTie[]): string | null {
  const t = ties.filter((x) => x.tied);
  if (!t.length) return null;
  const say = (x: MacroTie) => x.tied === "with"
    ? `the same way as ${x.name} on ${x.sameWay} of the last ${x.days} sessions (about ${Math.abs(x.beta).toFixed(1)}% for each 1% in it)`
    : `the opposite way to ${x.name} on ${x.opposite} of the last ${x.days} sessions (about ${Math.abs(x.beta).toFixed(1)}% against each 1% in it)`;
  const rest = ties.filter((x) => !x.tied && x.days >= MACRO_MIN_DAYS).map((x) => x.name);
  return `Macro ties: ${symbol} has moved ${t.map(say).join("; ")}.${rest.length ? ` No steady tie to ${rest.join(", ")}.` : ""} What has been, over one stretch; ties come and go.`;
}
