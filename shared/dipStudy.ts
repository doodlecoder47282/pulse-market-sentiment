// What followed past moves like today's.
//
// Owner, 2026-12-01: "when SPX drops a certain percent, the chances of it going up are this much". This is a
// count over the ticker's own daily closes: on past days with a one-day move at least as large as a named
// size (or a close at least that far under its 20-session high), how often was the close higher 1, 5 and 20
// sessions later. Beside it, the same count for every day, because a broad index is higher after most
// stretches anyway and a number means nothing without that.
//
// What it is not: a forecast, a signal or advice. Past cases are few, they cluster in the same bad months,
// and the next one need not behave like them. So: counts, never a rate without its n; cases closer together
// than five sessions count once; under 20 cases the line says too few to read.
// Pure, no I/O.

export interface DayClose { day: string; close: number }

/** One-day move sizes looked for, percent. Hand-set. */
export const MOVE_SIZES = [1, 1.5, 2, 3, 4] as const;
/** Distances under the 20-session high looked for, percent. Hand-set. */
export const PULLBACK_SIZES = [3, 5, 7, 10, 15] as const;
export const HORIZONS = [1, 5, 20] as const;
/** Cases closer together than this many sessions count once (the first). */
export const CASE_GAP = 5;
export const DIP_MIN_CASES = 20;
/** The split of cases by the fear gauge's close that day. Hand-set. */
export const VIX_SPLIT = 20;
const HIGH_WINDOW = 20;

export interface AfterCount { horizon: number; n: number; higher: number; median: number | null; worst: number | null; best: number | null }
export interface DipCase { kind: "drop" | "rally" | "pullback"; size: number; cases: number; firstDay: string | null; lastDay: string | null; after: AfterCount[]; vix: { side: "above" | "below"; cases: number; unknown: number; after: AfterCount[] } | null }
export interface DipStudy {
  state: "ok" | "quiet" | "unavailable";
  reason: string | null;
  sessions: number; fromDay: string | null; toDay: string | null;
  /** Today's one-day move and distance under the 20-session high, percent. */
  movePct: number | null; underHighPct: number | null;
  found: DipCase[];
  /** Every day in the history, for comparison. */
  baseline: AfterCount[];
  lines: string[];
}

const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** `end`: the last index usable as an outcome. A running price is not an outcome: the session has not finished. */
export function afterOf(closes: readonly number[], idx: readonly number[], end: number): AfterCount[] {
  return HORIZONS.map((h) => {
    const rets: number[] = [];
    for (const i of idx) if (i + h <= end) rets.push((closes[i + h] / closes[i] - 1) * 100);
    return { horizon: h, n: rets.length, higher: rets.filter((r) => r > 0).length, median: median(rets), worst: rets.length ? Math.min(...rets) : null, best: rets.length ? Math.max(...rets) : null };
  });
}

/** Keeps the first of any run of cases closer together than CASE_GAP sessions. */
export function spaced(idx: readonly number[], gap: number = CASE_GAP): number[] {
  const out: number[] = [];
  for (const i of idx) if (!out.length || i - out[out.length - 1] >= gap) out.push(i);
  return out;
}

/** The largest named size the figure reaches, or null when it reaches none. */
export function sizeReached(absPct: number, sizes: readonly number[]): number | null {
  let hit: number | null = null;
  for (const s of sizes) if (absPct >= s - 1e-9) hit = s;
  return hit;
}

const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const signed = (n: number) => `${n >= 0 ? "+" : "-"}${one(Math.abs(n))}%`;
const horizonWords = (h: number) => (h === 1 ? "the next session" : `${h} sessions later`);

export function countsLine(a: AfterCount): string {
  if (!a.n) return `${horizonWords(a.horizon)}: no case has run that long yet`;
  return `${horizonWords(a.horizon)}: higher in ${a.higher} of ${a.n} (middle case ${signed(a.median as number)}, worst ${signed(a.worst as number)})`;
}

export interface DipInput {
  name: string;
  /** Oldest first; the last entry is the day being read (a settled close, or today's running price). */
  days: readonly DayClose[];
  /** True when the last entry is a price from a session still open. */
  lastIsRunning?: boolean;
  /** The fear gauge's close by day, when read. */
  vixByDay?: Readonly<Record<string, number>>;
  /** The fear gauge now. */
  vixNow?: number | null;
  /** Set when the history could not be read at all: said as that, not as a short history. */
  readFailed?: string | null;
}

export function dipStudy(i: DipInput): DipStudy {
  const days = i.days.filter((d) => d && Number.isFinite(d.close) && d.close > 0);
  const base = { sessions: days.length, fromDay: days[0]?.day ?? null, toDay: days[days.length - 1]?.day ?? null, movePct: null, underHighPct: null, found: [] as DipCase[], baseline: [] as AfterCount[], lines: [] as string[] };
  if (i.readFailed != null && !days.length) return { ...base, state: "unavailable", reason: `the price history could not be read just now${i.readFailed ? ` (${i.readFailed})` : ""}` };
  if (days.length < 260) return { ...base, state: "unavailable", reason: `only ${days.length} daily closes: at least a year is needed to count past cases` };
  const c = days.map((d) => d.close);
  const n = c.length, last = n - 1;
  const ret = (k: number) => (c[k] / c[k - 1] - 1) * 100;
  const under = (k: number) => { let hi = 0; for (let j = Math.max(0, k - HIGH_WINDOW + 1); j <= k; j++) hi = Math.max(hi, c[j]); return (1 - c[k] / hi) * 100; };
  const movePct = ret(last), underHighPct = under(last);
  // Past days only: the day being read is never one of its own cases.
  const past = Array.from({ length: last - HIGH_WINDOW }, (_, k) => k + HIGH_WINDOW);
  const end = i.lastIsRunning ? last - 1 : last;
  const baseline = afterOf(c, past, end);

  const vixSide = i.vixNow != null && Number.isFinite(i.vixNow) ? (i.vixNow >= VIX_SPLIT ? "above" : "below") as "above" | "below" : null;
  const withVix = (idx: number[]) => {
    if (!vixSide || !i.vixByDay) return null;
    const sub = idx.filter((k) => { const v = i.vixByDay![days[k].day]; return v != null && Number.isFinite(v) && (vixSide === "above" ? v >= VIX_SPLIT : v < VIX_SPLIT); });
    const unknown = idx.filter((k) => { const v = i.vixByDay![days[k].day]; return v == null || !Number.isFinite(v); }).length;
    return { side: vixSide, cases: sub.length, unknown, after: afterOf(c, sub, end) };
  };
  const mk = (kind: DipCase["kind"], size: number, raw: number[]): DipCase => {
    const idx = spaced(raw);
    return { kind, size, cases: idx.length, firstDay: idx.length ? days[idx[0]].day : null, lastDay: idx.length ? days[idx[idx.length - 1]].day : null, after: afterOf(c, idx, end), vix: withVix(idx) };
  };

  const found: DipCase[] = [];
  const moveSize = sizeReached(Math.abs(movePct), MOVE_SIZES);
  if (moveSize != null) {
    found.push(movePct < 0 ? mk("drop", moveSize, past.filter((k) => ret(k) <= -moveSize)) : mk("rally", moveSize, past.filter((k) => ret(k) >= moveSize)));
  }
  const pullSize = sizeReached(underHighPct, PULLBACK_SIZES);
  // A pullback case is the day the close first went that far under its 20-session high.
  if (pullSize != null) found.push(mk("pullback", pullSize, past.filter((k) => under(k) >= pullSize && under(k - 1) < pullSize)));

  const years = Math.round((n / 252) * 10) / 10;
  const now = i.lastIsRunning ? "so far today" : "at the last close";
  const lines: string[] = [];
  if (!found.length) {
    lines.push(`${i.name} is ${signed(movePct)} ${now} and ${one(underHighPct)}% under its 20-session high: neither is large enough to count past cases for (a one-day move of ${MOVE_SIZES[0]}% or a close ${PULLBACK_SIZES[0]}% under the high).`);
    return { ...base, state: "quiet", reason: null, movePct, underHighPct, found, baseline, lines };
  }
  for (const f of found) {
    const what = f.kind === "drop" ? `a one-day drop of ${f.size}% or more` : f.kind === "rally" ? `a one-day gain of ${f.size}% or more` : `the close first going ${f.size}% or more under its 20-session high`;
    const today = f.kind === "pullback" ? `${i.name} is ${one(underHighPct)}% under its 20-session high ${now}` : `${i.name} is ${signed(movePct)} ${now}`;
    const few = f.cases < DIP_MIN_CASES ? ` Too few to read much into (under ${DIP_MIN_CASES}).` : "";
    lines.push(`${today}. Past cases of ${what} in ${years} years of daily closes: ${f.cases}.${few}`);
    if (f.cases) lines.push(`After those: ${f.after.map(countsLine).join("; ")}.`);
    if (f.vix && f.cases) lines.push(`Of those, with the fear gauge ${f.vix.side === "above" ? `at ${VIX_SPLIT} or more` : `under ${VIX_SPLIT}`} that day, as it is now: ${f.vix.cases}${f.vix.unknown ? ` (${f.vix.unknown} more had no gauge close on record)` : ""}${f.vix.cases ? `. ${f.vix.after.map(countsLine).join("; ")}` : ""}.`);
  }
  lines.push(`For comparison, any day in the same history (every day counted, so these overlap): ${baseline.map((a) => `${horizonWords(a.horizon)} higher in ${a.higher} of ${a.n}`).join("; ")}.`);
  lines.push(`Counts of what happened, not a forecast: cases bunch together in the same weeks (ones under ${CASE_GAP} sessions apart count once), and the next case need not go the way the past ones did.`);
  return { ...base, state: "ok", reason: null, movePct, underHighPct, found, baseline, lines };
}
