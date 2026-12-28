// client/src/components/models/WeekBoardCards.tsx
//
// The Models tab's week board (owner, Sunday, December 13, 2026; shared/weekBoard.ts): the cards beside and under the
// model on the Week view, each a registered card (client/src/workspace/registry.tsx) so it can be moved, collapsed,
// hidden and put on a Workspace board:
//   models-week-vix        the VIX's last 30 daily closes, under the model
//   models-week-trend      week, day, 60 and 15 minutes: where the price sits against each one's line
//   models-week-levels     the week's levels with the option-priced chance of the close beyond each
//   models-week-range      where 50%, 75% and 90% of closes are priced
//   models-week-expiries   call wall, put wall, max pain and dealer gamma for each expiry of the week
//   models-week-dayodds    which weekday held past weeks' low and high, with n
//   models-week-days       one card per weekday
// Every word comes from shared/weekBoard.ts (weekFaces, weekDetails, weekAi), the same faces the share image draws
// (client/src/lib/shareCardImage.ts). On the Models tab the cards draw on the Week view of SPX only, so the Today view
// is as it was; a hidden or collapsed card is not mounted and reads nothing. One read for all of them (weekBoardData.ts).
import LevelSetChip from "@/components/levels/LevelSetChip";
import LevelSetChips from "@/components/levels/LevelSetChips";
import { useContext, useMemo, type ReactNode } from "react";
import CardDetails from "@/components/CardDetails";
import ErrorBoundary from "@/components/ErrorBoundary";
import { Card, CardContent } from "@/components/ui/card";
import { readAtText } from "@shared/signalsCompact";
import { weekAi, weekDetails, weekFaces, type Cell, type Face, type Tone, type WeekBoard, type WeekCard, type WeekFaces } from "@shared/weekBoard";
import type { PanelProps } from "@/workspace/registry";
import { ModelsCardShell, failedText, useModels } from "./modelsData";
import { PageStateSaid } from "./pageStateSaid";
import { useWeekBoard } from "./weekBoardData";

type CardProps = Partial<PanelProps>;

const CHIP = "inline-flex min-h-[22px] items-center rounded border border-border/50 px-1.5 py-0.5 text-[11px] leading-tight text-muted-foreground";
const TONE: Record<Tone, string> = {
  call: "text-[rgb(var(--bc-call))]", put: "text-[rgb(var(--bc-put))]", up: "text-emerald-300", down: "text-rose-300", warn: "text-amber-300", muted: "text-muted-foreground",
};

/** The grid a face's rows sit in: two columns read as name and figure; more read as a table. */
function colsOf(n: number): string {
  if (n <= 1) return "minmax(0,1fr)";
  if (n === 2) return "minmax(0,1fr) auto";
  if (n === 3) return "minmax(0,1fr) auto auto";
  // A table: the first column as wide as its longest name ("Mon Dec 14" on one line), the figures sharing the rest.
  // A column is never narrower than its heading's longest word ("Calming" beside "Expiry" overlapped by a pixel).
  return `max-content repeat(${n - 1}, minmax(min-content,1fr))`;
}

/** "sample data" on a card of period cards, unless the page has said it. */
export function SampleChip() {
  return useContext(PageStateSaid).includes("sample data") ? null : <span className={CHIP}>sample data</span>;
}

/** One face as the tab draws it. The share image draws the same strings. */
export function FaceBody({ face, small = false }: { face: Face; small?: boolean }) {
  const n = Math.max(1, face.head?.length ?? 0, ...face.rows.map((r) => r.length));
  // On a phone the Models bar says the board's state once; a day's own card (`small`) keeps its own word.
  const said = useContext(PageStateSaid);
  const chips = small ? face.chips : face.chips.filter((c) => !said.includes(c));
  const cell = (c: Cell, i: number, len: number, key: string) => (
    <span
      key={key}
      data-odds={c.odds ? "1" : undefined}
      style={len < n && i === len - 1 ? { gridColumn: `span ${n - i} / span ${n - i}` } : undefined}
      className={`min-w-0 ${n > 3 && i === 0 ? "whitespace-nowrap" : "break-words"} ${len === 1 ? "text-foreground/90" : i === 0 ? "text-muted-foreground" : `text-right font-mono tabular-nums ${c.tone ? "" : "text-foreground"}`} ${c.tone ? TONE[c.tone] : ""}`}
    >{c.t}</span>
  );
  return (
    <>
      <div className="space-y-1">
        <h3 className={`bc-poster leading-tight text-foreground ${small ? "text-[14px]" : "text-[16px]"}`} data-testid="week-face-title">{face.title}</h3>
        {(face.sub || chips.length > 0 || face.set || !!face.sets?.length) && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {face.sub && <span className="text-[12px] tabular-nums text-muted-foreground" data-testid="week-face-sub">{face.sub}</span>}
            {chips.map((c) => <span key={c} className={CHIP} data-testid="week-face-chip">{c}</span>)}
            {!!face.sets?.length && <LevelSetChips groups={face.sets} nameOnly testId="week-face-set-chip" />}
            {face.set && <LevelSetChip set={face.set.set} takenAtMs={face.set.takenAtMs} nameOnly testId="week-face-set-chip" />}
          </div>
        )}
      </div>
      {face.notRead && <p className="text-[13px] text-amber-300" data-testid="week-face-not-read">{face.notRead}</p>}
      {face.spark && face.spark.length > 1 && <Spark values={face.spark} />}
      {(face.rows.length > 0 || face.head) && (
        <div className={`grid items-baseline ${n > 3 ? "gap-x-1" : "gap-x-2"} gap-y-1 ${small || n > 3 ? "text-[12px]" : "text-[13px]"} leading-snug`} style={{ gridTemplateColumns: colsOf(n) }} data-testid="week-face-rows">
          {face.head?.map((h, i) => <span key={`h${i}`} className={`min-w-0 text-[11px] ${n > 3 ? "" : "uppercase tracking-wide"} text-muted-foreground ${i === 0 ? "" : "text-right"}`}>{h}</span>)}
          {face.rows.map((r, ri) => r.map((c, ci) => cell(c, ci, r.length, `${ri}:${ci}`)))}
        </div>
      )}
      {face.notes.map((t) => <p key={t} className="text-[12px] leading-snug text-muted-foreground" data-testid="week-face-note">{t}</p>)}
    </>
  );
}

/** The VIX closes as one line (decorative: the figures are in the rows beside it). */
function Spark({ values }: { values: number[] }) {
  const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 300).toFixed(1)},${(44 - ((v - lo) / span) * 40).toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 300 48" preserveAspectRatio="none" className="h-12 w-full" aria-hidden="true" data-testid="week-vix-spark">
      <polyline points={pts} fill="none" stroke="rgb(var(--bc-put))" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const oddsAttrs = (f: Face) => (f.odds ? { "data-odds-basis": f.odds.basis, "data-odds-n": f.odds.basis === "counted" ? String(f.odds.n) : undefined } : {});

interface Got { board: WeekBoard; faces: WeekFaces; details: Record<WeekCard, string[]>; ai: ReturnType<typeof weekAi> }

/** The frame every week card shares: when it draws, its loading and failed lines, and the one read behind them. */
function WeekBody({ card, title, render }: { card: WeekCard; title: string; render: (g: Got) => ReactNode }) {
  const { onTab, horizon, symbol, years } = useModels();
  // On the Models tab the board belongs to the Week view of SPX; on another tab's stack or a board it is the card's own.
  const shown = !onTab || (horizon === "weekly" && symbol === "^GSPC" && !years);
  const q = useWeekBoard(shown);
  const got = useMemo<Got | null>(() => (q.data ? { board: q.data, faces: weekFaces(q.data), details: weekDetails(q.data), ai: weekAi(q.data) } : null), [q.data]);
  if (!shown) return null;
  if (!got) {
    const failed = failedText(q);
    return (
      <Card data-card={card} data-testid={card} data-week-card="" data-state={failed ? "unavailable" : "loading"}>
        <CardContent className="p-3 text-[12px] text-muted-foreground sm:p-4">
          <span className="font-semibold text-foreground">{title}</span>{" "}
          {failed ? `not read: ${failed}` : "reading the week…"}
        </CardContent>
      </Card>
    );
  }
  return <ErrorBoundary compact label={title}>{render(got)}</ErrorBoundary>;
}

function FaceCard({ card, face, g }: { card: WeekCard; face: Face; g: Got }) {
  const ai = g.ai[card];
  return (
    <Card data-card={card} data-testid={card} data-week-card="" data-state={face.notRead ? "not_read" : g.board.state}>
      <CardContent className="space-y-2 p-3 sm:p-4">
        <div className="space-y-2" data-word-budget="face" data-week-face={face.id} {...oddsAttrs(face)}>
          <FaceBody face={face} />
        </div>
        <CardDetails id={card} lines={g.details[card]} ai={{ ...ai, readAt: readAtText(g.board.readAtMs, g.board.nowMs) }} className="[&>button]:min-h-[44px] lg:[&>button]:min-h-[24px]" />
      </CardContent>
    </Card>
  );
}

const one = (card: WeekCard, title: string, pick: (f: WeekFaces) => Face) => function WeekOne({ size = null }: CardProps) {
  return (
    <ModelsCardShell card={card} onBoard={size != null} scope="week">
      <WeekBody card={card} title={title} render={(g) => <FaceCard card={card} face={pick(g.faces)} g={g} />} />
    </ModelsCardShell>
  );
};

/** The VIX's last 30 daily closes (Schwab), under the model. */
export const WeekVixCard = one("models-week-vix", "VIX", (f) => f.vix);
/** Week, day, 60 and 15 minutes: where the price sits against each one's line. */
export const WeekTrendCard = one("models-week-trend", "Trend by timeframe", (f) => f.trend);
/** The week's levels with the option-priced chance of the close beyond each. */
export const WeekLevelsCard = one("models-week-levels", "Week levels and odds", (f) => f.levels);
/** Where 50%, 75% and 90% of closes are priced. */
export const WeekRangeCard = one("models-week-range", "Week range", (f) => f.range);
/** Call wall, put wall, max pain and dealer gamma for each expiry of the week. */
export const WeekExpiriesCard = one("models-week-expiries", "This week's expiries", (f) => f.expiries);
/** Which weekday held past weeks' low and high, with n. */
export const WeekDayOddsCard = one("models-week-dayodds", "Week low and high day odds", (f) => f.dayodds);

/** One card per weekday: the day's events, its priced range, its expiry's walls and max pain, and the weekday's share of past weeks' lows and highs. */
export function WeekDaysCard({ size = null }: CardProps) {
  const card = "models-week-days" as const;
  return (
    <ModelsCardShell card={card} onBoard={size != null} scope="week">
      <WeekBody card={card} title="Day by day" render={(g) => (
        <Card data-card={card} data-testid={card} data-week-card="" data-state={g.board.state}>
          <CardContent className="space-y-2 p-3 sm:p-4">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1" data-word-budget="face" data-week-face="models-week-days">
              <h3 className="bc-poster text-[16px] leading-tight text-foreground">{g.faces.days.title}</h3>
              <span className="text-[12px] tabular-nums text-muted-foreground">{g.faces.days.sub}</span>
              {g.board.sample && <SampleChip />}
            </div>
            {g.faces.days.cards.length === 0
              ? <p className="text-[13px] text-amber-300" data-testid="week-face-not-read">{g.faces.trend.notRead ?? "Not read"}</p>
              : (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5" data-testid="week-day-cards">
                  {g.faces.days.cards.map((f) => (
                    <div key={f.id} className="min-w-0 space-y-1.5 rounded-lg border border-border/50 px-2.5 py-2" data-word-budget="face" data-week-face={f.id} data-testid="week-day-card" {...oddsAttrs(f)}>
                      <FaceBody face={f} small />
                    </div>
                  ))}
                </div>
              )}
            <CardDetails id={card} lines={g.details[card]} ai={{ ...g.ai[card], readAt: readAtText(g.board.readAtMs, g.board.nowMs) }} className="[&>button]:min-h-[44px] lg:[&>button]:min-h-[24px]" />
          </CardContent>
        </Card>
      )} />
    </ModelsCardShell>
  );
}
