// The play card: one ticker's levels laid out the way a trader writes a plan.
//
// Owner, 2026-12-01, with a sheet from a friend's desk as the model: "Trigger ... Stop ... Targets ...
// Heatmap ... Map shape ... something like this on how to play it, but appealing and soft and good looking
// for a professional user". Every figure comes from a stated rule over data the tab already has:
//   trigger  the nearest mapped level on that side (an hourly close through it is the reader's condition)
//   stop     half an average daily range (14 sessions) back through the trigger
//   targets  the next two mapped levels beyond the trigger; where the map has none, one and two average ranges
//   path     the gamma map's own nodes each way, their sign, the largest strike and where expiries stack
// The card shows both sides: nothing here picks one. The rules are hand-set and have no record yet, and the
// card says so. Pure, no I/O.
import type { ReadLevel } from "./tickerRead";

export interface HeatCells {
  spot: number; strikes: number[]; expiries: Array<{ label: string; dte: number }>;
  cells: Array<{ strikeIdx: number; expIdx: number; exposure: number }>;
}
export interface MapNode { strike: number; total: number; sign: "positive" | "negative" }
export interface MapShape {
  nodes: MapNode[];
  up: MapNode[]; down: MapNode[];
  crown: (MapNode & { expiry: string | null }) | null;
  stacked: Array<{ strike: number; expiries: number }>;
  /** Hedging dollars below the price against above, when one side is at least 1.5 times the other. */
  heavier: { side: "below" | "above"; ratio: number } | null;
  airUpPct: number | null; airDownPct: number | null;
  chips: string[]; path: string[];
}

/** A strike is a node when its total across expiries is at least this share of the largest. Hand-set. */
export const NODE_SHARE = 0.25;
/** The next node further than this from the price is called an air pocket. Hand-set. */
export const AIR_POCKET_PCT = 3;

const f2 = (n: number, spot: number) => (spot >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : Number.isInteger(n) ? String(n) : n.toFixed(2));
const shortExp = (label: string) => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(label); return m ? `${m[1]}/${m[2]}` : label; };

export function mapShape(h: HeatCells | null | undefined): MapShape | null {
  if (!h || !(h.spot > 0) || !Array.isArray(h.cells) || !h.cells.length) return null;
  const total = new Map<number, number>(), byExp = new Map<number, Map<number, number>>();
  for (const c of h.cells) {
    const k = h.strikes[c.strikeIdx];
    if (!Number.isFinite(k) || !Number.isFinite(c.exposure)) continue;
    total.set(k, (total.get(k) ?? 0) + c.exposure);
    let m = byExp.get(c.expIdx); if (!m) byExp.set(c.expIdx, (m = new Map()));
    m.set(k, (m.get(k) ?? 0) + c.exposure);
  }
  const all = [...total.entries()].map(([strike, t]) => ({ strike, total: t, sign: t >= 0 ? "positive" as const : "negative" as const }));
  const max = Math.max(0, ...all.map((n) => Math.abs(n.total)));
  if (!(max > 0)) return null;
  const nodes = all.filter((n) => Math.abs(n.total) >= NODE_SHARE * max).sort((a, b) => a.strike - b.strike);
  const up = nodes.filter((n) => n.strike > h.spot), down = nodes.filter((n) => n.strike < h.spot).reverse();
  const top = all.slice().sort((a, b) => Math.abs(b.total) - Math.abs(a.total))[0];
  let crownExp: string | null = null, best = 0;
  byExp.forEach((m, e) => { const v = Math.abs(m.get(top.strike) ?? 0); if (v > best) { best = v; crownExp = h.expiries[e]?.label ?? null; } });
  const peakCount = new Map<number, number>();
  byExp.forEach((m) => { let pk: number | null = null, pv = 0; m.forEach((v, k) => { if (Math.abs(v) > pv) { pv = Math.abs(v); pk = k; } }); if (pk != null) peakCount.set(pk, (peakCount.get(pk) ?? 0) + 1); });
  const stacked = [...peakCount.entries()].filter(([, n]) => n >= 2).map(([strike, expiries]) => ({ strike, expiries })).sort((a, b) => b.expiries - a.expiries);
  const below = all.filter((n) => n.strike < h.spot).reduce((s, n) => s + Math.abs(n.total), 0), above = all.filter((n) => n.strike > h.spot).reduce((s, n) => s + Math.abs(n.total), 0);
  const heavier = below > 0 && above > 0 && Math.max(below, above) / Math.min(below, above) >= 1.5 ? { side: below > above ? "below" as const : "above" as const, ratio: Math.max(below, above) / Math.min(below, above) } : null;
  const pctTo = (n: MapNode | undefined) => (n ? (Math.abs(n.strike - h.spot) / h.spot) * 100 : null);
  const airUpPct = pctTo(up[0]), airDownPct = pctTo(down[0]);
  const p = (n: number) => f2(n, h.spot);
  const chips: string[] = [];
  chips.push(up.length && down.length ? "two-way" : up.length ? "nodes above only" : down.length ? "nodes below only" : "no node near");
  if (airUpPct != null && airUpPct >= AIR_POCKET_PCT) chips.push(`air pocket up (${airUpPct.toFixed(1)}% to next node)`);
  if (airDownPct != null && airDownPct >= AIR_POCKET_PCT) chips.push(`air pocket down (${airDownPct.toFixed(1)}% to next node)`);
  for (const s of stacked.slice(0, 2)) chips.push(`stacked ${p(s.strike)} (${s.expiries} expiries)`);
  if (heavier) chips.push(`gamma heavier ${heavier.side} (${heavier.ratio.toFixed(1)}x)`);
  else if (below > 0 && !(above > 0)) chips.push("all mapped gamma below the price");
  else if (above > 0 && !(below > 0)) chips.push("all mapped gamma above the price");
  const crown = { ...top, expiry: crownExp };
  chips.push(`largest strike ${p(crown.strike)}${crown.expiry ? ` ${shortExp(crown.expiry)}` : ""} (${crown.sign} gamma)`);
  const say = (n: MapNode) => `${p(n.strike)} (${n.sign} gamma)`;
  const path: string[] = [];
  if (down[0]) path.push(`Below the price, the next node down is ${say(down[0])}${down[1] ? `, then ${say(down[1])}` : ""}.`);
  if (up[0]) path.push(`Above it, the next node up is ${say(up[0])}${up[1] ? `, then ${say(up[1])}` : ""}.`);
  return { nodes, up, down, crown, stacked, heavier, airUpPct, airDownPct, chips, path };
}

/** Average true range over the last `n` settled sessions; null with fewer than n + 1 bars. */
export function averageRange(bars: ReadonlyArray<{ high: number; low: number; close: number }>, n = 14): number | null {
  if (bars.length < n + 1) return null;
  let sum = 0;
  for (let k = bars.length - n; k < bars.length; k++) {
    const b = bars[k], pc = bars[k - 1].close;
    sum += Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
  }
  return sum / n;
}

export interface PlaySide {
  side: "up" | "down";
  trigger: { price: number; what: string; agrees: boolean };
  stop: number | null;
  targets: Array<{ price: number; what: string; chance: number | null; fromRange: boolean }>;
}
export interface PlayCard { up: PlaySide | null; down: PlaySide | null; range: number | null; notes: string[] }

/** A mapped level counts as a target only within this many average daily ranges of the trigger. Hand-set. */
export const TARGET_MAX_RANGES = 2;
/** The stop sits this many average daily ranges back through the trigger. Hand-set. */
export const STOP_RANGES = 0.5;

export function playCard(i: { spot: number; levels: readonly ReadLevel[]; averageRange: number | null }): PlayCard {
  const atr = i.averageRange != null && i.averageRange > 0 ? i.averageRange : null;
  const mk = (side: "up" | "down"): PlaySide | null => {
    const xs = i.levels.filter((l) => l.side === (side === "up" ? "above" : "below"));
    const t = xs[0]; if (!t) return null;
    const dir = side === "up" ? 1 : -1;
    const what = (l: ReadLevel) => l.parts.map((p) => p.name).join(" + ");
    // A mapped level further than two average daily ranges past the trigger is not a target for this plan
    // (seen live 2026-12-01: SNDK's second upside target was its 20-session high, 54% away).
    const reach = (l: ReadLevel) => atr == null || Math.abs(l.price - t.price) <= TARGET_MAX_RANGES * atr + 1e-9;
    const targets: PlaySide["targets"] = xs.slice(1).filter(reach).slice(0, 2).map((l) => ({ price: l.price, what: what(l), chance: l.chancePast, fromRange: false }));
    // Range targets only fill in beyond the last mapped one, so targets always run nearest first.
    if (atr != null) {
      const far = targets.length ? Math.abs(targets[targets.length - 1].price - t.price) : 0;
      for (let k = 1; k <= 2 && targets.length < 2; k++) {
        if (k * atr <= far + 1e-9) continue;
        targets.push({ price: t.price + dir * k * atr, what: `${k === 1 ? "one average daily range" : "two average daily ranges"} past the trigger`, chance: null, fromRange: true });
      }
    }
    return { side, trigger: { price: t.price, what: what(t), agrees: t.agrees }, stop: atr != null ? t.price - dir * STOP_RANGES * atr : null, targets };
  };
  const notes = [
    "Both sides are shown; nothing here picks one. A trigger is the nearest mapped level on that side: an hourly close through it is the condition a trader would wait for. The desk does not check whether that close has happened.",
    `The stop is ${STOP_RANGES === 0.5 ? "half" : STOP_RANGES} an average daily range (last 14 sessions) back through the trigger. Targets are the next mapped levels within two average ranges of the trigger; where the map has none that near, one and two average ranges.`,
    "These rules are hand-set. Their record is kept: each side's plan is saved at the first read in a regular session and graded after that session's close from 5-minute bars (did an hourly close go through the trigger, and then which came first, the first target or the stop). The counts are under the card; they cover only tickers someone opened, saved at whatever time that first read was, and tickers that move together on one day are not independent tries. A plan laid out from levels, not a recommendation, and the desk never places orders.",
  ];
  return { up: mk("up"), down: mk("down"), range: atr, notes };
}
