// client/src/components/models/HorizonBoardCards.tsx
//
// The Models tab's horizon boards for the 0DTE, Month and 3 Months views (owner, Sunday, December 13, 2026, 11:58 PM ET;
// shared/horizonBoard.ts): seven registered cards per view, as the Week view has its week board. Each card can be moved,
// collapsed, hidden and put on a Workspace board (client/src/workspace/registry.tsx):
//   models-<view>-trend     where the price sits against each timeframe's line
//   models-<view>-levels    the view's levels with the option-priced chance of its close beyond each
//   models-<view>-range     where 50%, 75% and 90% of the view's closes are priced (0DTE: today's own move too)
//   models-<view>-expiries  call wall, put wall, max pain and dealer gamma for the view's expiries
//   models-<view>-events    the window's scheduled events with Eastern times
//   models-<view>-strip     VIX and VIX1D (0DTE), VIX (Month), the years zoom's context (3 Months), under the chart
//   models-<view>-periods   the path to the close (0DTE), week by week (Month), month by month (3 Months), beneath
// <view> is today, month or quarter. Every word comes from shared/horizonBoard.ts (horizonFaces, horizonDetails,
// horizonAi), the same numbers the share image draws (client/src/lib/shareCardImage.ts). On the Models tab a card draws
// on its own view of SPX only, so the other views are as they were; a hidden or collapsed card is not mounted and reads
// nothing. One read per view for all of its cards (/api/models/horizon-board?view=...).
import { useEffect, useMemo, type ReactNode } from "react";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import CardDetails from "@/components/CardDetails";
import ErrorBoundary from "@/components/ErrorBoundary";
import { Card, CardContent } from "@/components/ui/card";
import { apiRequest } from "@/lib/queryClient";
import { livePoll } from "@/lib/pollInterval";
import { readAtText } from "@shared/signalsCompact";
import { CARD_TITLE, cardId, horizonAi, horizonDetails, horizonFaces, type BoardHorizon, type BoardKind, type HorizonBoard, type HorizonFaces } from "@shared/horizonBoard";
import { BOARD_ROOM_KEY, boardRoom, keepRoom, type RoomKind } from "@shared/boardRoom";
import type { Face } from "@shared/weekBoard";
import type { PanelProps } from "@/workspace/registry";
import { ModelsCardShell, failedText, useModels } from "./modelsData";
import { FaceBody } from "./WeekBoardCards";

type CardProps = Partial<PanelProps>;
const CHIP = "inline-flex min-h-[22px] items-center rounded border border-border/50 px-1.5 py-0.5 text-[11px] leading-tight text-muted-foreground";

export const horizonBoardKey = (h: BoardHorizon) => ["/api/models/horizon-board", h] as const;
const read = async (h: BoardHorizon): Promise<HorizonBoard> => (await apiRequest("GET", `/api/models/horizon-board?view=${h}`)).json();

/** One view's board: one query key per view, so its cards, a card on a Workspace board and Copy image share one request. */
export function useHorizonBoard(h: BoardHorizon, enabled = true) {
  return useQuery<HorizonBoard>({ queryKey: horizonBoardKey(h), queryFn: () => read(h), enabled, refetchInterval: livePoll(5 * 60_000), staleTime: 60_000, retry: false });
}
/** The board for the share image: the copy on the page when it is under five minutes old, else a fresh read. */
export function fetchHorizonBoard(qc: QueryClient, h: BoardHorizon): Promise<HorizonBoard> {
  return qc.fetchQuery({ queryKey: horizonBoardKey(h), queryFn: () => read(h), staleTime: 5 * 60_000 });
}

// The expiry an option-priced face reads (the scan checks the 0DTE face's is the session's own date).
const oddsAttrs = (f: Face) => (f.odds ? { "data-odds-basis": f.odds.basis, "data-odds-n": f.odds.basis === "counted" ? String(f.odds.n) : undefined, "data-odds-expiry": f.odds.basis === "option-priced" ? f.odds.expiry ?? undefined : undefined } : {});
const SCOPE: Record<BoardHorizon, "today" | "month" | "quarter"> = { daily: "today", monthly: "month", quarterly: "quarter" };

const storedRoom = (): string | null => { try { return window.localStorage.getItem(BOARD_ROOM_KEY); } catch { return null; } };

interface Got { board: HorizonBoard; faces: HorizonFaces; details: Record<string, string[]>; ai: ReturnType<typeof horizonAi> }

/** The frame every horizon card shares: when it draws, its loading and failed lines, and the one read behind them. */
function Body({ want, card, kind, title, render }: { want: BoardHorizon; card: string; kind: RoomKind; title: string; render: (g: Got) => ReactNode }) {
  const { onTab, horizon, symbol, years } = useModels();
  // On the Models tab the board belongs to its own view of SPX; on another tab's stack or a board it is the card's own.
  const shown = !onTab || (horizon === want && symbol === "^GSPC" && !years);
  const q = useHorizonBoard(want, shown);
  const got = useMemo<Got | null>(() => (q.data ? { board: q.data, faces: horizonFaces(q.data), details: horizonDetails(q.data), ai: horizonAi(q.data) } : null), [q.data]);
  // The room the card holds while it reads (shared/boardRoom.ts), so the page under it does not jump when the read lands. Kept
  // as first drawn, before anyone opens its Details; off the tab a board sizes its own panels.
  const drawn = shown && onTab && !!got;
  useEffect(() => {
    const h = drawn ? document.querySelector(`[data-card="${card}"]`)?.getBoundingClientRect().height ?? 0 : 0;
    if (h > 0) try { window.localStorage.setItem(BOARD_ROOM_KEY, keepRoom(storedRoom(), card, window.innerWidth, h)); } catch { /* a convenience only */ }
  }, [drawn, card]);
  const reading = shown && onTab && !got;
  const room = useMemo(() => (reading ? boardRoom(storedRoom(), card, kind, window.innerWidth) : null), [reading, card, kind]);
  if (!shown) return null;
  if (!got) {
    const failed = failedText(q);
    return (
      <Card data-card={card} data-testid={card} data-board-card={want} data-state={failed ? "unavailable" : "loading"} style={room && !failed ? { minHeight: room } : undefined}>
        <CardContent className="p-3 text-[12px] text-muted-foreground sm:p-4">
          <span className="font-semibold text-foreground">{title}</span>{" "}
          {failed ? `not read: ${failed}` : "reading the view…"}
        </CardContent>
      </Card>
    );
  }
  return <ErrorBoundary compact label={title}>{render(got)}</ErrorBoundary>;
}

function FaceCard({ card, face, g, want }: { card: string; face: Face; g: Got; want: BoardHorizon }) {
  return (
    <Card data-card={card} data-testid={card} data-board-card={want} data-board-end={g.board.endIso} data-state={face.notRead ? "not_read" : g.board.state}>
      <CardContent className="space-y-2 p-3 sm:p-4">
        <div className="space-y-2" data-word-budget="face" data-board-face={face.id} {...oddsAttrs(face)}>
          <FaceBody face={face} />
        </div>
        <CardDetails id={card} lines={g.details[card] ?? []} ai={{ ...g.ai[card], readAt: readAtText(g.board.readAtMs, g.board.nowMs) }} className="[&>button]:min-h-[44px] lg:[&>button]:min-h-[24px]" />
      </CardContent>
    </Card>
  );
}

function makeCard(want: BoardHorizon, kind: Exclude<BoardKind, "periods">) {
  const card = cardId(want, kind), title = CARD_TITLE[want][kind];
  return function HorizonOne({ size = null }: CardProps) {
    return (
      <ModelsCardShell card={card} onBoard={size != null} scope={SCOPE[want]}>
        <Body want={want} card={card} kind={kind} title={title} render={(g) => <FaceCard card={card} face={g.faces[kind]} g={g} want={want} />} />
      </ModelsCardShell>
    );
  };
}

function makePeriods(want: BoardHorizon) {
  const card = cardId(want, "periods");
  return function HorizonPeriods({ size = null }: CardProps) {
    return (
      <ModelsCardShell card={card} onBoard={size != null} scope={SCOPE[want]}>
        <Body want={want} card={card} kind="periods" title={CARD_TITLE[want].periods} render={(g) => {
          const P = g.faces.periods;
          return (
            <Card data-card={card} data-testid={card} data-board-card={want} data-state={P.notRead ? "not_read" : g.board.state}>
              <CardContent className="space-y-2 p-3 sm:p-4">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1" data-word-budget="face" data-board-face={card}>
                  <h3 className="bc-poster text-[16px] leading-tight text-foreground">{P.title}</h3>
                  <span className="text-[12px] tabular-nums text-muted-foreground">{P.sub}</span>
                  {g.board.sample && <span className={CHIP}>sample data</span>}
                </div>
                {P.notRead
                  ? <p className="text-[13px] text-amber-300" data-testid="board-face-not-read">{P.notRead}</p>
                  : (
                    <div className={`grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2 md:grid-cols-3 ${P.cards.length > 5 ? "lg:grid-cols-7" : P.cards.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-5"}`} data-testid="board-period-cards">
                      {P.cards.map((f) => (
                        <div key={f.id} className="min-w-0 space-y-1.5 rounded-lg border border-border/50 px-2.5 py-2" data-word-budget="face" data-board-face={f.id} data-testid="board-period-card" {...oddsAttrs(f)}>
                          <FaceBody face={f} small />
                        </div>
                      ))}
                    </div>
                  )}
                {P.note && <p className="text-[12px] text-muted-foreground">{P.note}</p>}
                <CardDetails id={card} lines={g.details[card] ?? []} ai={{ ...g.ai[card], readAt: readAtText(g.board.readAtMs, g.board.nowMs) }} className="[&>button]:min-h-[44px] lg:[&>button]:min-h-[24px]" />
              </CardContent>
            </Card>
          );
        }} />
      </ModelsCardShell>
    );
  };
}

export const TodayTrendCard = makeCard("daily", "trend");
export const TodayLevelsCard = makeCard("daily", "levels");
export const TodayRangeCard = makeCard("daily", "range");
export const TodayExpiriesCard = makeCard("daily", "expiries");
export const TodayEventsCard = makeCard("daily", "events");
export const TodayStripCard = makeCard("daily", "strip");
export const TodayPeriodsCard = makePeriods("daily");
export const MonthTrendCard = makeCard("monthly", "trend");
export const MonthLevelsCard = makeCard("monthly", "levels");
export const MonthRangeCard = makeCard("monthly", "range");
export const MonthExpiriesCard = makeCard("monthly", "expiries");
export const MonthEventsCard = makeCard("monthly", "events");
export const MonthStripCard = makeCard("monthly", "strip");
export const MonthPeriodsCard = makePeriods("monthly");
export const QuarterTrendCard = makeCard("quarterly", "trend");
export const QuarterLevelsCard = makeCard("quarterly", "levels");
export const QuarterRangeCard = makeCard("quarterly", "range");
export const QuarterExpiriesCard = makeCard("quarterly", "expiries");
export const QuarterEventsCard = makeCard("quarterly", "events");
export const QuarterStripCard = makeCard("quarterly", "strip");
export const QuarterPeriodsCard = makePeriods("quarterly");

/** Registry export names by card id (client/src/workspace/registry.tsx). */
export const HORIZON_EXPORTS: Record<string, string> = Object.fromEntries((["daily", "monthly", "quarterly"] as BoardHorizon[]).flatMap((h) => {
  const pre = h === "daily" ? "Today" : h === "monthly" ? "Month" : "Quarter";
  return (["trend", "levels", "range", "expiries", "events", "strip", "periods"] as BoardKind[]).map((k) => [cardId(h, k), `${pre}${k.charAt(0).toUpperCase()}${k.slice(1)}Card`]);
}));
