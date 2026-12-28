// client/src/components/heatseeker/heatData.tsx
//
// The Heatseeker tab's reads and the numbers its cards share, in one place (HMDI-3 part 4: the tab split into
// registered cards, docs/HMDI_FRAMEWORK.md section 4). Moved from Heatseeker.tsx as they were: the same requests
// under the same react-query keys (the map, the saved levels, the tracker snapshot behind a strike's drill-down), the
// ticker, expiry and view picks, and what the cards read off one map reply (the expiry's place in the chain, the
// empty-chain guard, the saved levels inside the strike window, the read time).
//
// Each read is observed once, here, so nothing polls twice:
//   - On the Heatseeker tab (and in the whole map on a Workspace board, "greek-map") one provider computes once for
//     every card, and asks only for what the cards drawn need: a card hidden or collapsed in Customize is not mounted,
//     and with no map card drawn the map is not asked at all.
//   - A card on another tab's stack or on a Workspace board has no such provider and brings its own, for that card
//     alone, under the same keys. Two cards on one ticker then watch one request: only the first to join polls it
//     (lib/pollOwners.ts) and the other reads the same cache.
// Depth · Skew · Flow keeps reusing the tab's map reply (its own observer on the same key never polls on the tab).
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { livePoll } from "@/lib/pollInterval";
import { etTimeLabel } from "@shared/etTime";
import { savedLevelsMissing, type SavedLevelsState } from "@shared/savedLevels";
import { useQuickOpen, type QuickOpen } from "@/components/QuickDetails";
import { HEAT_LEVEL_CARDS, HEAT_MAP_CARDS, type HeatCard, type HeatSectionKey } from "@/lib/heatStack";
import { joinPoll, leavePoll, pollOwns, subscribePolls } from "@/lib/pollOwners";

// Contract snapshot shape from /api/odte-tracker (used to enrich drill-down meta)
export interface OdteContract {
  key: string;
  symbol: string;
  strike: number;
  side: "call" | "put";
  expiry: string;
  bid: number | null;
  ask: number | null;
  mid: number | null;
  last: number | null;
  volume: number;
  deltaVol: number;
  openInterest: number;
  notional: number;
  classification: "buy" | "sell" | "neutral";
  distance: number;
  lastTradeTime?: number | null;
}

// ─── User's SPX weekly targets ─────────────────────────────────────────────
// No hard-coded fallback levels: the user's saved levels (server store) are the
// only source; with none saved, no reference lines are drawn.
export type LockedLevel = { value: number; label: string; kind: "upside" | "downside" | "pin" | "vomma"; updatedAt?: number };
export const LOCKED_LEVELS: LockedLevel[] = [];

// ─── Types matching /api/heatseeker ────────────────────────────────────────
export interface Strike {
  strike: number;
  distancePct: number;
  netGex: number;
  callGex: number;
  putGex: number;
  /** null = no usable delta at this strike (missing, not 0). */
  netDex: number | null;
  netVanna: number;
  netCharm: number;
  callOI: number;
  putOI: number;
  totalOI: number;
  callVol: number;
  putVol: number;
  totalVol: number;
  callIV: number | null;
  putIV: number | null;
}

export interface StickyZone {
  strike: number;
  distancePct: number;
  score: number;
  rank: number;
  components: { gexContribution: number; oiContribution: number; charmContribution: number };
  interpretation: string;
}

export type PivotBand = {
  center: number;
  low: number;
  high: number;
  role: "pin" | "exhaust-high" | "exhaust-low" | "accelerant" | "flip";
  strength: number;
  freshness: number;
  side: "above" | "below" | "at";
  distancePct: number;
  read: string;
};

export interface HeatseekerData {
  symbol: string;
  spot: number;
  expiry: string;
  dte: number;
  asOf: number;
  strikes: Strike[];
  stickyZones: StickyZone[];
  pivotBands?: PivotBand[];
  /** "unavailable": no chain or expiry; totals are null (render "—", never 0). */
  dataState?: "ok" | "unavailable";
  reason?: string | null;
  totals: {
    netGex: number | null;
    netDex: number | null;
    /** Server heatseeker.ts: "partial" = netDex covers only contracts with a delta. */
    dexState?: "ok" | "partial" | "unavailable";
    dexCoverage?: { contractsWithDelta: number; contractsMissingDelta: number; oiMissingShare: number | null; basis: string };
    netVanna: number | null;
    netCharm: number | null;
    callWall: number | null;
    putWall: number | null;
    zeroGamma: number | null;
    /** Secondary, legacy: cumulative-by-strike sign change (not a flip level). */
    zeroGammaCumulative?: number | null;
    zeroGammaMethod?: "repriced-profile";
    /** Net GEX over the displayed strike window (netGex is the full expiry). */
    netGexWindow?: number | null;
    netGexScope?: "full-expiry-repriced";
    gexAtSpotRepriced?: number | null;
    gexSignAtSpot?: 1 | -1 | null;
    zeroGammaInValley?: boolean;
    exposureConvention?: string;
  };
  /** What the flip was computed from (weight, expiry universe, dealer convention). */
  flipInputs?: { weight: string; universe: string; expiries: string[]; label: string };
  /** Net GEX and flip under alternative dealer-positioning assumptions. */
  dealerSensitivity?: {
    assumption: string;
    conventions: { id: string; label: string; gexAtSpot: number | null; gexSign?: 1 | -1 | null; zeroGamma: number | null }[];
    regimeSignRobust: boolean | null;
    note: string;
  };
  availableExpiries?: { date: string; dte: number }[];
  /** The Signals card's turning point for this expiry, when this expiry is the one behind "Today" or "This week". */
  sharedTurningPoint?: { view: "today" | "week"; value: number; readAtMs: number | null } | null;
  requestedExpiry?: string | null;
  /** Nearest expiry that has not settled; null when the chain read holds none. */
  nearestLiveExpiry?: string | null;
}

export interface ServerLevel {
  id: string;
  value: number;
  label: string;
  kind: "upside" | "downside" | "pin" | "vomma";
  updatedAt: number;
}
export interface ServerLevelsResp {
  version: number;
  updatedAt: number;
  levels: ServerLevel[];
  state?: SavedLevelsState;
  reason?: string | null;
}

// ─── One poll per request ────────────────────────────────────────────────────

/**
 * Whether this watcher is the one that polls `key` (lib/pollOwners.ts): the first to join; false while not `active`.
 * A request nobody watches yet counts as this watcher's from its first draw (it joins right after), so the tab's own
 * provider, the only watcher there, is never drawn a second time just to learn that it polls.
 */
function usePollOwner(key: string, active: boolean): boolean {
  const who = useRef<symbol | null>(null);
  if (who.current === null) who.current = Symbol(key);
  const me = who.current;
  useEffect(() => {
    if (!active) return;
    joinPoll(key, me);
    return () => leavePoll(key, me);
  }, [key, active, me]);
  return useSyncExternalStore(subscribePolls, () => active && pollOwns(key, me), () => false);
}

/**
 * The tracker snapshot behind a strike's drill-down (bid, ask, volume, OI and notional per contract key).
 * Separate 4s poll (matches tracker poll cadence). Paused while nothing is selected.
 */
export function useOdteSnapshot(selected: boolean) {
  return useQuery<{ contracts: OdteContract[]; expiry?: string | null }>({
    queryKey: ["/api/odte-tracker"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/odte-tracker");
      return r.json();
    },
    refetchInterval: selected ? 4_000 : false,
    enabled: !!selected,
    staleTime: 3_500,
  });
}

// ─── The map read and what the cards share from it ───────────────────────────

/** What every map card reads off one reply (moved from Heatseeker.tsx's view as it was). */
function mapOf(data: HeatseekerData, serverLevels: ServerLevelsResp | undefined, effectiveLevels: LockedLevel[], levelsFailed: boolean) {
  const { strikes, stickyZones, totals, spot, expiry, dte, symbol, asOf } = data;
  const pivotBands = data.pivotBands ?? [];
  // The live 0DTE tracker covers $SPX's nearest expiry only (ATM ±20 strikes).
  const isNearestExpiry = (data.nearestLiveExpiry ?? data.availableExpiries?.[0]?.date ?? expiry) === expiry;
  const dsfExpiry = isNearestExpiry ? null : expiry;

  // Dead-chain guard: overnight (or feed-down) the fresh 0DTE expiry has zero
  // OI and zero volume everywhere, so every exposure and sticky score is 0.
  // Ranking #1-#5 off all-zero inputs is noise dressed as edge — flag it.
  const chainDead = strikes.length > 0 && strikes.every(
    (s) => !s.netGex && !s.totalOI && !s.netCharm && !s.netDex,
  );

  const tickTime = etTimeLabel(asOf);

  // Filter locked levels to those visible in the strike window.
  // Locked weekly targets are SPX-specific — skip them for any other symbol.
  const minStrike = Math.min(...strikes.map((s) => s.strike));
  const maxStrike = Math.max(...strikes.map((s) => s.strike));
  const upper = symbol.toUpperCase();
  const isSpx = upper === "$SPX" || upper === "SPX" || upper === "SPXW";
  const visibleLevels = isSpx
    ? effectiveLevels.filter((l) => l.value >= minStrike && l.value <= maxStrike)
    : [];
  // Where saved levels would be: "not read" with the reason. They are SPX prices, so only SPX says it.
  const savedNote = isSpx ? savedLevelsMissing(serverLevels, levelsFailed) : null;
  return { savedNote, data, strikes, stickyZones, totals, spot, expiry, dte, symbol, asOf, pivotBands, isNearestExpiry, dsfExpiry, chainDead, tickTime, minStrike, maxStrike, visibleLevels, serverLevels, effectiveLevels };
}
export type HeatMap = ReturnType<typeof mapOf>;

/** Where the map read stands: the Killbox view, not asked (no map card drawn), loading, failed, no chain, or read. */
export type HeatStatus = "killbox" | "off" | "loading" | "error" | "unavailable" | "ok";

/**
 * The reads and picks the Heatseeker cards share. `controlled`: the ticker set from outside (a Workspace panel).
 * `drawn` names the cards drawn now: a read that only a hidden or collapsed card needs is not asked.
 */
function useHeatCompute(controlled: string | undefined, drawn: ReadonlySet<string>) {
  const need = (ids: readonly HeatCard[]) => ids.some((id) => drawn.has(id));
  const [own, setSymbol] = useState("$SPX");
  const symbol = controlled ?? own;
  // null = nearest expiry (0DTE behavior). Otherwise YYYY-MM-DD.
  const [pickedExpiry, setPickedExpiry] = useState<string | null>(null);
  const [view, setView] = useState<"live" | "killbox">("live");

  const reads = need(HEAT_MAP_CARDS);
  // Two cards on one ticker (a Workspace board) watch this one request; only the first polls it.
  const polls = usePollOwner(`/api/heatseeker|${symbol}|${pickedExpiry ?? "nearest"}`, reads);
  const { data, isLoading, error } = useQuery<HeatseekerData>({
    queryKey: ["/api/heatseeker", symbol, pickedExpiry ?? "nearest"],
    queryFn: async () => {
      const qs = new URLSearchParams({ symbol });
      if (pickedExpiry) qs.set("expiry", pickedExpiry);
      const res = await apiRequest("GET", `/api/heatseeker?${qs.toString()}`);
      return res.json();
    },
    // Asked while a card drawn from it is on screen; with every such card hidden or collapsed, not at all.
    enabled: reads,
    refetchInterval: polls ? livePoll(5_000) : false, // 5-second live tick in the session; 5 min when the market is closed
    refetchIntervalInBackground: false,
    staleTime: 4_000,
  });

  // Server heatseeker.ts: dataState "unavailable" (no chain / no expiry) ships
  // empty strikes and null totals with a reason. Say why instead of drawing an
  // empty grid.
  const status: HeatStatus = view === "killbox" ? "killbox"
    : !reads ? "off"
    : isLoading ? "loading"
    : error || !data || (data as any).error ? "error"
    : data.dataState === "unavailable" || (data.strikes?.length ?? 0) === 0 ? "unavailable"
    : "ok";
  const read = status === "ok" ? data! : null;

  // Server-persisted user-editable sticky levels; none saved = none drawn.
  const { data: serverLevels, isError: levelsFailed } = useQuery<ServerLevelsResp>({
    queryKey: ["/api/heatseeker/levels"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/heatseeker/levels");
      return r.json();
    },
    enabled: read != null && need(HEAT_LEVEL_CARDS),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const effectiveLevels = useMemo(() => {
    if (serverLevels?.levels?.length) {
      return serverLevels.levels.map((l) => ({ value: l.value, label: l.label, kind: l.kind, updatedAt: l.updatedAt }));
    }
    return LOCKED_LEVELS;
  }, [serverLevels]);

  /** The map as the cards read it; null unless it has been read and the live view is on. */
  const map = read ? mapOf(read, serverLevels, effectiveLevels, levelsFailed) : null;

  // The two "More detail" sections that hold two cards each (lib/heatStack.ts): one saved choice per section.
  const liveSection = useQuickOpen("heat-live", true);
  const profileSection = useQuickOpen("heat-profiles", true);
  const sections: Record<HeatSectionKey, QuickOpen> = { live: liveSection, profiles: profileSection };

  /**
   * Whether a card's panel is drawn now. A map card: once the map is read, on the live view. The tracker reads on its
   * own, so it is also drawn while the map is not asked (every map card hidden or collapsed). A card that is hidden
   * or collapsed in Customize is never drawn.
   */
  const shows = (id: string) => drawn.has(id) && (id === "odte-tracker" ? status === "ok" || status === "off" : map != null);

  return { symbol, setSymbol, controlled: controlled != null, pickedExpiry, setPickedExpiry, view, setView, data, error, status, map, sections, drawn, shows };
}
export type HeatState = ReturnType<typeof useHeatCompute> & {
  /** True where one provider serves every card (the Heatseeker tab, the whole map on a board); false for one card's own. */
  whole: boolean;
  /** The tab's Customize is open: a closed section then shows its cards' controls. */
  editing: boolean;
};

const Ctx = createContext<HeatState | null>(null);
// Whether one provider serves every card here, on its own: it never changes under a provider, so a card that needs
// only this (the path to the close) is not drawn again on every map poll.
const WholeCtx = createContext(false);

/** The Heatseeker reads once for every card under it. `drawn`: the cards drawn now (the tab: its layout's order, not collapsed). */
export function HeatDataProvider({ symbol, drawn, whole, editing = false, children }: { symbol?: string; drawn: readonly string[]; whole: boolean; editing?: boolean; children: ReactNode }) {
  const set = useMemo(() => new Set(drawn), [drawn.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const v = useHeatCompute(symbol, set);
  return <WholeCtx.Provider value={whole}><Ctx.Provider value={{ ...v, whole, editing }}>{children}</Ctx.Provider></WholeCtx.Provider>;
}

/** The Heatseeker reads for the card being drawn (always under a provider: the tab's, or the card's own shell). */
export function useHeat(): HeatState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useHeat outside a HeatDataProvider");
  return v;
}
/** The same, or null for a card drawn with no provider (Depth · Skew · Flow, the tracker and the path off the tab). */
export function useHeatMaybe(): HeatState | null {
  return useContext(Ctx);
}
/** True under the tab's provider (or the whole map's): the card is drawn as the tab draws it. Does not follow the polls. */
export function useHeatWhole(): boolean {
  return useContext(WholeCtx);
}
