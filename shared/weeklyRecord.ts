// shared/weeklyRecord.ts
//
// The one weekly record (owner's review of Sunday, December 20, 2026, R-X4: "each predictive tab should be graded and
// kept: which levels were reached, on which day, week by week"). Pure: the row shape every source is mapped into, the
// one gate in front of a rate, and the words of the one card. The reader is server/weeklyRecordRows.ts.
//
// Nothing is graded here. A row arrives with the outcome its own record gave it (or, for the Models paths and levels,
// the one server/modelsRecord.ts gave it), and this file only counts:
//   - A level is reached, or not reached, or not graded with the reason. "held" and "broke" are reached levels whose own
//     record also says what followed. When the bars cannot say whether a touch came before the save (`maybe`), the count
//     is given between two numbers, as on Outlook: "between 3 and 5 of 9 reached".
//   - A range held the close (inside) or did not (outside). Ranges are priced or sized to hold different shares of
//     closes, so two sources' ranges are never added into one rate.
//   - A row still waiting for its bars is in no count but "waiting".
// The gate: counts with their n always; a percentage only from RATE_MIN_SESSIONS different save days, for one source.
// Save days, not rows: twenty levels saved on one morning are one morning.
import { fullDate } from "./fullDate";
import { LEVEL_RECORD_RULES, MORNING_DISTANCE } from "./levelRecord";
import { dayName, weekOf } from "./outlookWindowRecord";

/** Different save days a source needs before a percentage shows. Owner decision R-D18 (20 or 30): 30, the stricter, until he says. */
export const RATE_MIN_SESSIONS = 30;
/** Weeks listed in the Details, newest first. */
export const WEEKS_LISTED = 6;

export type RecordTab = "Signals" | "Outlook" | "Chart" | "Models" | "Heatseeker" | "Trade Desk" | "Regime";
export const RECORD_TABS: readonly RecordTab[] = ["Signals", "Outlook", "Chart", "Models", "Heatseeker", "Trade Desk", "Regime"];
export type LevelOutcome = "reached" | "held" | "broke" | "not reached" | "not graded";
export type RangeOutcome = "inside" | "outside" | "not graded";

interface RowBase {
  tab: RecordTab;
  /** The source inside the tab ("morning levels", "priced paths"): the unit a rate is counted on. */
  set: string;
  symbol: string;
  name: string;
  savedMs: number;
  /** The session the row was saved in (New York date). */
  savedDay: string;
  /** Why it is not graded. */
  why?: string | null;
}
export interface LevelRow extends RowBase {
  kind: "level";
  value: number | null;
  /** Null while its bars have not settled. */
  outcome: LevelOutcome | null;
  reachedDay: string | null;
  /** Not graded because the only touch may have come before the save: it may have been reached. */
  maybe?: boolean;
}
export interface RangeRow extends RowBase {
  kind: "range";
  lo: number | null;
  hi: number | null;
  /** The date whose close it is about. */
  forDay: string | null;
  outcome: RangeOutcome | null;
}
export type RecordRow = LevelRow | RangeRow;

export interface Counts {
  /** Levels saved; reached at least `low`, at most `high`, of `n` the bars could answer for. */
  levels: { saved: number; low: number; high: number; n: number; held: number; broke: number; waiting: number; leftOut: number };
  /** Ranges saved; `inside` of `n` graded held the close. */
  ranges: { saved: number; inside: number; n: number; waiting: number; leftOut: number };
  /** Different save days among the graded rows, levels and ranges apart: what the gate counts. */
  levelDays: number;
  rangeDays: number;
  /** Different dates the graded ranges are about: ranges saved on different days for one date share one close. */
  rangeEnds: number;
}

export function countRows(rows: readonly RecordRow[]): Counts {
  const c: Counts = { levels: { saved: 0, low: 0, high: 0, n: 0, held: 0, broke: 0, waiting: 0, leftOut: 0 }, ranges: { saved: 0, inside: 0, n: 0, waiting: 0, leftOut: 0 }, levelDays: 0, rangeDays: 0, rangeEnds: 0 };
  const lv = new Set<string>(), rg = new Set<string>(), ends = new Set<string>();
  for (const r of rows) {
    if (r.kind === "level") {
      const x = c.levels;
      x.saved++;
      if (r.outcome == null) x.waiting++;
      else if (r.outcome === "not graded" && !r.maybe) x.leftOut++;
      else {
        x.n++; lv.add(r.savedDay);
        if (r.outcome === "not graded") x.high++;
        else if (r.outcome !== "not reached") { x.low++; x.high++; if (r.outcome === "held") x.held++; if (r.outcome === "broke") x.broke++; }
      }
    } else {
      const x = c.ranges;
      x.saved++;
      if (r.outcome == null) x.waiting++;
      else if (r.outcome === "not graded") x.leftOut++;
      else { x.n++; rg.add(r.savedDay); if (r.forDay) ends.add(r.forDay); if (r.outcome === "inside") x.inside++; }
    }
  }
  c.levelDays = lv.size; c.rangeDays = rg.size; c.rangeEnds = ends.size;
  return c;
}

/** The one gate: whether a percentage may show beside a count graded on this many different save days. */
export const rateAllowed = (days: number): boolean => days >= RATE_MIN_SESSIONS;
const pct = (k: number, n: number) => `${Math.round((k / n) * 100)}%`;
const between = (lo: number, hi: number) => (lo === hi ? `${lo}` : `between ${lo} and ${hi}`);

/** "between 3 and 5 of 9 reached (n=9)", with the percentage after it only when `days` passes the gate. */
export function levelText(l: Counts["levels"], days = 0): string {
  if (!l.n) return "none graded yet (n=0)";
  const rate = rateAllowed(days) ? `, ${l.low === l.high ? pct(l.low, l.n) : `between ${pct(l.low, l.n)} and ${pct(l.high, l.n)}`}` : "";
  return `${between(l.low, l.high)} of ${l.n} reached (n=${l.n})${rate}`;
}
/** "6 of 9 closes inside (n=9)", with the percentage after it only when `days` passes the gate. */
export function rangeText(r: Counts["ranges"], days = 0): string {
  if (!r.n) return "none graded yet (n=0)";
  return `${r.inside} of ${r.n} closes inside (n=${r.n})${rateAllowed(days) ? `, ${pct(r.inside, r.n)}` : ""}`;
}

export interface NotRecorded { where: string; why: string }
/** What gives a level or a path and has no rows here, in plain words. Pinned by tests/quant/weekly-record.test.ts. */
export const NOT_RECORDED: readonly NotRecorded[] = [
  { where: "Heatseeker after the morning", why: "its strike map changes with every read, and only the read of 9:45 AM ET is saved. Its path, its level bands and its Killbox are not saved" },
  { where: "Trade Desk level board", why: "its own record counts prior-day, pivot and opening-range levels by kind and keeps no row for each week" },
  { where: "Chart levels on other tickers", why: "the banner, the levels by horizon and the dark pool levels are saved on SPY only. The 1 month horizon is the banner's set and is counted there, once" },
  { where: "Regime calls", why: "its trend or chop calls are graded on their own card and are not levels" },
  { where: "Models VIX paths", why: "VIX options settle on a special opening price that the daily bars do not hold, so they could not be graded" },
  { where: "Models opening re-read and forward cone", why: "the re-reads are saved but not graded, and the cone is not saved" },
  { where: "Edge Lab", why: "its gamma curve, skew and volatility readings are not saved as levels" },
  { where: "Crypto", why: "it keeps its own graded record, on other markets and other rules" },
];

export interface SetView { tab: RecordTab; set: string; line: string }
export interface WeekView { week: string; title: string; lines: string[] }
export interface WeeklyView {
  state: "ok" | "off";
  /** Why nothing is recorded here; null when recording. */
  reason: string | null;
  asOfMs: number;
  /** The newest week with a row; null when there is none. */
  latest: { week: string; counts: Counts } | null;
  /** One line per source, all weeks together: the only place a percentage can show. */
  sets: SetView[];
  weeks: WeekView[];
  notRecorded: readonly NotRecorded[];
  /** Sources whose rows could not be read, with why. */
  unread: Array<{ source: string; why: string }>;
  rule: string;
}

export const WEEKLY_RULE =
  `Each row keeps the grade its own record gave it; nothing is graded a second time. Models paths and levels are saved at the first read between 9:35 AM and noon ET and graded only from settled daily bars. The Chart banner, levels by horizon, dark pool levels, 12-expiry map, strike map and pivot card are saved once a trading day at 9:45 AM ET, by 10:00 AM ET at the latest, and graded only from that session's 1-minute bars after the save; the pivot card's option levels are S&P 500 options, and dark pool levels come from FINRA's file of the session before. The 13-week path is saved once a week and each range graded on its own date's settled close. Held and broke are not one distance: for Signals' morning levels a 1-minute close ${LEVEL_RECORD_RULES.awayPts} index points back from the level or ${LEVEL_RECORD_RULES.throughPts} through it, for those morning cards ${(MORNING_DISTANCE * 100).toFixed(2)}% of the level either way, both inside ${LEVEL_RECORD_RULES.horizonMin} minutes of the first touch; for unusual-volume areas, a close beyond the far edge, or back out of the near edge by half the area's width. A count given between two numbers means the bars cannot say whether some touches came before the save. Rows not graded are left out of n and counted apart. A percentage shows only for one source with ${RATE_MIN_SESSIONS} different save days graded. For ranges it also needs as many separate end dates. Levels saved together, and windows that overlap, are not independent.`;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const px = (n: number) => (n >= 1000 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2));
const listed = (xs: string[], max = 8) => (xs.length > max ? `${xs.slice(0, max).join("; ")}; and ${xs.length - max} more` : xs.join("; "));
const label = (r: LevelRow) => `${r.symbol} ${r.name}${r.value != null ? ` ${px(r.value)}` : ""}`;

/** One source's counts as one line. `gate` false for a single week: a week never shows a percentage. */
export function setLine(rows: readonly RecordRow[], gate = true): string {
  const c = countRows(rows), out: string[] = [];
  if (c.levels.saved) {
    const after = c.levels.held || c.levels.broke ? `, ${c.levels.held} held and ${c.levels.broke} broke` : "";
    const rest = [c.levels.waiting ? `${c.levels.waiting} waiting` : null, c.levels.leftOut ? `${c.levels.leftOut} not graded` : null].filter(Boolean).join(", ");
    out.push(`${plural(c.levels.saved, "level")} saved, ${levelText(c.levels, gate ? c.levelDays : 0)}${after}${rest ? `; ${rest}` : ""}`);
  }
  if (c.ranges.saved) {
    const rest = [c.ranges.waiting ? `${c.ranges.waiting} waiting` : null, c.ranges.leftOut ? `${c.ranges.leftOut} not graded` : null].filter(Boolean).join(", ");
    out.push(`${plural(c.ranges.saved, "range")} saved, ${rangeText(c.ranges, gate ? Math.min(c.rangeDays, c.rangeEnds || c.rangeDays) : 0)}${c.rangeEnds && c.rangeEnds < c.ranges.n ? ` on ${c.rangeEnds} separate end ${c.rangeEnds === 1 ? "date" : "dates"}` : ""}${rest ? `; ${rest}` : ""}`);
  }
  return `${out.join(". ")}.`;
}

function groups(rows: readonly RecordRow[]): Array<{ tab: RecordTab; set: string; rows: RecordRow[] }> {
  const by = new Map<string, { tab: RecordTab; set: string; rows: RecordRow[] }>();
  for (const r of rows) {
    const k = `${r.tab}|${r.set}`;
    (by.get(k) ?? by.set(k, { tab: r.tab, set: r.set, rows: [] }).get(k)!).rows.push(r);
  }
  return [...by.values()].sort((a, b) => RECORD_TABS.indexOf(a.tab) - RECORD_TABS.indexOf(b.tab) || a.set.localeCompare(b.set));
}

export function weeklyView(rows: readonly RecordRow[], o: { asOfMs: number; off?: string | null; unread?: WeeklyView["unread"] }): WeeklyView {
  const base = { asOfMs: o.asOfMs, notRecorded: NOT_RECORDED, unread: o.unread ?? [], rule: WEEKLY_RULE };
  if (o.off) return { ...base, state: "off", reason: o.off, latest: null, sets: [], weeks: [] };
  const byWeek = new Map<string, RecordRow[]>();
  for (const r of rows) { const w = weekOf(r.savedDay); (byWeek.get(w) ?? byWeek.set(w, []).get(w)!).push(r); }
  const order = [...byWeek.keys()].sort().reverse();
  const weeks = order.slice(0, WEEKS_LISTED).map((w) => ({
    week: w, title: `Week of ${fullDate(w)}`,
    lines: groups(byWeek.get(w)!).map((g) => {
      const reached = g.rows.filter((r): r is LevelRow => r.kind === "level" && (r.outcome === "reached" || r.outcome === "held" || r.outcome === "broke"))
        .map((r) => `${label(r)}${r.reachedDay ? ` on ${dayName(r.reachedDay)}` : ""}`);
      const why = [...new Set(g.rows.filter((r) => r.outcome === "not graded" && r.why).map((r) => r.why as string))];
      return `${g.tab}, ${g.set}: ${setLine(g.rows, false)}${reached.length ? ` Reached: ${listed(reached)}.` : ""}${why.length ? ` Not graded because: ${listed(why, 4)}.` : ""}`;
    }),
  }));
  return {
    ...base, state: "ok", reason: null, weeks,
    latest: order.length ? { week: order[0], counts: countRows(byWeek.get(order[0])!) } : null,
    sets: groups(rows).map((g) => ({ tab: g.tab, set: g.set, line: setLine(g.rows) })),
  };
}

export const CARD_TITLE = "Weekly record";
export interface FaceTile { label: string; value: string; sub: string }
export interface WeeklyFace { week: string | null; tiles: FaceTile[]; note: string | null }
/**
 * The record's part of the card's face: how many rows the newest week saved, how many are graded and how many wait. No
 * result: the sources do not measure one thing (one ceiling is saved by four of them, and ranges are priced to hold
 * different shares), so results are in the Details, each under its own source.
 */
export function weeklyFace(v: WeeklyView | null, failed = false): WeeklyFace {
  const say = (note: string): WeeklyFace => ({ week: null, tiles: [], note });
  if (!v) return say(failed ? "Not read: the request failed. It is asked again by itself." : "Reading the record…");
  if (v.state === "off") return say(`Nothing is recorded: ${v.reason}.`);
  if (!v.latest) return say(v.unread.length ? `No week is recorded yet; ${plural(v.unread.length, "source")} not read.` : "No week is recorded yet.");
  const { levels, ranges } = v.latest.counts;
  const tile = (label: string, c: { saved: number; n: number; waiting: number; leftOut: number }): FaceTile =>
    ({ label, value: c.saved.toLocaleString("en-US"), sub: `${c.n} graded, ${c.waiting} waiting${c.leftOut ? `, ${c.leftOut} left out` : ""}` });
  return { week: `Week of ${fullDate(v.latest.week)}`, note: null, tiles: [tile("Levels saved", levels), tile("Ranges saved", ranges)] };
}
/** Every word of that part, for the word budget and Copy for AI. */
export const weeklyFaceText = (f: WeeklyFace): string => [f.week, f.note, ...f.tiles.map((t) => `${t.label}: ${t.value} (${t.sub})`)].filter(Boolean).join(". ");

/** The Details, and the text Copy for AI carries. */
export function weeklyDetails(v: WeeklyView): string[] {
  return [
    ...v.sets.map((s) => `${s.tab}, ${s.set}, all weeks: ${s.line}`),
    ...v.weeks.flatMap((w) => w.lines.map((l) => `${w.title}. ${l}`)),
    ...(v.unread.length ? [`Not read: ${v.unread.map((u) => `${u.source} (${u.why})`).join("; ")}.`] : []),
    ...v.notRecorded.map((n) => `Not recorded, ${n.where}: ${n.why}.`),
    v.rule,
  ];
}
