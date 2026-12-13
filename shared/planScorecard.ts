// shared/planScorecard.ts
//
// The "Plans vs outcome" card (owner, Sunday, December 13, 2026): the latest graded window side by side, ours
// against each pasted plan, every criterion marked yes or no by the same rules (shared/planGrading.ts), the running
// totals with their n, and every past window in the Details. Pure: the server passes the stored rows in.

import { fullDate } from "./fullDate";
import { etTimeLabel } from "./etTime";
import { etDate } from "./exchangeCalendar";
import { GAME_PLAN_RULES, GAME_PLAN_RULES_VERSION, GRADE_CRITERIA, PLAN_VIEW_NAME, PLAN_WINDOW_WORD, type GradeCriterionId, type PlanView } from "./gamePlanRules";
import { markWord, OUR_NAME, totalsOf, totalWords, type CriterionGrade, type PlanGrade, type PlanSpec, type PlanTotals, type WindowOutcome } from "./planGrading";
import { parsedLines, type OutsidePlanParsed } from "./planParser";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const md = (iso: string) => `${MON[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`;
const px = (x: number) => Math.round(x).toLocaleString("en-US");

/** A window named after the fact: "session of Dec 11, 2026", "week of Dec 7–11, 2026", "month to Dec 18, 2026". */
export function pastWindowLabel(view: PlanView, startIso: string, endIso: string): string {
  if (view === "daily") return `session of ${fullDate(endIso)}`;
  if (view === "weekly") {
    const same = startIso.slice(0, 7) === endIso.slice(0, 7);
    return `week of ${md(startIso)}–${same ? +endIso.slice(8, 10) : md(endIso)}, ${endIso.slice(0, 4)}`;
  }
  return view === "monthly" ? `month to ${fullDate(endIso)}` : `3 months to ${fullDate(endIso)}`;
}

export interface ScorePlanIn {
  who: "ours" | "outside";
  name: string;
  kind: "saved" | "rebuilt" | "pasted";
  id: number | null;
  savedAtMs: number;
  spec: PlanSpec;
  grade: PlanGrade | null;
  outcome: WindowOutcome | null;
  gradedAtMs: number | null;
  note: string | null;
  parsed?: OutsidePlanParsed | null;
}
export interface ScoreWindowIn { key: string; startIso: string; endIso: string; plans: ScorePlanIn[] }

export interface ScorecardView {
  view: PlanView;
  nowMs: number;
  keptIn: "database" | "memory" | "sample";
  rulesVersion: string;
  /** Newest first. */
  windows: Array<ScoreWindowIn & { label: string; outcome: WindowOutcome | null; gradedAtMs: number | null }>;
  /** Names in column order: ours first, then each pasted source by its latest window. */
  names: string[];
  totals: Array<{ name: string; windows: number; totals: PlanTotals }>;
  pasted: Array<{ id: number; source: string; label: string; savedAtMs: number; lines: string[] }>;
  rebuildNote: string;
  fixture?: string | null;
}

/** The card's view from the stored windows (newest first by end date). */
export function buildScorecard(view: PlanView, windowsIn: readonly ScoreWindowIn[], nowMs: number, keptIn: ScorecardView["keptIn"], rebuildNote: string): ScorecardView {
  const windows = windowsIn.slice().sort((a, b) => (a.endIso < b.endIso ? 1 : a.endIso > b.endIso ? -1 : 0)).map((w) => {
    const graded = w.plans.find((p) => p.outcome);
    return { ...w, label: pastWindowLabel(view, w.startIso, w.endIso), outcome: graded?.outcome ?? null, gradedAtMs: graded?.gradedAtMs ?? null };
  });
  const names: string[] = [OUR_NAME];
  for (const w of windows) for (const p of w.plans) if (p.who === "outside" && !names.includes(p.name)) names.push(p.name);
  const totals = names.map((name) => {
    const grades = windows.flatMap((w) => w.plans.filter((p) => p.name === name && p.grade).map((p) => p.grade as PlanGrade));
    return { name, windows: grades.length, totals: totalsOf(grades) };
  });
  const pasted = windows.flatMap((w) => w.plans.filter((p) => p.who === "outside" && p.id != null).map((p) => ({
    id: p.id as number, source: p.name, label: pastWindowLabel(view, w.startIso, w.endIso), savedAtMs: p.savedAtMs, lines: p.parsed ? parsedLines(p.parsed) : [],
  })));
  return { view, nowMs, keptIn, rulesVersion: GAME_PLAN_RULES_VERSION, windows, names, totals, pasted, rebuildNote };
}

/** The face's rows: the criteria shown with Details closed (the rest are in the Details). */
export const FACE_ROWS: ReadonlyArray<{ id: GradeCriterionId; label: string }> = [
  { id: "hold", label: "Hold held" },
  { id: "close_inner", label: "Close in inner range" },
  { id: "high_err", label: "High vs stated" },
  { id: "low_err", label: "Low vs stated" },
  { id: "breakout", label: "Breakout reached" },
  { id: "ladder", label: "Ladder reached" },
];

/** One cell on the face: a mark (drawn as an icon, said as yes or no), a signed number, a count, or a dash. */
export type FaceCell = { kind: "mark"; yes: boolean } | { kind: "num"; text: string } | { kind: "none"; why: string };
export function faceCell(c: CriterionGrade | undefined): FaceCell {
  if (!c || !c.stated) return { kind: "none", why: "not stated" };
  if (c.id === "ladder") return c.of ? { kind: "num", text: `${c.hits} of ${c.of}` } : { kind: "none", why: "not graded" };
  if (c.pts != null) return { kind: "num", text: `${c.pts >= 0 ? "+" : "−"}${px(Math.abs(c.pts))}` };
  if (c.mark == null) return { kind: "none", why: c.why ?? "not graded" };
  return { kind: "mark", yes: c.mark };
}

export interface ScorecardFace {
  title: string;
  outcome: string | null;
  names: string[];
  rows: Array<{ id: GradeCriterionId; label: string; cells: FaceCell[] }>;
  total: string | null;
  empty: string | null;
  pending: string | null;
}

const latestGraded = (s: ScorecardView) => s.windows.find((w) => w.outcome && w.plans.some((p) => p.grade));
const pendingOf = (s: ScorecardView) => s.windows.find((w) => !w.outcome && w.plans.length > 0);

/** The face with Details closed (budgeted by the phone scan with the paste box closed). */
export function scorecardFace(s: ScorecardView): ScorecardFace {
  const w = latestGraded(s);
  const p = pendingOf(s);
  const pendingWords = p ? `Saved for ${p.endIso === p.startIso ? fullDate(p.endIso) : `the ${PLAN_WINDOW_WORD[s.view]} to ${fullDate(p.endIso)}`}: ${p.plans.map((x) => x.name).join(", ")}` : null;
  if (!w) {
    return { title: "Plans vs outcome", outcome: null, names: [], rows: [], total: null, empty: `No ${PLAN_WINDOW_WORD[s.view]} graded yet`, pending: pendingWords };
  }
  const names = s.names.filter((n) => w.plans.some((x) => x.name === n));
  const rows = FACE_ROWS.map((r) => ({ id: r.id, label: r.label, cells: names.map((n) => faceCell(w.plans.find((x) => x.name === n)?.grade?.[r.id])) }));
  const t = s.totals.filter((x) => names.includes(x.name) && x.totals.hold.graded > 0);
  const total = t.length ? `Hold held: ${t.map((x) => `${x.name} ${x.totals.hold.yes} of ${x.totals.hold.graded}`).join(" · ")}` : null;
  const o = w.outcome!;
  return { title: `Plans vs outcome · ${w.label}`, outcome: `High ${px(o.high)} · low ${px(o.low)} · close ${px(o.close)}`, names, rows, total, empty: null, pending: null };
}

/** Every face string, in reading order (marks are icons and are not words; they read "yes"/"no" for a screen reader). */
export function scorecardFaceText(f: ScorecardFace): string {
  const cell = (c: FaceCell) => (c.kind === "num" ? c.text : c.kind === "mark" ? "" : "–");
  return [f.title, f.outcome ?? "", f.empty ?? "", f.pending ?? "", ...f.names, ...f.rows.flatMap((r) => [r.label, ...r.cells.map(cell)]), f.total ?? ""].filter(Boolean).join(" ");
}

const when = (ms: number | null, nowMs: number) => (ms == null ? "time not stated" : `${etTimeLabel(ms)}${etDate(ms) !== etDate(nowMs) ? ` on ${fullDate(etDate(ms))}` : ""}`);

/** The card's Details: the running totals for every criterion, every past window, the pasted plans, the rules. */
export function scorecardDetails(s: ScorecardView): string[] {
  const out: string[] = [];
  out.push(`Every ${PLAN_WINDOW_WORD[s.view]} of the ${PLAN_VIEW_NAME[s.view]} view, ours (the Game plan saved at the start of the window) beside each pasted plan, graded by the same rules on the same bars. Kept in ${s.keptIn === "database" ? "the app's database" : s.keptIn === "memory" ? "memory only (sample edition)" : "a fixed sample (demo)"}.`);
  for (const t of s.totals) {
    out.push(`${t.name}, ${t.windows} ${PLAN_WINDOW_WORD[s.view]}${t.windows === 1 ? "" : "s"} graded: ${GRADE_CRITERIA.map((c) => `${c.name.toLowerCase()} ${totalWords(t.totals[c.id])}`).join("; ")}.`);
  }
  out.push(s.rebuildNote);
  for (const w of s.windows) {
    const o = w.outcome;
    const head = `${w.label[0].toUpperCase()}${w.label.slice(1)}: ${o ? `high ${px(o.high)}, low ${px(o.low)}, close ${px(o.close)} (${o.from === "minute" ? "1-minute bars from the minute after the save" : "daily bars"}${o.note ? `; ${o.note}` : ""}), graded ${when(w.gradedAtMs, s.nowMs)}` : `not graded yet (after the ${fullDate(w.endIso)} close)`}.`;
    const plans = w.plans.map((p) => `${p.name} (${p.kind === "rebuilt" ? "rebuilt from rows stored that morning" : p.kind === "pasted" ? "pasted" : "saved"} ${when(p.savedAtMs, s.nowMs)}${p.note ? `; ${p.note}` : ""}): ${p.grade ? GRADE_CRITERIA.map((c) => `${c.name.toLowerCase()} ${markWord(p.grade![c.id])}`).join("; ") : specWords(p.spec)}`);
    out.push(`${head} ${plans.join(". ")}.`);
  }
  if (!s.windows.length) out.push("No plan saved for this view yet.");
  return out;
}

/** A plan not graded yet, in words. */
export function specWords(sp: PlanSpec): string {
  const parts = [
    sp.hold != null ? `hold line ${px(sp.hold)}` : null,
    sp.statedHigh != null ? `stated high ${px(sp.statedHigh)}` : null,
    sp.statedLow != null ? `stated low ${px(sp.statedLow)}` : null,
    sp.inner ? `inner range ${px(sp.inner.lo)} to ${px(sp.inner.hi)}${sp.inner.odds != null ? ` (${Math.round(sp.inner.odds * 100)}%)` : ""}` : null,
    sp.outer ? `outer range ${px(sp.outer.lo)} to ${px(sp.outer.hi)}${sp.outer.odds != null ? ` (${Math.round(sp.outer.odds * 100)}%)` : ""}` : null,
    sp.breakout ? `breakout ${px(sp.breakout.level)}${sp.breakout.next != null ? ` then ${px(sp.breakout.next)}` : ""}` : null,
    sp.breakdown ? `breakdown ${px(sp.breakdown.level)}${sp.breakdown.next != null ? ` then ${px(sp.breakdown.next)}` : ""}` : null,
    sp.ladder.length ? `${sp.ladder.length} ladder levels` : null,
  ].filter(Boolean);
  return parts.length ? `not graded yet; ${parts.join(", ")}` : "not graded yet; nothing gradable stated";
}

/** The card's Copy for AI block (never the pasted raw text). */
export function scorecardAi(s: ScorecardView) {
  const f = scorecardFace(s);
  return {
    title: `Plans vs outcome (${PLAN_VIEW_NAME[s.view]})`,
    order: 3,
    read: f.empty ? `${f.empty}${f.pending ? `. ${f.pending}` : ""}` : `${f.title}. ${f.outcome}. ${f.rows.map((r) => `${r.label}: ${r.cells.map((c, i) => `${f.names[i]} ${c.kind === "mark" ? (c.yes ? "yes" : "no") : c.kind === "num" ? c.text : "not stated"}`).join(", ")}`).join("; ")}.${f.total ? ` ${f.total}.` : ""}`,
    states: [s.keptIn === "sample" ? "sample" : `kept in ${s.keptIn}`],
    figures: s.totals.map((t) => ({ label: `${t.name}: hold line held`, value: `${t.totals.hold.yes} of ${t.totals.hold.graded}`, n: t.totals.hold.graded })),
    rules: GAME_PLAN_RULES.filter((r) => r.id.startsWith("grade") || r.id === "rebuild" || r.id === "save").map((r) => r.text),
  };
}

/** Every string the card can show or copy (for the banned-word check). Pasted raw text is never among them. */
export function scorecardStrings(s: ScorecardView): string[] {
  const ai = scorecardAi(s);
  return [scorecardFaceText(scorecardFace(s)), ...scorecardDetails(s), ai.title, ai.read, ...ai.states, ...ai.figures.map((x) => `${x.label} ${x.value}`), ...ai.rules, ...s.pasted.flatMap((p) => p.lines)];
}
