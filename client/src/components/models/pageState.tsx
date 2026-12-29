// The page's state said once on a phone (owner, December 28, 2026: "closed" and "sample data" stood on every card).
// The Models bar says the state of the board on screen; a card then leaves out the words the bar already says and keeps
// any of its own that differ. From 640 px nothing is left out.
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { horizonFaces, type BoardHorizon } from "@shared/horizonBoard";
import { boardFault } from "@shared/modelsPhone";
import { etTimeLabel } from "@shared/etTime";
import { weekFaces } from "@shared/weekBoard";
import { usePhone } from "@/hooks/use-phone";
import { useIsDemo } from "@/lib/useEdition";
import { useHorizonBoard } from "./HorizonBoardCards";
import { failedText, useModels } from "./modelsData";
import { PageStateSaid } from "./pageStateSaid";
import { useWeekBoard } from "./weekBoardData";

const NONE: readonly string[] = [];
interface PageStateValue { words: readonly string[]; board: string | null }
const PageState = createContext<PageStateValue>({ words: NONE, board: null });
/** The words for the bar beside the build's own state ("sample data"). */
export const usePageState = () => useContext(PageState).words;
/** What is wrong with the figures board, for its closed fold: failed, not read, stale, or cards of it not read. Null when all is well. */
export const useBoardFault = () => useContext(PageState).board;

export function PageStateProvider({ children }: { children: ReactNode }) {
  const phone = usePhone();
  const demo = useIsDemo();
  const { horizon, symbol, years, data } = useModels();
  // The model's own session: the bar then says "Market closed", so no card, chip or the nearest-level card repeats it.
  const closed = !!data && data.session !== "live" && !(data as any).stale;
  const spx = symbol === "^GSPC" && !years, week = horizon === "weekly";
  const wq = useWeekBoard(phone && spx && week), hq = useHorizonBoard((week ? "daily" : horizon) as BoardHorizon, phone && spx && !week);
  const w = wq.data, h = hq.data, on = phone && spx, failed = on ? failedText(week ? wq : hq) : null;
  // Only what is true of the whole page is lifted off the cards: the sample, and a closed market when the model itself
  // is closed. A board that is stale, not read or closed on its own keeps its word on its cards (review of 0a093591).
  const sample = demo || (on && !!(week ? w : h)?.sample);
  const words = useMemo(() => (sample ? ["sample data"] : NONE), [sample]);
  const said = useMemo(() => (!phone ? NONE : closed ? [...words, "closed", "last session", "market closed"] : words), [phone, closed, words]);
  const board = useMemo(() => {
    if (!on) return null;
    if (failed) return boardFault({ failed });
    if (week) { if (!w) return null; const fc = weekFaces(w); return boardFault({ state: w.state, why: w.notReadWhy, readAt: etTimeLabel(w.readAtMs ?? undefined), notRead: [fc.trend, fc.levels, fc.range, fc.expiries, fc.dayodds, fc.vix].filter((x) => x.notRead).map((x) => x.title) }); }
    if (!h) return null;
    const { periods: _periods, ...fc } = horizonFaces(h);
    return boardFault({ state: h.state, why: h.notReadWhy, readAt: etTimeLabel(h.readAtMs ?? undefined), notRead: Object.values(fc).filter((x) => x.notRead).map((x) => x.title) });
  }, [on, failed, week, w, h]);
  const value = useMemo(() => ({ words, board }), [words, board]);
  return <PageState.Provider value={value}><PageStateSaid.Provider value={said}>{children}</PageStateSaid.Provider></PageState.Provider>;
}
