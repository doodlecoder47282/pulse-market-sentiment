// shared/stretch.ts
//
// The stretch read on Outlook (O4): three factors, each with where it stands now and what SPY did after similar past
// cases, with n and the dates, or "not enough cases".
//   - Washout: sector RSI and SPY against its 50-day average, the Regime tab's own read (shared/washout.ts), unchanged.
//   - VIX curve: the VIX against the three-month VIX at the last settled close. Similar cases: sessions in the same band.
//   - What expires this week, from the calendar. Similar cases: weeks with the same kind of expiry, counted from the last
//     close before the week.
// The factors are a default until the owner names his (docs/MASTER_FIX_LIST.md D4). The counting is the past-moves
// study's (shared/dipStudy.ts spaced, afterOf): a case starts only when the last one's 20 sessions are over, a case whose
// sessions are not over is in no count, and the days being read are never their own case. Pure: no clock, no fetch.
import { addDays, dayOfWeek, etDate, isTradingDay, nextTradingDay, sessionCloseMs } from "./exchangeCalendar";
import { DIP_MIN_CASES, afterOf, countsLine, spaced, type AfterCount, type DayClose } from "./dipStudy";
import { fullDate } from "./fullDate";
import { monthlyExpirationDay, vixExpirationDay } from "./opexDay";
import { VOL_CURVE_NEUTRAL } from "./tickerLean";
import { SECTOR_FUNDS, WASHOUT, WASHOUT_WORDS, type WashoutRead } from "./washout";

/** Sessions looked ahead for the face's count, and the least cases before it is given: the past-moves study's minimum. */
export const STRETCH_AFTER = 20;
export const STRETCH_MIN_CASES = DIP_MIN_CASES;

export type CurveBand = "normal" | "flat" | "inverted";
export const CURVE_WORDS: Record<CurveBand, string> = { normal: "Usual slope", flat: "Nearly flat", inverted: "Upside down" };
/** The ticker read's own lines: at 1 or more the near VIX is the higher one; from 0.92 the two are close. */
export const curveBand = (vix: number, vix3m: number): CurveBand => (vix / vix3m >= 1 ? "inverted" : vix / vix3m >= VOL_CURVE_NEUTRAL ? "flat" : "normal");

export type ExpiryKind = "quarterly" | "monthly" | "quarter_end" | "vix" | "weekly";
export const EXPIRY_WORDS: Record<ExpiryKind, string> = { quarterly: "Quarterly options", monthly: "Monthly options", quarter_end: "Quarter-end options", vix: "VIX options", weekly: "Weekly options only" };
const mondayOf = (d: string) => addDays(d, -((dayOfWeek(d) + 6) % 7));
/** What expires in the week of `monday`, and on which date; the first that fits, largest first. `open` says which days the exchange traded. */
export function weekExpiry(monday: string, open: (d: string) => boolean = isTradingDay): { kind: ExpiryKind; date: string } | null {
  const days = [0, 1, 2, 3, 4].map((n) => addDays(monday, n)).filter(open);
  if (!days.length) return null;
  const inWeek = (f: (iso: string) => string) => [monday, addDays(monday, 4)].map(f).find((d) => days.includes(d)) ?? null;
  const quarterMonth = (d: string) => Number(d.slice(5, 7)) % 3 === 0;
  const m = inWeek((d) => monthlyExpirationDay(d, open));
  if (m) return { kind: quarterMonth(m) ? "quarterly" : "monthly", date: m };
  const lastOfMonth = (d: string) => { let x = addDays(`${addDays(`${d.slice(0, 8)}01`, 32).slice(0, 8)}01`, -1); for (let i = 0; i < 6 && !open(x); i++) x = addDays(x, -1); return x; };
  const q = inWeek(lastOfMonth);
  if (q && quarterMonth(q)) return { kind: "quarter_end", date: q };
  const v = inWeek((d) => vixExpirationDay(d, open));
  if (v) return { kind: "vix", date: v };
  return { kind: "weekly", date: days[days.length - 1] };
}
/** The Monday of the week the read is about: this one until its last session has closed, then the next. */
export function stretchWeek(nowMs: number): string {
  const today = etDate(nowMs), close = isTradingDay(today) ? sessionCloseMs(today) : null;
  return mondayOf(close != null && nowMs < close ? today : nextTradingDay(today));
}

export interface CaseRecord { cases: Array<{ day: string; after5: number | null; after20: number | null }>; after: AfterCount[]; every: AfterCount[]; from: string; to: string }
/** What SPY did after the sessions in `raw` (indexes into `spy`), non-overlapping. */
export function caseRecord(spy: readonly DayClose[], raw: readonly number[]): CaseRecord {
  const c = spy.map((d) => d.close), last = c.length - 1, idx = spaced(raw.filter((i) => i < last), STRETCH_AFTER);
  const ret = (i: number, h: number) => (i + h <= last ? (c[i + h] / c[i] - 1) * 100 : null);
  return { cases: idx.map((i) => ({ day: spy[i].day, after5: ret(i, 5), after20: ret(i, 20) })), after: afterOf(c, idx, last), every: afterOf(c, c.map((_, i) => i), last), from: spy[0].day, to: spy[last].day };
}

export interface StretchPart { state: "ok" | "not_read"; reason: string | null; word: string; measured: string; record: CaseRecord | null; /** Why there is no record though the state was read. */ recordWhy: string | null }
export interface StretchRead { asOfMs: number; washout: WashoutRead | null; washoutWhy: string | null; curve: StretchPart; expiry: StretchPart }
export interface StretchInput {
  nowMs: number;
  /** Settled daily closes, oldest first, today's running price left out. */
  spy: readonly DayClose[]; vix: readonly DayClose[]; vix3m: readonly DayClose[];
  /** The last two finished sessions, as the closes should reach. */
  expected: string; previous: string;
  washout: WashoutRead | null; washoutWhy?: string | null;
  /** Why a history that could not be read is missing. */
  why?: { spy?: string | null; vix?: string | null; vix3m?: string | null };
  /** Set where no history is counted at all (the sample edition). */
  noHistory?: string | null;
}
const clean = (xs: readonly DayClose[], through: string) => xs.filter((d) => Number.isFinite(d.close) && d.close > 0 && d.day <= through);
const part = (x: Partial<StretchPart>): StretchPart => ({ state: "ok", reason: null, word: "Not read", measured: "", record: null, recordWhy: null, ...x });

export function readStretch(i: StretchInput): StretchRead {
  const spy = clean(i.spy, i.expected), vix = clean(i.vix, i.expected), v3 = new Map(clean(i.vix3m, i.expected).map((d) => [d.day, d.close]));
  const spyWhy = i.noHistory ?? (spy.length < 260 ? i.why?.spy ?? `only ${spy.length} daily closes of SPY were read, and a year is needed` : spy[spy.length - 1].day < i.previous ? `SPY's daily closes stop at ${fullDate(spy[spy.length - 1].day)}` : null);

  const curve = ((): StretchPart => {
    const no = (reason: string) => part({ state: "not_read", reason });
    if (i.noHistory) return no(i.noHistory);
    if (!vix.length) return no(i.why?.vix ?? "the VIX's daily closes were not read");
    if (!v3.size) return no(i.why?.vix3m ?? "the three-month VIX's daily closes were not read");
    const both = vix.filter((d) => v3.has(d.day)), last = both[both.length - 1];
    if (!last || last.day < i.previous) return no(last ? `the two closes stop at ${fullDate(last.day)}` : "the two histories share no day");
    const band = curveBand(last.close, v3.get(last.day)!);
    const bandOn = new Map(both.map((d) => [d.day, curveBand(d.close, v3.get(d.day)!)]));
    const raw = spy.flatMap((d, k) => (bandOn.get(d.day) === band ? [k] : []));
    return part({ word: CURVE_WORDS[band], measured: `VIX ${last.close.toFixed(1)} against ${v3.get(last.day)!.toFixed(1)} for three months at the close of ${fullDate(last.day)}.`, record: spyWhy ? null : caseRecord(spy, raw), recordWhy: spyWhy });
  })();

  const monday = stretchWeek(i.nowMs), now = weekExpiry(monday);
  const expiry = !now ? part({ state: "not_read", reason: "the exchange calendar does not reach this week" }) : ((): StretchPart => {
    const measured = `${EXPIRY_WORDS[now.kind]}, last on ${fullDate(now.date)}, in the week of ${fullDate(monday)}.`;
    if (spyWhy) return part({ word: EXPIRY_WORDS[now.kind], measured, recordWhy: spyWhy });
    const had = new Set(spy.map((d) => d.day)), lastDay = spy[spy.length - 1].day, first = spy[0].day;
    // Past days by the closes themselves (the calendar starts in 2026); days not reached yet, by the calendar.
    const open = (d: string) => (d <= lastDay && d >= first ? had.has(d) : isTradingDay(d));
    const raw: number[] = [];
    for (let k = 1; k < spy.length; k++) {
      const mon = mondayOf(spy[k].day);
      if (mon === mondayOf(spy[k - 1].day) || mon >= monday) continue;
      if (weekExpiry(mon, open)?.kind === now.kind) raw.push(k - 1);
    }
    return part({ word: EXPIRY_WORDS[now.kind], measured, record: caseRecord(spy, raw) });
  })();
  return { asOfMs: i.nowMs, washout: i.washout, washoutWhy: i.washout ? null : i.washoutWhy ?? "the sector closes were not read", curve, expiry };
}

// ── Words ───────────────────────────────────────────────────────────────────────────────────────────────────────────
export const STRETCH_TITLE = "Stretch check";
export const STRETCH_NOTE = `What SPY did ${STRETCH_AFTER} sessions after similar past cases.`;
/** The count, only with enough cases; under the minimum it says so, with n. */
export const followedText = (higher: number, n: number): string => (n >= STRETCH_MIN_CASES ? `higher in ${higher} of ${n}` : `not enough cases (n=${n})`);
export interface StretchTile { id: "washout" | "curve" | "expiry"; label: string; word: string; followed: string; hot: boolean; read: boolean }
const at20 = (r: CaseRecord) => r.after.find((a) => a.horizon === STRETCH_AFTER)!;
const tileOf = (id: "curve" | "expiry", label: string, p: StretchPart, hot: boolean): StretchTile =>
  ({ id, label, word: p.word, followed: p.record ? followedText(at20(p.record).higher, at20(p.record).n) : p.state === "ok" ? "past cases not read" : "reason in Details", hot, read: p.state === "ok" });

export function stretchFace(r: StretchRead): StretchTile[] {
  const w = r.washout, wr = w?.record;
  return [
    { id: "washout", label: "Washout", word: w ? WASHOUT_WORDS[w.state] : "Not read", followed: wr ? `after washouts: ${followedText(wr.up20, wr.n)}` : "reason in Details", hot: w?.state === "washed_out" || w?.state === "partly", read: !!w && w.state !== "not_read" },
    tileOf("curve", "VIX curve", r.curve, r.curve.word === CURVE_WORDS.inverted),
    tileOf("expiry", "Expiry week", r.expiry, false),
  ];
}
/** Every word of the face, for the word budget and Copy for AI. */
export const stretchFaceText = (tiles: readonly StretchTile[]): string => [...tiles.map((t) => `${t.label}: ${t.word}, ${t.followed}`), STRETCH_NOTE].join(". ");

const pct = (x: number | null) => (x == null ? "not over yet" : `${x >= 0 ? "+" : ""}${x.toFixed(1)}%`);
/** Cases listed by date, newest first. */
export const CASES_LISTED = 24;
function recordLines(what: string, r: CaseRecord): string[] {
  const n = at20(r).n, shown = [...r.cases].reverse().slice(0, CASES_LISTED);
  return [
    `${what}, closes of ${fullDate(r.from)} to ${fullDate(r.to)}: ${r.cases.length} past ${r.cases.length === 1 ? "case" : "cases"}, each starting after the last one's ${STRETCH_AFTER} sessions. SPY ${r.after.map(countsLine).join("; ")}.${n < STRETCH_MIN_CASES ? ` Under ${STRETCH_MIN_CASES} finished cases is not enough to read.` : ""}`,
    r.cases.length ? `By date, SPY after 5 and ${STRETCH_AFTER} sessions: ${shown.map((c) => `${fullDate(c.day)} ${pct(c.after5)}, ${pct(c.after20)}`).join("; ")}${r.cases.length > shown.length ? `; and ${r.cases.length - shown.length} earlier` : ""}.` : "",
  ].filter(Boolean);
}
export function stretchDetails(r: StretchRead): string[] {
  const w = r.washout, wr = w?.record, any = r.curve.record ?? r.expiry.record, base = any?.every.find((a) => a.horizon === STRETCH_AFTER);
  const partLines = (label: string, p: StretchPart, what: string) => [
    p.state === "ok" ? `${label}: ${p.word}. ${p.measured}` : `${label}: not read, because ${p.reason}.`,
    ...(p.record ? recordLines(what, p.record) : p.state === "ok" ? [`${label}, past cases: not read, because ${p.recordWhy}.`] : []),
  ];
  return [
    w ? `Washout: ${WASHOUT_WORDS[w.state]}${w.state === "not_read" ? `, because ${w.reason}` : ""}. RSI ${WASHOUT.RSI_LOW} or lower in ${w.low.length} of ${SECTOR_FUNDS.length} sector funds${w.unread.length ? `, ${w.unread.length} not read` : ""}; SPY ${w.from50 == null ? "against its 50-day average not read" : `${Math.abs(w.from50).toFixed(1)}% ${w.from50 < 0 ? "under" : "over"} its 50-day average`}. The Regime tab's washout check has the rule.` : `Washout: not read, because ${r.washoutWhy}.`,
    ...(wr ? [`Earlier washouts: ${wr.n} finished ${wr.n === 1 ? "case" : "cases"}${wr.from && wr.to ? `, closes of ${fullDate(wr.from)} to ${fullDate(wr.to)}` : ""}. SPY 5 sessions later: higher in ${wr.up5} of ${wr.n}; ${STRETCH_AFTER} sessions later: higher in ${wr.up20} of ${wr.n}.${wr.n < STRETCH_MIN_CASES ? ` Under ${STRETCH_MIN_CASES} finished cases is not enough to read.` : ""} The count is of washouts, whatever the state is now.`,
      ...(wr.n ? [`By date, SPY after 5 and ${STRETCH_AFTER} sessions: ${[...wr.episodes].reverse().slice(0, CASES_LISTED).map((e) => `${fullDate(e.date)} ${pct(e.after5)}, ${pct(e.after20)}`).join("; ")}.`] : [])] : []),
    ...partLines("VIX curve", r.curve, "Sessions with the curve in the same band"),
    "The bands: upside down when the VIX is at or over the three-month VIX, nearly flat within 8% under it, the usual slope below that. Hand-set lines, the ticker read's own.",
    ...partLines("Expiry week", r.expiry, "Weeks with the same kind of expiry, from the last close before each"),
    "Order when more than one falls in a week: quarterly, monthly, quarter-end, VIX, weekly. Dates are from the exchange's rules, not from an option chain.",
    ...(base ? [`For scale: SPY was higher ${STRETCH_AFTER} sessions after ${base.higher} of all ${base.n} days in the same closes (these overlap).`] : []),
    "The three factors are a default until the owner names his. Closes only: today's price is not in them. A count of what happened, not odds of what comes next.",
  ];
}
