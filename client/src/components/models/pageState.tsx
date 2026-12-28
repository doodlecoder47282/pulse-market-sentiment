// The page's state said once on a phone (owner, December 28, 2026: "closed" and "sample data" stood on every card).
// The Models bar says the state of the board on screen; a card then leaves out the words the bar already says and keeps
// any of its own that differ. From 640 px nothing is left out.
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { horizonStateChips, type BoardHorizon } from "@shared/horizonBoard";
import { weekStateChips } from "@shared/weekBoard";
import { usePhone } from "@/hooks/use-phone";
import { useIsDemo } from "@/lib/useEdition";
import { useHorizonBoard } from "./HorizonBoardCards";
import { useModels } from "./modelsData";
import { PageStateSaid } from "./pageStateSaid";
import { useWeekBoard } from "./weekBoardData";

const NONE: readonly string[] = [];
const PageState = createContext<readonly string[]>([]);
/** The board's state words for the bar ("closed", "sample data"); none while it reads. */
export const usePageState = () => useContext(PageState);

export function PageStateProvider({ children }: { children: ReactNode }) {
  const phone = usePhone();
  const demo = useIsDemo();
  const { horizon, symbol, years, data } = useModels();
  // The model's own session: the bar then says "Market closed", so no card, chip or the nearest-level card repeats it.
  const closed = !!data && data.session !== "live" && !(data as any).stale;
  const spx = symbol === "^GSPC" && !years, week = horizon === "weekly";
  const w = useWeekBoard(phone && spx && week).data;
  const h = useHorizonBoard((week ? "daily" : horizon) as BoardHorizon, phone && spx && !week).data;
  const words = useMemo(() => {
    const own = spx ? (week ? (w ? weekStateChips(w) : []) : h ? horizonStateChips(h) : []) : [];
    return Array.from(new Set([...(closed ? own.filter((c) => c !== "closed" && c !== "last session") : own), ...(demo ? ["sample data"] : [])]));
  }, [spx, week, w, h, demo, closed]);
  const said = useMemo(() => (!phone ? NONE : closed ? [...words, "closed", "last session", "market closed"] : words), [phone, closed, words]);
  return <PageState.Provider value={words}><PageStateSaid.Provider value={said}>{children}</PageStateSaid.Provider></PageState.Provider>;
}
