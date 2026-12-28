// client/src/components/tradedesk/deskData.tsx
//
// The Trade Desk tab's shared reads and picks, in one place (HMDI-3 part 5: the tab split into registered cards,
// docs/HMDI_FRAMEWORK.md section 4). Moved from TradeDesk.tsx, DeskBoard.tsx, ChartLevelsCard.tsx, OdteMapCard.tsx and
// IntoCloseCard.tsx as they were: the same requests under the same react-query keys, with the same timing.
//   - /api/trade-desk (the intraday feed: quotes, pivots, the gamma map, the squeeze tally and the playbook), read by the
//     playbook, the intraday charts, the VIX chart and the gamma map;
//   - /api/desk/board (the level board), read by the board and by the chart-levels card;
//   - /api/odte/map (the 0DTE map), read by Into the close, the 0DTE map card and the chart-levels card.
// Each card observes the request it needs, so a card that is hidden, collapsed or inside a closed section (not mounted)
// asks for nothing, and with no card watching a request it is not asked at all. Several cards on one request share one
// cache entry and one poll: only the first watcher sets the refetch interval (lib/usePollOwner.ts).
// The Window (1D, 5D) and Pivots picks are held above the cards, so they stay through Customize and a collapse.
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { usePollOwner } from "@/lib/usePollOwner";

// --- Types matching /api/trade-desk payload ----------------------------------

export type Bar = { t: number; o: number | null; h: number | null; l: number | null; c: number | null; v: number | null };
export type QuoteSeries = {
  symbol: string;
  displayName: string;
  price: number | null;
  prevClose: number | null;
  change: number | null;
  changePct: number | null;
  sessionOpen: number | null;
  sessionHigh: number | null;
  sessionLow: number | null;
  bars: Bar[];
  interval: string;
  range: string;
  asOf: number;
};
export type ClassicPivots = { pp: number; r1: number; r2: number; r3: number; s1: number; s2: number; s3: number };
export type CamarillaPivots = { h1: number; h2: number; h3: number; h4: number; h5: number; h6: number; l1: number; l2: number; l3: number; l4: number; l5: number; l6: number; pp: number };
export type PivotBundle = {
  symbol: string;
  priorOhlc: { t: number; o: number; h: number; l: number; c: number };
  classic: ClassicPivots;
  fibonacci: ClassicPivots;
  camarilla: CamarillaPivots;
  range: number;
  midpoint: number;
};

export type GammaMap = {
  zeroGamma: number | null;
  distanceToFlip: number | null;
  distanceToFlipPct: number | null;
  hedgeZones: Array<{ strike: number; gex: number; zone: string; note: string }>;
  regime: "positive" | "negative" | "neutral";
  netGex: number;
  narrative: string;
  gexCrossoverStrike?: number | null;
  /** Weight, expiry universe and dealer convention of zeroGamma. */
  flipInputs?: { label: string };
  gammaProfile?: { spot: number; gex: number }[];
};

export type Squeeze = {
  score: number;
  probability: number;
  direction: "up" | "down" | "neutral";
  label: string;
  triggers: string[];
  riskFactors: string[];
  /** Every rule that fired with its points; absent on an older server. */
  conditions?: Array<{ text: string; up: number; down: number }>;
  timeHorizon: string;
};

export type TradeLevels = {
  side: "long" | "short" | "either";
  entry: number | null;
  stop: number | null;
  target1: number | null;
  target2: number | null;
  rr1: number | null;
  instruction: string;
};

export type Playbook = {
  headline: string;
  bias: "bullish" | "bearish" | "neutral" | "volatile";
  conviction: "high" | "moderate" | "low";
  summary: string;
  scenarios: Array<{
    name: string;
    trigger: string;
    target: string;
    invalidation: string;
    odds: "primary" | "secondary" | "tail";
    levels?: TradeLevels;
  }>;
  keyLevels: { resistance: Array<{ level: number; label: string }>; support: Array<{ level: number; label: string }> };
  gameplan: string[];
  newsPlaybook?: Array<{
    event: string;
    callWall: string;
    putWall: string;
  }>;
};

export type TradeDeskPayload = {
  capturedAt: number;
  range: "1d" | "5d";
  interval: string;
  quotes: { spx: QuoteSeries | null; spy: QuoteSeries | null; vix: QuoteSeries | null };
  pivots: { spx: PivotBundle | null; spy: PivotBundle | null; vix: PivotBundle | null };
  // null with sections[k] = {dataState:"unavailable", reason} when Schwab
  // cannot supply the snapshot (server/snapshotDegrade.ts tradeDeskDegraded).
  gammaMap: GammaMap | null;
  squeeze: Squeeze | null;
  playbook: Playbook | null;
  composite: { score: number; label: string } | null;
  voicesBias: { score: number; sampleSize: number } | null;
  dataState?: "ok" | "stale" | "partial";
  dataStateReason?: string | null;
  sections?: Partial<Record<"gammaMap" | "squeeze" | "playbook" | "composite", { dataState: string; reason: string | null; source: string }>>;
};

export type DeskRange = "1d" | "5d";
export type PivotSystem = "classic" | "fib" | "cam" | "all";

// --- The shared reads --------------------------------------------------------

/**
 * The intraday feed (quotes, pivots, gamma map, squeeze, playbook). Each feed card observes it while it is mounted, so
 * the feed is asked for only while one of them is drawn in an open section, and the level board never waits on it.
 */
export function useDeskFeed(range: DeskRange, active = true) {
  // Several cards watch this one request; only the first polls it.
  const polls = usePollOwner(`/api/trade-desk|${range}`, active);
  return useQuery<TradeDeskPayload>({
    queryKey: ["/api/trade-desk", range],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/trade-desk?range=${range}`);
      return r.json();
    },
    enabled: active,
    refetchInterval: polls ? 30_000 : false,
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });
}

/** The level board (server/deskBoard.ts). The board card and the chart-levels card share this one read and one poll. */
export function useDeskBoardRead<T = unknown>() {
  const polls = usePollOwner("/api/desk/board", true);
  return useQuery<T>({
    queryKey: ["/api/desk/board"],
    queryFn: async () => (await apiRequest("GET", "/api/desk/board")).json(),
    refetchInterval: polls ? 30_000 : false,
    staleTime: 15_000,
    retry: false,
  });
}

/**
 * The 0DTE map for `symbol` (shared/odteMap.ts). Into the close, the 0DTE map card and the chart-levels card share this
 * one read and one poll. `enabled`: asked at all; `poll`: refreshed every 60 seconds while this card watches (Into the
 * close polls only in its last hour).
 */
export function useOdteMapRead<T = unknown>(symbol: string, o: { enabled?: boolean; poll?: boolean } = {}) {
  const enabled = o.enabled ?? true;
  const polls = usePollOwner(`/api/odte/map|${symbol}`, enabled && (o.poll ?? true));
  return useQuery<T>({
    queryKey: ["/api/odte/map", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/odte/map?symbol=${encodeURIComponent(symbol)}`)).json(),
    enabled,
    refetchInterval: polls ? 60_000 : false,
    staleTime: 30_000,
    retry: false,
  });
}

// --- The tab's picks and what its cards need to know of the stack ------------

export interface DeskTab {
  /** True on the Trade Desk tab (one provider for every card); false for a card's own, off the tab. */
  whole: boolean;
  range: DeskRange;
  setRange: (r: DeskRange) => void;
  pivotSystem: PivotSystem;
  setPivotSystem: (p: PivotSystem) => void;
}
/** What the tab's sections need to know of the stack. Kept apart from the picks, so a card is not drawn again when
 *  Customize opens or the order changes: the cards read only the picks. */
export interface DeskStack {
  /** The tab's Customize is open: a closed section then shows its cards' controls. */
  editing: boolean;
  /** The stack's order, and the cards drawn now (in the order, not collapsed). */
  order: readonly string[];
  drawn: ReadonlySet<string>;
}
const Ctx = createContext<DeskTab | null>(null);
const StackCtx = createContext<DeskStack | null>(null);

/** The Window and Pivots picks, held once for every card under it. `drawn`: the tab's order, not collapsed. */
export function DeskTabProvider({ whole, order, drawn, editing = false, children }: { whole: boolean; order: readonly string[]; drawn: readonly string[]; editing?: boolean; children: ReactNode }) {
  const [range, setRange] = useState<DeskRange>("1d");
  const [pivotSystem, setPivotSystem] = useState<PivotSystem>("classic");
  const set = useMemo(() => new Set(drawn), [drawn.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const picks = useMemo<DeskTab>(() => ({ whole, range, setRange, pivotSystem, setPivotSystem }), [whole, range, pivotSystem]);
  const stack = useMemo<DeskStack>(() => ({ editing, order, drawn: set }), [editing, order.join("|"), set]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Ctx.Provider value={picks}><StackCtx.Provider value={stack}>{children}</StackCtx.Provider></Ctx.Provider>;
}
/** The tab's picks for the card being drawn, or null with no provider (a card drawn off the tab brings its own). */
export function useDeskTab(): DeskTab | null {
  return useContext(Ctx);
}
/** The stack as the tab's sections need it (under the tab's provider). */
export function useDeskStack(): DeskStack | null {
  return useContext(StackCtx);
}

/**
 * The section a card is drawn in on the tab: whether it is open (a closed section mounts none of its panels, so they
 * make no requests), and whether this block draws a feed card (order flow then waits for the feed with them, as before).
 */
export interface DeskSectionState { open: boolean; feed: boolean }
export const DeskSectionCtx = createContext<DeskSectionState | null>(null);
export function useDeskSection(): DeskSectionState | null {
  return useContext(DeskSectionCtx);
}
