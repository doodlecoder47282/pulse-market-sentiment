// client/src/components/models/modelsData.tsx
//
// The Models tab's reads and every number its cards share, in one place (HMDI-3 part 3: the Models tab split into
// registered cards, docs/HMDI_FRAMEWORK.md section 4). Moved from ModelsPanel.tsx as it was: the same requests under
// the same react-query keys (the model build, the 0DTE opening re-read, the Game plan, the plan scorecard, the
// intraday tape), the same computations (the opening re-read laid over the Today levels, the freshest price, the
// lead), the view selection (SPX or SPY, Today to 3M, the years zoom) and the tab's one 30-second clock.
//
// Each read is observed once, here, so nothing polls twice:
//   - On the Models tab, <ModelsDataProvider onTab> computes once for every card, and asks only for what the cards
//     drawn need: a card hidden or collapsed in Customize is not mounted, and a read only it needs is not asked.
//     The model build itself is always read: the tab's control bar shows its state and its Refresh.
//   - A card on another tab's stack or on a Workspace board has no tab provider: <ModelsCardShell> brings its own,
//     for that card alone, under the same keys. The model covers the S&P 500 only (SPX, and SPY on the model view),
//     so the card says so plainly and does not follow a board ticker ("market" panels).
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { refetchUntilReady } from "@/lib/retryUntilReady";
import { livePoll } from "@/lib/pollInterval";
import { applyOpeningRead, openingLevelSource, type OpeningView } from "@shared/openingRead";
import type { ScorecardView } from "@shared/planScorecard";
import { modelLead } from "@shared/modelLead";
import { modelLevelIsShared } from "@shared/modelLevelWords";
import { paceOrRetry, readModelsCard } from "@/components/models/modelsReads";
import { useGamePlanQuery } from "@/components/models/useGamePlan";
import type { Horizon, ModelsResponse } from "@/components/ModelsPanel";

export type { Horizon } from "@/components/ModelsPanel";

/** The Models tab's cards (registry keys), in the order the tab always drew them. */
export const MODELS_CARDS = ["models-lead", "models-opening", "models-game-plan", "models-view", "models-scorecard", "models-weekly-record", "models-engine", "models-record", "models-longer", "models-chain-audit"] as const;
export type ModelsCard = (typeof MODELS_CARDS)[number];

// ─── Schwab intraday SPX tape ────────────────────────────────────────────────

export interface IntradayTape {
  symbol: string; candles: Array<{ t: number; o: number; h: number; l: number; c: number; v: number }>;
  price?: number | null; prevClose?: number; change?: number; changePct?: number;
  /** When the source produced the bars (epoch ms), and whether they are a stored or last-session copy. */
  dataAsOfMs?: number | null; stale?: boolean; lastSession?: boolean;
}

/**
 * The intraday tape under the header (5-minute bars, re-read every 15 seconds in the session). One query key,
 * so the tape chart and the lead banner share one request and one poll: the banner adds no loop of its own.
 */
export function useIntradayTape(symbol: string, enabled = true) {
  return useQuery<IntradayTape>({
    queryKey: ["/api/ohlc", symbol, "1D", "5m"],
    queryFn: async () => {
      const r = await apiRequest(
        "GET",
        `/api/ohlc?symbol=${encodeURIComponent(symbol)}&tf=1D&interval=5m`
      );
      return r.json();
    },
    refetchInterval: livePoll(15_000),
    staleTime: 10_000,
    enabled,
  });
}

/** The views that draw the intraday tape: the banner reads its price there and nowhere else. */
export function tapeShown(horizon: Horizon, symbol: string): boolean {
  return (horizon === "daily" || horizon === "weekly") && symbol === "^GSPC";
}

/**
 * The freshest price already on the page for the lead banner: the tape's last price when the tape is on this
 * view and its read is newer than the model's, else the model's own price at the model's read time. It keeps
 * the last tape read if the tape stops answering; the banner judges the price's age itself (leadStatus, nowMs)
 * and stops saying LIVE once it is more than two minutes old.
 */
export function freshestPrice(modelSpot: number, modelAtMs: number, tape: IntradayTape | null | undefined): { price: number; atMs: number; from: "tape" | "model" } {
  const last = tape?.candles?.length ? tape.candles[tape.candles.length - 1] : null;
  const tapePrice = tape?.price, tapeAt = tape?.dataAsOfMs;
  const price = typeof tapePrice === "number" && Number.isFinite(tapePrice) ? tapePrice : last?.c;
  const atMs = typeof tapeAt === "number" && Number.isFinite(tapeAt) ? tapeAt : last ? last.t * 1000 : null;
  if (typeof price === "number" && Number.isFinite(price) && price > 0 && atMs != null && atMs > modelAtMs) return { price, atMs, from: "tape" };
  return { price: modelSpot, atMs: modelAtMs, from: "model" };
}

/** The view's word on the Game plan's loading line, and the lead banner's word for the view. */
export const viewWordOf = (horizon: Horizon) => (horizon === "daily" ? "0DTE" : horizon === "weekly" ? "Week" : horizon === "monthly" ? "Month" : "3 Months");
export const viewLabelOf = (horizon: Horizon) => (horizon === "daily" ? "day" : horizon === "weekly" ? "week" : horizon === "monthly" ? "month" : "3 months");

/** A failed read in a few words, for the card that says it was not read. */
export const failedText = (q: { isError: boolean; error: unknown }) => (q.isError ? String((q.error as any)?.message ?? "the route failed").slice(0, 80) : null);

// ─── The reads, moved from ModelsPanel.tsx word for word ─────────────────────

/**
 * Every read and number the Models cards share, for one view. `drawn` names the cards drawn now: a read that only a
 * hidden or collapsed card needs is not asked (the tab's control bar always reads the model build).
 */
function useModelsCompute(drawn: ReadonlySet<string>, onTab: boolean) {
  const need = (...ids: string[]) => ids.some((id) => drawn.has(id));
  const [symbol, setSymbol] = useState<"^GSPC" | "SPY">("^GSPC");
  const [horizon, setHorizon] = useState<Horizon>("daily");
  // The outermost zoom (owner, 2026-12-07): years and decades of daily closes, one scale above 3 months.
  const [years, setYears] = useState(false);

  const experimental = useMemo(() => {
    if (typeof window === "undefined") return false;
    return new URLSearchParams(window.location.search).get("experimental") === "1";
  }, []);

  const { data, isLoading, isError, refetch, isFetching } = useQuery<ModelsResponse>({
    queryKey: ["/api/models", symbol, experimental],
    // On the tab the control bar always shows the build's state; off the tab, only a card that draws the build reads it.
    enabled: onTab || need("models-lead", "models-opening", "models-view"),
    queryFn: async () => {
      const qs = new URLSearchParams({ symbol });
      if (experimental) qs.set("experimental", "1");
      const r = await apiRequest("GET", `/api/models?${qs.toString()}`);
      return r.json();
    },
    // 30-min refresh — BULL / BASE / BEAR scenarios re-roll every half hour so the
    // user sees current price, current dealer levels, and live scenario targets.
    // Not built for any horizon (e.g. Schwab refused the chain): retry every 30 s.
    refetchInterval: refetchUntilReady<ModelsResponse>(30 * 60_000, (d) => !d?.horizons || Object.values(d.horizons).every((h) => !h)),
    staleTime: 25 * 60_000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
  });

  // Live "updated Xm ago" ticker — re-renders every 30s so the badge counts up.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const updatedAgo = useMemo(() => {
    if (!data?.asOf) return null;
    const ageSec = Math.max(0, Math.floor((now - data.asOf * 1000) / 1000));
    if (ageSec < 60) return `${ageSec}s ago`;
    const m = Math.floor(ageSec / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    return `${h}h ${m % 60}m ago`;
  }, [data?.asOf, now]);

  const served = data?.horizons[horizon];

  // The 0DTE opening re-read (server/openingRead.ts): from 9:35 AM ET the Today view's ceiling, floor and turning
  // point are the re-read's (every 5 minutes to 10:00, then the locked map). SPX only; Today view only.
  const openingShown = symbol === "^GSPC" && horizon === "daily" && !years;
  const openingQ = useQuery<OpeningView>({
    queryKey: ["/api/models/opening-read"],
    queryFn: readModelsCard<OpeningView>("/api/models/opening-read"),
    // Read while a card that shows it, or the levels it lays over, is drawn.
    enabled: symbol === "^GSPC" && need("models-lead", "models-opening", "models-view"),
    refetchInterval: paceOrRetry(60_000),
    staleTime: 20_000,
    retry: false,
  });
  // The Game plan and the plan scorecard (server/gamePlan.ts): one per view, SPX only, not on the years zoom.
  const planShown = symbol === "^GSPC" && !years;
  // One query for the plan, shared with the Workspace's Game plan panel (models/useGamePlan.ts).
  const planQ = useGamePlanQuery(horizon, planShown && need("models-game-plan"));
  const scoreQ = useQuery<ScorecardView>({
    queryKey: ["/api/models/plan-scorecard", horizon],
    queryFn: readModelsCard<ScorecardView>(`/api/models/plan-scorecard?view=${horizon}`),
    enabled: planShown && need("models-scorecard"),
    refetchInterval: paceOrRetry(10 * 60_000),
    staleTime: 60_000,
    retry: false,
  });
  const active = useMemo(() => {
    if (!served || !openingShown || !openingQ.data?.inCharge) return served;
    // The header line, the "model's own count" tags and the read time follow the levels shown, not the served build.
    const levelSource = openingLevelSource(served.levelSource ?? null, openingQ.data) ?? served.levelSource;
    return { ...served, levels: applyOpeningRead(served.levels, openingQ.data, served.spot), levelSource };
  }, [served, openingShown, openingQ.data]);
  const openingReadAtMs = active !== served ? openingQ.data?.shown?.readAtMs ?? null : null;
  const premarketLevels = useMemo(() => {
    if (!served || !openingShown) return null;
    const p = (k: string) => served.levels.find((l) => l.kind === k)?.price ?? null;
    // A stand-in count is a call wall or a put wall, not the map's ceiling or floor: the re-read card leaves it out.
    const shared = (k: string) => (modelLevelIsShared(k, served.levelSource) ? p(k) : null);
    return { ceiling: shared("callWall"), floor: shared("putWall"), turningPoint: p("zeroGamma"), magnet: null };
  }, [served, openingShown]);

  // The lead banner: the level nearest the freshest price on the page, and the next one on the other side.
  // The same answer picks the level that glows on the chart.
  const tape = useIntradayTape(symbol, !!active && tapeShown(horizon, symbol) && need("models-lead", "models-view"));
  const livePrice = active ? freshestPrice(active.spot, active.audit.asOf * 1000, tapeShown(horizon, symbol) ? tape.data : null) : null;
  const lead = useMemo(() => modelLead(livePrice?.price ?? null, active?.levels ?? [], { source: active?.levelSource ?? null }), [livePrice?.price, active?.levels, active?.levelSource]);

  return {
    symbol, setSymbol, horizon, setHorizon, years, setYears, experimental,
    data, isLoading, isError, refetch, isFetching, now, updatedAgo, served, active,
    openingShown, openingQ, openingReadAtMs, premarketLevels, planShown, planQ, scoreQ, livePrice, lead,
  };
}
export type ModelsState = ReturnType<typeof useModelsCompute> & {
  /** True on the Models tab; false for a card drawn on another tab's stack or a Workspace board. */
  onTab: boolean;
};

const Ctx = createContext<ModelsState | null>(null);

/** The Models reads once for every card under it. `drawn`: the cards drawn now (the tab: its layout's order, not collapsed). */
export function ModelsDataProvider({ drawn, onTab, children }: { drawn: readonly string[]; onTab: boolean; children: ReactNode }) {
  const set = useMemo(() => new Set(drawn), [drawn.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const v = useModelsCompute(set, onTab);
  return <Ctx.Provider value={{ ...v, onTab }}>{children}</Ctx.Provider>;
}

/** The Models reads for the card being drawn (always under a provider: the tab's, or the card's own shell). */
export function useModels(): ModelsState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useModels outside a ModelsDataProvider");
  return v;
}

/** What a Models card covers off the tab, by card (review of #374: one sentence for every "own" card was untrue for two). */
export type ModelsScope = "spx" | "switches" | "week" | "today" | "month" | "quarter" | "record" | "longer" | "audit";

/**
 * A Models card's frame. On the Models tab: the card as the tab draws it. Elsewhere (another tab's stack, a Workspace
 * board): its own reads for this card alone, and a plain line that says what it covers; on a board, that it does not
 * follow the board ticker. `head` is drawn off the tab only (the model view's own view and symbol switches).
 */
export function ModelsCardShell({ card, onBoard, scope = "spx", head, children }: {
  card: string;
  onBoard: boolean;
  /** What the card covers off the tab: "spx" the S&P 500 index and the Today view; "switches" SPX or SPY and any view,
   *  picked in `head`; "week" SPX and the Week view; "record", "longer" and "audit" each card's own cover. */
  scope?: ModelsScope;
  head?: ReactNode;
  children: ReactNode;
}) {
  const tab = useContext(Ctx);
  if (tab?.onTab) return <>{children}</>;
  return (
    <ModelsDataProvider drawn={[card]} onTab={false}>
      <div className="space-y-3" data-testid={`models-card-off-tab-${card}`}>
        <ModelsScopeLine onBoard={onBoard} scope={scope} />
        {head}
        {children}
      </div>
    </ModelsDataProvider>
  );
}

const SCOPE_COVER: Record<ModelsScope, string> = {
  spx: "The Models tab covers the S&P 500 only (SPX, the Today view).",
  switches: "The Models tab covers the S&P 500 only (SPX or SPY, with the view picked below).",
  week: "The Models tab covers the S&P 500 only (SPX, the Week view).",
  today: "The Models tab covers the S&P 500 only (SPX, the 0DTE view).",
  month: "The Models tab covers the S&P 500 only (SPX, the Month view).",
  quarter: "The Models tab covers the S&P 500 only (SPX, the 3 Months view).",
  // The record has no switch of its own: the backtest and the accuracy history are the S&P 500 index's.
  record: "The Models tab covers the S&P 500 only (SPX).",
  // The 10-session range has no switch (SPX); the pivot levels have their own index switch.
  longer: "The pivot levels pick their own index, SPX first.",
  // The chain audit's own bar picks the symbol.
  audit: "The Models tab covers the S&P 500 only (SPX or SPY, picked below).",
};

/** What a Models card drawn off the Models tab covers, in plain words (it never follows a board ticker). */
export function scopeWords(scope: ModelsScope, onBoard: boolean): string {
  return `${SCOPE_COVER[scope]}${onBoard ? " It does not follow the board ticker." : ""}`;
}

function ModelsScopeLine({ onBoard, scope }: { onBoard: boolean; scope: ModelsScope }) {
  return <p className="px-1 text-[13px] text-muted-foreground" data-testid="models-card-scope">{scopeWords(scope, onBoard)}</p>;
}
