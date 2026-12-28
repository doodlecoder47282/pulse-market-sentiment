import LevelSetChip from "@/components/levels/LevelSetChip";
import LevelSetChips from "@/components/levels/LevelSetChips";
import { asOfToMs } from "@shared/asOfTime";
import { levelCalcName, levelCalcWord } from "@shared/levelPlainName";
import { deskBoxSets, modelLevelName } from "@shared/modelLevelWords";
import { SlowNote } from "@/components/ui/panel-skeleton";
import { etTimeLabel, etTime } from "@shared/etTime";
import { isMonthlyExpirationDay } from "@shared/opexDay";
import { etDate } from "@shared/exchangeCalendar";
import { PLAYBOOK_LEAN_WORD, releaseLineWithYear } from "@shared/playbookEvents";
import EdgeInfo from "@/components/EdgeInfo";
// Trade Desk — SPX/SPY/VIX intraday charts + pivots + gamma map + squeeze + playbook
// Bloomberg dark aesthetic: near-black background, amber accents, monospace data,
// tight rows. Zero-decorative — every pixel carries information.
//
// HMDI-3 part 5 (docs/HMDI_FRAMEWORK.md section 4): the tab's sections are cards of their own, each registered in the
// one registry (client/src/workspace/registry.tsx) and drawn by the tab's WidgetStack in the order the tab always drew
// them, so each can be moved, hidden, collapsed to its header or put on a Workspace board:
//   desk-close         Into the close: the magnet and the priced band
//   desk-board         the level board: the index's two cases and the nearest levels by ticker
//   desk-playbook      the daily playbook and the squeeze tally            ┐
//   desk-intraday      the S&P 500 and SPY intraday charts with pivots     │ "desk-charts": one More detail section
//   order-flow         signed tick volume (the panel Regime also shows)    │ while they sit together, drawn from the
//   desk-vix           the VIX intraday chart with pivots                  │ desk's one intraday feed
//   desk-gamma         the gamma map and dealer hedge zones (SPY chain)    ┘
//   desk-protocols, desk-level-record, desk-setups                           "desk-rules"
//   desk-odte-map, desk-chart-levels                                         "desk-map"
//   desk-events, desk-regime-ahead, desk-edge, desk-sizer                    "desk-research"
// Each card's own drawing and arithmetic is here (or in its own component) as it was. The reads several cards share are
// in tradedesk/deskData.tsx under the react-query keys they always had; the list of cards, the sections and the Copy
// for AI lines are in lib/deskStack.ts. A card that is hidden, collapsed or inside a closed section is not mounted, so
// it asks for nothing. The desk never places orders: no card here sends anything to a broker.

import { memo, useState, useMemo, useRef, useCallback, type ComponentType, type ReactNode } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import RegimePredictPanel from "@/components/RegimePredictPanel";
import EdgeStatsPanel from "@/components/EdgeStatsPanel";
import { PositionSizer } from "@/components/PositionSizer";
import { RegimeChip } from "@/components/RegimeChip";
import { QuickDetailsFrame, openQuickDetails, useQuickOpen } from "@/components/QuickDetails";
import DeskBoard from "@/components/DeskBoard";
import DeskProtocols from "@/components/DeskProtocols";
import LevelRecordCard from "@/components/LevelRecordCard";
import OdteMapCard from "@/components/OdteMapCard";
import ChartLevelsCard from "@/components/ChartLevelsCard";
import SetupLogCard from "@/components/SetupLogCard";
import EventReplayCard from "@/components/EventReplayCard";
import type { GammaStructure } from "@shared/schema";
import { vixToAtmPct } from "@shared/vol";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { fmt } from "@/lib/format";
import LivenessBadge from "@/components/LivenessBadge";
import DataAgeChip from "@/components/DataAgeChip";
import DataStateChip from "@/components/DataStateChip";
import UnavailablePanel from "@/components/UnavailablePanel";
import { parseUnavailableError } from "@shared/unavailable";
import {
  LineChart, Line, XAxis, YAxis, ReferenceLine, ResponsiveContainer,
  Tooltip as RTooltip, CartesianGrid, Area, AreaChart,
} from "recharts";
import {
  Activity, Target, Zap, Gauge as GaugeIcon, TrendingUp, TrendingDown,
  AlertTriangle, Crosshair, LineChart as LineIcon, ChevronDown, ChevronUp,
  Copy, Check, HelpCircle,
} from "lucide-react";
import {
  Tooltip as UITooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { friendlyError } from "@/lib/friendlyError";
import { useEdition } from "@/lib/useEdition";
import { featureAllowed } from "@shared/edition";

import { livePoll } from "@/lib/pollInterval";
import IntoCloseCard from "@/components/IntoCloseCard";
import WidgetStack, { type StackFrameView } from "@/components/WidgetStack";
import { useWidgetLayout } from "@/components/widgetLayoutStore";
import StackNoticeLine from "@/components/StackNoticeLine";
import { DeskOrderFlowCard } from "@/components/tradedesk/DeskOrderFlow";
import { AiContextButton, useAiCard } from "@/components/AiContext";
import { useStackReveal } from "@/lib/useStackReveal";
import type { PanelProps } from "@/workspace/registry";
import { DESK_CARDS, DESK_SECTIONS, DESK_ZONE_LABEL, DESK_SECTION_KEYS, deskAiCard, deskFeedAi, deskScopeWords, deskSection, deskSectionIdFor, isDeskFeedCard, type DeskCard, type DeskSectionKey } from "@/lib/deskStack";
import { squeezePoints, squeezeSum } from "@shared/squeezePoints";
import {
  DeskSectionCtx, DeskTabProvider, useDeskFeed, useDeskSection, useDeskStack, useDeskTab,
  type GammaMap, type PivotBundle, type PivotSystem, type Playbook, type QuoteSeries, type Squeeze, type TradeDeskPayload,
} from "@/components/tradedesk/deskData";

// -----------------------------------------------------------------------------
// The tab: its cards in the Customize stack
// -----------------------------------------------------------------------------

type CardProps = Partial<PanelProps>;

/**
 * A "More detail" section of the tab, holding its cards while they sit together (docs: the level board is the tab's
 * main view, and everything else is one tap away, in four named sections that start closed and remember the reader's
 * choice). A closed section does not mount its cards' panels, so it makes no requests either. The cards' places stay
 * under it in every mode, so opening Customize never draws a panel again; while customizing, or while one of its cards
 * is collapsed to its header, the body shows so those controls can be reached.
 * The charts section also draws the feed's command bar (Window, Pivots, the feed's read time and state) above its
 * cards while it is open and holds a feed card that is drawn: so a feed card is never drawn without the feed's state
 * (loading, or why it cannot be read) above it, wherever the reader has moved it. The desk feed is observed only by
 * what is mounted, so the board above never waits for it.
 */
function DeskSection({ group, ids, children }: { group: DeskSectionKey; ids: readonly string[]; children: ReactNode }) {
  const tab = useDeskStack()!;
  const { id, label } = deskSection(group, ids, tab.order);
  const s = useQuickOpen(id, true);
  const drawnHere = ids.filter((x) => tab.drawn.has(x));
  const reach = tab.editing || drawnHere.length < ids.length;
  const feed = drawnHere.some(isDeskFeedCard);
  const state = useMemo(() => ({ open: s.open, feed }), [s.open, feed]);
  if (drawnHere.length === 0) {
    return <DeskSectionCtx.Provider value={state}><div className={reach ? "space-y-6" : undefined} hidden={!reach}>{children}</div></DeskSectionCtx.Provider>;
  }
  return (
    <DeskSectionCtx.Provider value={state}>
      <QuickDetailsFrame id={id} label={label} open={s.open} toggle={s.toggle} bodyShown={s.open || reach} bodyClassName={group === "charts" ? "" : "bc-wide-grid"}>
        {group === "charts" ? (
          <div className="space-y-4 bc-wide-grid">
            {s.open && feed && <DeskFeedHead />}
            {children}
          </div>
        ) : children}
      </QuickDetailsFrame>
    </DeskSectionCtx.Provider>
  );
}

const DEFAULTS: string[] = [...DESK_CARDS];
// From 1920 px cards of about one height sit two across inside their section (WidgetStack `wide`, twelve columns;
// screens.css "bc-wide-grid"): the option map beside the chart levels, the edge record beside the sizer (Part W4
// measures each row: the shorter card is at least 60% of the taller). Every other card keeps a row: a chart beside a
// short list, or the 71 px level record beside the setup log, left half the row empty.
const WIDE = { "desk-odte-map": 6, "desk-chart-levels": 6, "desk-edge": 6, "desk-sizer": 6 } as const;
const FRAMES: ReadonlyArray<StackFrameView> = DESK_SECTION_KEYS.map((group): StackFrameView => ({
  id: DESK_SECTIONS[group].id, ids: DESK_SECTIONS[group].cards,
  render: ({ rows }) => <DeskSection group={group} ids={([] as string[]).concat(...rows.map((r) => r.ids))}>{rows.map((r) => r.node)}</DeskSection>,
}));

/** The tab: the cross-tab regime chip, then every card in the Customize stack, then the play maker (personal edition). */
export default function TradeDesk({ onCustomizingChange }: {
  /** The page turns the tab swipe off while customizing. */
  onCustomizingChange?: (on: boolean) => void;
} = {}) {
  const edition = useEdition();
  const { layout, ready, set } = useWidgetLayout("tradedesk", DEFAULTS);
  // The cards drawn now: a read that only a hidden or collapsed card needs is not asked.
  const drawn = useMemo(() => layout.order.filter((id) => !layout.collapsed.includes(id)), [layout]);
  const [editing, setEditing] = useState(false);
  const onEditing = useCallback((on: boolean) => { setEditing(on); onCustomizingChange?.(on); }, [onCustomizingChange]);
  // A link on another tab asked for a card here (the Signals "Trade Desk ladder" link asks for the 0DTE map): a
  // collapsed card is expanded and its section opened, then scrolled to; a hidden one stays hidden and a line says so.
  const notice = useStackReveal("tradedesk", "Trade Desk", layout, ready, set, (id) => { const sec = deskSectionIdFor(layout.order, id); if (sec) openQuickDetails(sec); });

  return (
    <div className="space-y-4">
      <StackNoticeLine tab="tradedesk" notice={notice} />
      {/* Answer first (master list V5): the level board is the tab's main view. Everything else is one tap away, in
          four named sections that start closed and remember the reader's choice. Every section's cards are cards of
          the tab's Customize stack (HMDI-3 part 5). */}
      <DeskTabProvider whole order={layout.order} drawn={drawn} editing={editing}>
        <WidgetStack tab="tradedesk" defaults={DEFAULTS} frames={FRAMES} bare wide={WIDE} spacing="space-y-4"
          lead={<AiContextButton testId="ai-context-copy-tradedesk" className="!min-h-[44px] lg:!min-h-[36px]" />}
          head={<DeskHead />} local={DESK_LOCAL} onEditingChange={onEditing} />
      </DeskTabProvider>

      {/* EOD Play Maker: personal edition only (trade setups are not offered to subscribers). Not a card of the stack:
          it stays mounted so typed values survive, and a registry key cannot depend on the edition. */}
      {edition != null && featureAllowed("eod-trade-setup", edition) && (
        <section>
          <EodPlayMaker />
        </section>
      )}
    </div>
  );
}

/** Cross-tab regime conditioning chip: above the cards, never moved or hidden (every card below is read in its light). */
function DeskHead() {
  return (
    <div className="flex items-center gap-2">
      <RegimeChip origin="tradedesk" />
    </div>
  );
}

/**
 * A Trade Desk card's frame. On the tab: the card as the tab draws it, and nothing while its section is closed.
 * Elsewhere (a Workspace board, another tab's stack): the card with picks of its own, and a plain line that says what
 * it covers; on a board, that it does not follow the board ticker.
 */
function DeskCardShell({ card, onBoard, children }: { card: DeskCard; onBoard: boolean; children: ReactNode }) {
  const tab = useDeskTab();
  const sec = useDeskSection();
  const one = useMemo(() => [card], [card]);
  if (tab?.whole) return sec && !sec.open ? null : <>{children}</>;
  return (
    <DeskTabProvider whole={false} order={one} drawn={one}>
      <div className="space-y-3" data-testid={`desk-card-off-tab-${card}`}>
        <p className="px-1 text-[13px] text-muted-foreground" data-testid="desk-card-scope">{deskScopeWords(card, onBoard)}</p>
        {children}
      </div>
    </DeskTabProvider>
  );
}

/** Into the close (shared/intoClose.ts): the magnet and the priced band from 60 minutes before the close; one quiet line before that. */
export function DeskCloseCard({ size = null }: CardProps) {
  return <DeskCardShell card="desk-close" onBoard={size != null}><IntoCloseCard testId="desk-into-close" /></DeskCardShell>;
}
/** Level board: the bull and bear case for the index and the nearest levels across tickers (server/deskBoard.ts) */
export function DeskBoardCard({ size = null }: CardProps) {
  return <DeskCardShell card="desk-board" onBoard={size != null}><DeskBoard /></DeskCardShell>;
}
/** Protocol book: if-then rules for the index, the conditions met now, a counts-only record, and the level-hit log (server/protocolEngine.ts) */
export function DeskProtocolsCard({ size = null }: CardProps) {
  return <DeskCardShell card="desk-protocols" onBoard={size != null}><DeskProtocols /></DeskCardShell>;
}
/** The level record: what the index did the first time it reached each kind of level (server/levelRecord.ts). */
export function DeskLevelRecordCard({ size = null }: CardProps) {
  return <DeskCardShell card="desk-level-record" onBoard={size != null}><LevelRecordCard /></DeskCardShell>;
}
/** Setup event log: the rule book, why nothing fires now, the log and its graded summary (server/setupEngine.ts) */
export function DeskSetupsCard({ size = null }: CardProps) {
  return <DeskCardShell card="desk-setups" onBoard={size != null}><SetupLogCard /></DeskCardShell>;
}
/** 0DTE map: the day's dealer-gamma plan (shared/odteMap.ts); zones only in the personal edition */
export function DeskOdteMapCard({ size = null }: CardProps) {
  return <DeskCardShell card="desk-odte-map" onBoard={size != null}><OdteMapCard /></DeskCardShell>;
}
/** The reader's own chart levels tagged against the map above (shared/levelConfluence.ts) */
export function DeskChartLevelsCard({ size = null }: CardProps) {
  return <DeskCardShell card="desk-chart-levels" onBoard={size != null}><ChartLevelsCard /></DeskCardShell>;
}
/** Tier-1 releases against the record, and the desk's own chain store (server/researchStore.ts) */
export function DeskEventsCard({ size = null }: CardProps) {
  return <DeskCardShell card="desk-events" onBoard={size != null}><EventReplayCard /></DeskCardShell>;
}
/** The regime read now, and what drives it. */
export function DeskRegimeAheadCard({ size = null }: CardProps) {
  return <DeskCardShell card="desk-regime-ahead" onBoard={size != null}><RegimePredictPanel /></DeskCardShell>;
}
/** Closed-loop edge tracking: rolling hit-rates + threshold tuning suggestions */
export function DeskEdgeCard({ size = null }: CardProps) {
  return <DeskCardShell card="desk-edge" onBoard={size != null}><EdgeStatsPanel /></DeskCardShell>;
}
/** Risk-first sizer + net-EV survival waterfall */
export function DeskSizerCard({ size = null }: CardProps) {
  return <DeskCardShell card="desk-sizer" onBoard={size != null}><PositionSizer /></DeskCardShell>;
}

// -----------------------------------------------------------------------------
// The intraday feed's cards (quotes, pivots, gamma map, squeeze, playbook)
// -----------------------------------------------------------------------------

type FeedSection = "gammaMap" | "squeeze" | "playbook" | "composite";
interface FeedProps { data: TradeDeskPayload; range: "1d" | "5d"; pivotSystem: PivotSystem }
/** Why a part of the feed is missing: its own reason, else the feed's, as the tab always said it. */
const secReasonOf = (data: TradeDeskPayload) => (k: FeedSection) =>
    data?.sections?.[k]?.reason ?? data?.dataStateReason ?? "Schwab did not answer";

/**
 * The feed's state above its cards on the tab: the skeleton while it loads, one card that says why when Schwab cannot
 * answer, and otherwise the command bar. When the feed is 503 or partial, the Schwab sections show the state and
 * reason instead of the whole section collapsing to one error card.
 */
function DeskFeedHead() {
  const tab = useDeskTab()!;
  const { data, isLoading, error } = useDeskFeed(tab.range);
  if (isLoading) return <TradeDeskSkeleton />;
  if (!data) return <DeskFeedUnavailable error={error} />;
  return <DeskCommandBar data={data} />;
}

function DeskFeedUnavailable({ error }: { error: unknown }) {
  const feedErr = parseUnavailableError(error);
  return (
      <Card className="border-rose-500/30" data-testid="trade-desk-unavailable">
        <CardContent className="p-4">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-500">
            <AlertTriangle className="h-4 w-4" /> Trade Desk feed
          </div>
          <UnavailablePanel
            title="Intraday quotes, pivots, gamma map, squeeze and playbook"
            state={feedErr?.dataState ?? "unavailable"}
            reason={feedErr?.reason ?? friendlyError(error, "no response from the server")}
          />
        </CardContent>
      </Card>
  );
}

/** Command bar: the feed's liveness, read time and state, and the Window and Pivots picks every feed card follows. */
function DeskCommandBar({ data }: { data: TradeDeskPayload }) {
  const { range, setRange, pivotSystem, setPivotSystem } = useDeskTab()!;
  return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-500/20 bg-gradient-to-r from-amber-500/5 to-transparent px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Crosshair className="h-4 w-4 text-amber-500" />
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-500">Trade Desk</div>
          <EdgeInfo id="trade-desk" className="h-6 w-6" />
          <Separator orientation="vertical" className="mx-1 h-4" />
          <LivenessBadge feedName="quotes" value={data.quotes.spy?.price ?? null} />
          <div className="font-mono text-[11px] text-muted-foreground">
            {fmt.ts(data.capturedAt)} · {data.interval} bars
          </div>
          {data.dataState && data.dataState !== "ok" ? (
            <DataStateChip state={data.dataState} reason={data.dataStateReason ?? null} source="Schwab" testId="chip-trade-desk-state" />
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ToggleGroup
            label="Window"
            value={range}
            onChange={(v) => setRange(v as "1d" | "5d")}
            options={[{ v: "1d", l: "1D" }, { v: "5d", l: "5D" }]}
          />
          <ToggleGroup
            label="Pivots"
            value={pivotSystem}
            onChange={(v) => setPivotSystem(v as PivotSystem)}
            options={[
              { v: "classic", l: "Classic" },
              { v: "fib", l: "Fib" },
              { v: "cam", l: "Cam" },
            ]}
          />
        </div>
      </div>
  );
}

/**
 * A feed card's body. It observes the desk feed itself (tradedesk/deskData.tsx: one request and one poll for every
 * feed card), so the feed is asked for only while a feed card is mounted. On the tab the section's head says when the
 * feed is loading or cannot be read, and the card draws nothing until there is a reply; off the tab the card says so
 * itself and brings the command bar.
 */
function DeskFeedCard({ card, Body }: { card: DeskCard; Body: ComponentType<FeedProps> }) {
  const tab = useDeskTab()!;
  const { data, isLoading, error } = useDeskFeed(tab.range);
  // The copied text is built once per reply, not on every draw.
  const ai = useMemo(() => (data ? deskFeedAi(card, data, fmt.ts(data.capturedAt)) : deskAiCard(card, isLoading ? "loading" : "unavailable", null)), [card, data, isLoading]);
  useAiCard(ai);
  if (!data) {
    if (tab.whole) return null;
    return isLoading ? <Card><CardContent className="p-4 text-sm text-muted-foreground">Reading the Trade Desk feed…</CardContent></Card> : <DeskFeedUnavailable error={error} />;
  }
  // The bodies are memoised on the reply and the picks: a draw of the stack (Customize, another card's state) or of
  // this wrapper does not draw a chart again.
  const body = <Body data={data} range={tab.range} pivotSystem={tab.pivotSystem} />;
  return tab.whole ? body : <div className="space-y-4"><DeskCommandBar data={data} />{body}</div>;
}

const PlaybookBody = memo(function PlaybookBody({ data }: FeedProps) {
  const secReason = secReasonOf(data);
  return (
      /* Playbook + Squeeze header */
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8">
          {data.playbook ? <PlaybookCard playbook={data.playbook} releaseCalendarNote={(data as any).releaseCalendarNote ?? null} /> : (
            <UnavailablePanel title="Playbook" state="unavailable" reason={secReason("playbook")} testId="unavailable-playbook" />
          )}
        </div>
        <div className="lg:col-span-4">
          {data.squeeze ? <SqueezeDial squeeze={data.squeeze} /> : (
            <UnavailablePanel title="Squeeze" state="unavailable" reason={secReason("squeeze")} testId="unavailable-squeeze" />
          )}
        </div>
      </section>
  );
});
/** The daily playbook (model) and the gamma squeeze tally. */
export function DeskPlaybookCard({ size = null }: CardProps) {
  return <DeskCardShell card="desk-playbook" onBoard={size != null}><DeskFeedCard card="desk-playbook" Body={PlaybookBody} /></DeskCardShell>;
}

const IntradayBody = memo(function IntradayBody({ data, range, pivotSystem }: FeedProps) {
  return (
      /* Intraday charts with pivot overlays */
      <>
        <IntradayChart
          title="S&P 500 Index"
          symbol="^GSPC"
          quote={data.quotes.spx}
          pivots={data.pivots.spx}
          system={pivotSystem}
          accent="amber"
          range={range}
        />
        <IntradayChart
          title="SPDR S&P 500 ETF"
          symbol="SPY"
          quote={data.quotes.spy}
          pivots={data.pivots.spy}
          system={pivotSystem}
          accent="emerald"
          range={range}
        />
      </>
  );
});
/** The S&P 500 and SPY intraday charts with pivot overlays. */
export function DeskIntradayCard({ size = null }: CardProps) {
  return <DeskCardShell card="desk-intraday" onBoard={size != null}><DeskFeedCard card="desk-intraday" Body={IntradayBody} /></DeskCardShell>;
}

const VixBody = memo(function VixBody({ data, range, pivotSystem }: FeedProps) {
  return (
        <IntradayChart
          title="Cboe Volatility Index (Schwab $VIX)"
          symbol="^VIX"
          quote={data.quotes.vix}
          pivots={data.pivots.vix}
          system={pivotSystem}
          accent="rose"
          range={range}
          inverted
        />
  );
});
/** The VIX intraday chart with pivot overlays. */
export function DeskVixCard({ size = null }: CardProps) {
  return <DeskCardShell card="desk-vix" onBoard={size != null}><DeskFeedCard card="desk-vix" Body={VixBody} /></DeskCardShell>;
}

const GammaBody = memo(function GammaBody({ data }: FeedProps) {
  const secReason = secReasonOf(data);
  return (
      /* Gamma Map */
      <section>
        <div className="flex justify-end">
          <DataAgeChip asOfMs={(data as any).gammaAsOf ?? null} stale={(data as any).gammaStale ?? null} maxAgeMs={(data as any).gammaMaxAgeMs ?? null} label="gamma map · Schwab SPY chain" />
        </div>
        {data.gammaMap ? <GammaMapCard gammaMap={data.gammaMap} spot={data.quotes.spy?.price ?? null} readAt={asOfToMs((data as any).gammaAsOf ?? null)} /> : (
          <UnavailablePanel title="Gamma map" state="unavailable" reason={secReason("gammaMap")} testId="unavailable-gamma-map" />
        )}
      </section>
  );
});
/** The gamma map and dealer hedge zones (SPY chain). */
export function DeskGammaCard({ size = null }: CardProps) {
  return <DeskCardShell card="desk-gamma" onBoard={size != null}><DeskFeedCard card="desk-gamma" Body={GammaBody} /></DeskCardShell>;
}

/**
 * The tab's own cards by registry key, for its stack: this module is loaded when the tab is, so the stack draws them at
 * once in place of the registry's lazy copies of the same components (sixteen suspensions on every tab mount).
 */
const DESK_LOCAL: Readonly<Record<string, ComponentType<PanelProps>>> = Object.fromEntries(Object.entries({
  "desk-close": DeskCloseCard, "desk-board": DeskBoardCard,
  "desk-playbook": DeskPlaybookCard, "desk-intraday": DeskIntradayCard, "order-flow": DeskOrderFlowCard, "desk-vix": DeskVixCard, "desk-gamma": DeskGammaCard,
  "desk-protocols": DeskProtocolsCard, "desk-level-record": DeskLevelRecordCard, "desk-setups": DeskSetupsCard,
  "desk-odte-map": DeskOdteMapCard, "desk-chart-levels": DeskChartLevelsCard,
  "desk-events": DeskEventsCard, "desk-regime-ahead": DeskRegimeAheadCard, "desk-edge": DeskEdgeCard, "desk-sizer": DeskSizerCard,
  // Memoised: the stack gives a card the same three props on every draw, so a draw of the stack (Customize, a move,
  // another card's control) does not draw the cards again. Each card follows its own reads and the picks.
} as Record<string, ComponentType<PanelProps>>).map(([k, C]) => [k, memo(C) as unknown as ComponentType<PanelProps>]));

// --- Subcomponents -----------------------------------------------------------

function ToggleGroup({
  label, value, onChange, options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Array<{ v: string; l: string }>;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</span>
      <div className="flex rounded-sm border border-border bg-card/50 p-0.5">
        {options.map((o) => (
          <button
            key={o.v}
            onClick={() => onChange(o.v)}
            data-testid={`toggle-${label.toLowerCase()}-${o.v}`}
            className={
              "min-h-[44px] px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider transition-colors sm:min-h-0 " +
              (value === o.v
                ? "rounded-sm bg-amber-500/20 text-amber-500"
                : "text-muted-foreground hover:text-foreground")
            }
          >
            {o.l}
          </button>
        ))}
      </div>
    </div>
  );
}

// Playbook Card
function PlaybookCard({ playbook, releaseCalendarNote = null }: { playbook: Playbook; releaseCalendarNote?: string | null }) {
  const biasColor =
    playbook.bias === "bullish" ? "text-emerald-500 border-emerald-500/40 bg-emerald-500/10"
    : playbook.bias === "bearish" ? "text-red-500 border-red-500/40 bg-red-500/10"
    : playbook.bias === "volatile" ? "text-amber-500 border-amber-500/40 bg-amber-500/10"
    : "text-muted-foreground border-border bg-muted/30";

  return (
    <Card className="border-amber-500/20" data-testid="card-playbook">
      <CardContent className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex-1 min-w-[260px]">
            <div className="mb-1 flex items-center gap-2">
              <Zap className="h-3.5 w-3.5 text-amber-500" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-500">Daily Playbook (model)</span>
            </div>
            <h2 className="font-mono text-lg font-semibold leading-tight text-foreground" data-testid="text-playbook-headline">
              {playbook.headline}
            </h2>
          </div>
          <div className="flex gap-2">
            <Badge variant="outline" className={`font-mono text-[11px] uppercase ${biasColor}`} data-testid="badge-bias">
              {PLAYBOOK_LEAN_WORD[playbook.bias] ?? playbook.bias}
            </Badge>
            <Badge variant="outline" className="border-border bg-card font-mono text-[11px] uppercase text-muted-foreground">
              {playbook.conviction} conviction
            </Badge>
          </div>
        </div>

        <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground" data-testid="text-playbook-summary">
          {playbook.summary}
        </p>

        {/* Key levels */}
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <LevelColumn title="Resistance" items={playbook.keyLevels.resistance} tone="bear" />
          <LevelColumn title="Support"    items={playbook.keyLevels.support}    tone="bull" />
        </div>

        {/* Scenarios */}
        <div className="mt-4">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-500">Scenarios</div>
          <div className="grid grid-cols-1 gap-2 lg:grid-cols-3">
            {playbook.scenarios.map((s, i) => (
              <div
                key={i}
                className={
                  "rounded-sm border p-2.5 text-[11px] leading-snug " +
                  (s.odds === "primary" ? "border-amber-500/30 bg-amber-500/5"
                    : s.odds === "secondary" ? "border-border bg-card/30"
                    : "border-border/50 bg-card/10 opacity-80")
                }
                data-testid={`scenario-${i}`}
              >
                {/* A long name wraps the weight under it: they used to print over each other at 390 and 1024 px. */}
                <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <div className="min-w-0 font-mono font-semibold text-foreground">{s.name}</div>
                  <Badge variant="outline" className="shrink-0 border-border bg-card font-mono text-[11px] uppercase">
                    {s.odds === "primary" ? "largest weight" : s.odds === "secondary" ? "second weight" : "smallest weight"}
                  </Badge>
                </div>
                <Row k="trigger" v={s.trigger} />
                <Row k="level" v={s.target} />
                <Row k="invalid" v={s.invalidation} />
                {s.levels?.instruction && (
                  <div
                    className={
                      "mt-2 rounded-sm border px-2 py-1.5 font-mono text-[11px] font-semibold tracking-tight " +
                      (s.levels.side === "long"
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                        : s.levels.side === "short"
                        ? "border-red-500/40 bg-red-500/10 text-red-300"
                        : "border-amber-500/40 bg-amber-500/10 text-amber-300")
                    }
                    data-testid={`scenario-levels-${i}`}
                  >
                    <div className="mb-0.5 text-[10px] font-normal uppercase tracking-wider opacity-80">
                      {s.levels.entry == null
                        ? "conditional: no reference level yet"
                        : s.levels.side === "long"
                        ? `if above ${s.levels.entry} (upside levels)`
                        : s.levels.side === "short"
                        ? `if below ${s.levels.entry} (downside levels)`
                        : `around ${s.levels.entry} (either side)`}
                    </div>
                    {s.levels.entry == null
                      ? "levels fill in once the trigger condition is met"
                      : [
                          `ref ${s.levels.entry}`,
                          s.levels.stop != null ? `invalidation ${s.levels.stop}` : null,
                          s.levels.target1 != null ? `L1 ${s.levels.target1}` : null,
                          s.levels.target2 != null ? `L2 ${s.levels.target2}` : null,
                          s.levels.rr1 != null ? `R:R ${s.levels.rr1} (reward/risk multiple)` : null,
                        ].filter(Boolean).join(" · ")}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* The calendar was not read: an empty list is not "nothing scheduled" */}
        {!(playbook.newsPlaybook && playbook.newsPlaybook.length > 0) && releaseCalendarNote && (
          <div className="mt-4 rounded-sm border border-amber-500/30 bg-amber-500/5 p-2.5 text-[11px] leading-snug text-amber-200 3xl:max-w-[66ch]" data-testid="news-playbook-unread">
            {releaseCalendarNote}
          </div>
        )}

        {/* Scheduled releases today, with the option map's two walls as context (descriptive, no reaction, no orders) */}
        {playbook.newsPlaybook && playbook.newsPlaybook.length > 0 && (
          <div className="mt-4" data-testid="news-playbook">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-400">
                Scheduled releases today
              </span>
              <span className="text-[11px] text-muted-foreground">which way a release moves the index is not estimated here</span>
            </div>
            <div className="rounded-sm border border-cyan-500/20 bg-cyan-500/5 p-2.5">
              <ul className="space-y-1">
                {playbook.newsPlaybook.map((np, i) => (
                  <li key={i} className="font-mono text-[11px] font-semibold tracking-wider text-cyan-300" data-testid={`news-playbook-${i}`}>
                    {releaseLineWithYear(np.event, etDate(Date.now()))}
                  </li>
                ))}
              </ul>
              <div className="mt-2 font-mono text-[11px] leading-snug text-muted-foreground 3xl:max-w-[66ch]" data-testid="news-playbook-levels">
                Option-map levels on this read, as context only, not entry or exit prices: {playbook.newsPlaybook[0].callWall}; {playbook.newsPlaybook[0].putWall}.
              </div>
            </div>
          </div>
        )}

        {/* Gameplan */}
        <div className="mt-4">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-500">Gameplan</div>
          <ul className="space-y-1.5">
            {playbook.gameplan.map((g, i) => (
              <li key={i} className="flex gap-2 text-[12px] leading-relaxed text-foreground" data-testid={`gameplan-${i}`}>
                <span className="mt-0.5 font-mono text-amber-500">▸</span>
                <span className="3xl:max-w-[66ch]">{g}</span>
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="mt-0.5 flex gap-1.5">
      {/* In px: 3.5rem is 52 px on a desktop, under the 55 px "TRIGGER" takes, so the label ran into the text. */}
      <span className="w-[60px] flex-shrink-0 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">{k}</span>
      <span className="flex-1 text-foreground/90">{v}</span>
    </div>
  );
}

function LevelColumn({
  title, items, tone,
}: { title: string; items: Array<{ level: number; label: string }>; tone: "bull" | "bear" }) {
  const color = tone === "bear" ? "text-red-400" : "text-emerald-400";
  const arrow = tone === "bear" ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />;
  return (
    <div className="rounded-sm border border-border bg-card/30 p-2.5">
      <div className={`mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider ${color}`}>
        {arrow} {title}
      </div>
      <div className="space-y-0.5">
        {items.slice(0, 6).map((lv, i) => (
          <div key={i} className="flex items-center justify-between font-mono text-[11px]">
            <span className="text-muted-foreground">{lv.label}</span>
            <span className={`tabular-nums ${color}`}>{lv.level.toFixed(2)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Squeeze Dial
function SqueezeDial({ squeeze }: { squeeze: Squeeze }) {
  // Map score -100..+100 to angle -90..+90 (semi-circle).
  const angle = Math.max(-100, Math.min(100, squeeze.score)) * 0.9; // degrees
  const color =
    squeeze.direction === "up" && Math.abs(squeeze.score) > 40 ? "text-emerald-500"
    : squeeze.direction === "down" && Math.abs(squeeze.score) > 40 ? "text-red-500"
    : "text-amber-500";

  return (
    <Card className="h-full border-amber-500/20" data-testid="card-squeeze">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <GaugeIcon className="h-4 w-4 text-amber-500" />
          Gamma Squeeze Indicator
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="relative mx-auto h-[130px] w-full max-w-[240px]">
          {/* semi-circle gauge */}
          <svg viewBox="0 0 200 110" className="h-full w-full">
            {/* gradient arc */}
            <defs>
              <linearGradient id="sq-gradient" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#ef4444" />
                <stop offset="50%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#10b981" />
              </linearGradient>
            </defs>
            <path
              d="M 15 100 A 85 85 0 0 1 185 100"
              fill="none"
              stroke="url(#sq-gradient)"
              strokeWidth="10"
              opacity="0.35"
            />
            <path
              d="M 15 100 A 85 85 0 0 1 185 100"
              fill="none"
              stroke="url(#sq-gradient)"
              strokeWidth="2"
            />
            {/* tick marks */}
            {[-90, -60, -30, 0, 30, 60, 90].map((a, i) => {
              const rad = (a - 90) * (Math.PI / 180);
              const x1 = 100 + 85 * Math.cos(rad);
              const y1 = 100 + 85 * Math.sin(rad);
              const x2 = 100 + 78 * Math.cos(rad);
              const y2 = 100 + 78 * Math.sin(rad);
              return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth="1" className="text-muted-foreground" />;
            })}
            {/* needle */}
            <g transform={`rotate(${angle} 100 100)`}>
              <line x1="100" y1="100" x2="100" y2="25" stroke="currentColor" strokeWidth="2.5" className={color} strokeLinecap="round" />
              <circle cx="100" cy="100" r="5" fill="currentColor" className={color} />
            </g>
          </svg>
          {/* label placeholder below semi-circle; no labels in SVG to keep it clean */}
        </div>

        <div className="mt-1 text-center">
          <div className={`font-mono text-2xl font-bold tabular-nums ${color}`} data-testid="text-squeeze-score">
            {squeeze.score > 0 ? "+" : ""}{squeeze.score}
          </div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            {squeeze.label}
          </div>
          {/* The note is the Details control, so the closed card is no taller than before (scan part W7). */}
          <details className="mt-0.5 font-mono text-[11px] text-amber-500" data-testid="squeeze-conditions">
            <summary className="cursor-pointer list-none max-lg:-my-[14px] max-lg:py-[14px] [&::-webkit-details-marker]:hidden">
              hand-set tally, not odds, not graded · Details: every point counted
            </summary>
            {squeeze.conditions && squeeze.conditions.length > 0 ? (
              <div className="mt-2 text-left font-sans text-muted-foreground">
                <ul className="space-y-0.5">
                  {squeeze.conditions.map((c, i) => (
                    <li key={i} className="flex gap-2 leading-snug">
                      <span className="w-14 shrink-0 font-mono tabular-nums">{squeezePoints(c)}</span>
                      <span>{c.text}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1">{squeezeSum(squeeze.conditions, squeeze.score)}</p>
                {squeeze.timeHorizon && <p className="mt-1" data-testid="squeeze-horizon">Hand-set span for this many points: {squeeze.timeHorizon}. Nobody has measured it.</p>}
              </div>
            ) : <p className="mt-2 text-left font-sans text-muted-foreground">No condition counted on this read.</p>}
          </details>
        </div>

        <div className="mt-3 space-y-2">
          {squeeze.triggers.length > 0 && (
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-500">Triggers</div>
              <ul className="space-y-0.5">
                {squeeze.triggers.slice(0, 4).map((t, i) => (
                  <li key={i} className="flex gap-1.5 text-[11px] leading-snug text-foreground/80">
                    <span className="text-emerald-500">+</span>
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {squeeze.riskFactors.length > 0 && (
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-red-400">Risk</div>
              <ul className="space-y-0.5">
                {squeeze.riskFactors.slice(0, 3).map((t, i) => (
                  <li key={i} className="flex gap-1.5 text-[11px] leading-snug text-foreground/80">
                    <span className="text-red-400">−</span>
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// -----------------------------------------------------------------------------
// Intraday chart with pivot overlays
// -----------------------------------------------------------------------------

type AccentKey = "amber" | "emerald" | "rose";
const ACCENTS: Record<AccentKey, { stroke: string; fill: string; cls: string }> = {
  amber:   { stroke: "#f59e0b", fill: "rgba(245,158,11,0.08)", cls: "text-amber-500" },
  emerald: { stroke: "#10b981", fill: "rgba(16,185,129,0.08)", cls: "text-emerald-500" },
  rose:    { stroke: "#fb7185", fill: "rgba(251,113,133,0.08)", cls: "text-rose-400" },
};

function IntradayChart({
  title, symbol, quote, pivots, system, accent, range, inverted,
}: {
  title: string;
  symbol: string;
  quote: QuoteSeries | null;
  pivots: PivotBundle | null;
  system: PivotSystem;
  accent: AccentKey;
  range: "1d" | "5d";
  inverted?: boolean;
}) {
  const a = ACCENTS[accent];
  const bars = quote?.bars ?? [];

  const chartData = useMemo(() => {
    return bars
      .filter((b) => b.c != null)
      .map((b) => ({
        t: b.t,
        price: b.c,
        high: b.h,
        low: b.l,
        label: etTime(b.t * 1000),
      }));
  }, [bars]);

  // Collect pivot levels per system
  type LvlLine = { name: string; value: number; color: string; dash: string; intensity: number; showLabel?: boolean };
  const lines: LvlLine[] = useMemo(() => {
    if (!pivots) return [];
    const out: LvlLine[] = [];
    const classicColor = "#60a5fa";  // blue-400
    const fibColor = "#a78bfa";      // violet-400
    const camColor = "#f59e0b";      // amber-500

    if (system === "classic" || system === "all") {
      const p = pivots.classic;
      out.push(
        { name: "PP", value: p.pp, color: classicColor, dash: "3 3", intensity: 0.9 },
        { name: "R1", value: p.r1, color: classicColor, dash: "3 3", intensity: 0.6 },
        { name: "R2", value: p.r2, color: classicColor, dash: "3 3", intensity: 0.45 },
        { name: "R3", value: p.r3, color: classicColor, dash: "3 3", intensity: 0.3 },
        { name: "S1", value: p.s1, color: classicColor, dash: "3 3", intensity: 0.6 },
        { name: "S2", value: p.s2, color: classicColor, dash: "3 3", intensity: 0.45 },
        { name: "S3", value: p.s3, color: classicColor, dash: "3 3", intensity: 0.3 },
      );
    }
    if (system === "fib" || system === "all") {
      const p = pivots.fibonacci;
      out.push(
        { name: "F-R1", value: p.r1, color: fibColor, dash: "2 4", intensity: 0.6 },
        { name: "F-R2", value: p.r2, color: fibColor, dash: "2 4", intensity: 0.5 },
        { name: "F-R3", value: p.r3, color: fibColor, dash: "2 4", intensity: 0.35 },
        { name: "F-S1", value: p.s1, color: fibColor, dash: "2 4", intensity: 0.6 },
        { name: "F-S2", value: p.s2, color: fibColor, dash: "2 4", intensity: 0.5 },
        { name: "F-S3", value: p.s3, color: fibColor, dash: "2 4", intensity: 0.35 },
      );
    }
    if (system === "cam" || system === "all") {
      const p = pivots.camarilla;
      out.push(
        { name: "H3", value: p.h3, color: camColor, dash: "1 0", intensity: 0.85 },
        { name: "H4", value: p.h4, color: camColor, dash: "1 0", intensity: 1.0 },
        { name: "H5", value: p.h5, color: camColor, dash: "4 2", intensity: 0.5 },
        { name: "L3", value: p.l3, color: camColor, dash: "1 0", intensity: 0.85 },
        { name: "L4", value: p.l4, color: camColor, dash: "1 0", intensity: 1.0 },
        { name: "L5", value: p.l5, color: camColor, dash: "4 2", intensity: 0.5 },
      );
    }
    // Label collision avoidance: sort by value, then walk once and hide labels
    // that would stack within ~1.4% of the chart's price range. Priority: keep
    // higher-intensity labels; suppress neighbours. This stops the right-edge
    // label mush when Classic+Fib+Cam are all overlaid.
    if (out.length > 0 && chartData.length > 0) {
      const prices = chartData.map((c) => c.price as number);
      const range = Math.max(...prices) - Math.min(...prices);
      // Minimum spacing between labels, in price units. ~1.4% of range keeps
      // the label list short on tight intraday charts.
      const minGap = Math.max(range * 0.025, range * 0.014);
      const sorted = [...out].sort((a, b) => b.value - a.value); // top-down
      let lastShownValue: number | null = null;
      for (const lv of sorted) {
        if (lastShownValue == null || Math.abs(lv.value - lastShownValue) >= minGap) {
          lv.showLabel = true;
          lastShownValue = lv.value;
        } else {
          lv.showLabel = false;
        }
      }
    }
    return out;
  }, [pivots, system, chartData]);
  const prevNearLabel = useMemo(() => {
    const prev = quote?.prevClose;
    if (prev == null || chartData.length === 0) return false;
    const prices = chartData.map((c) => c.price as number);
    const range = Math.max(...prices, ...lines.map((l) => l.value), prev) - Math.min(...prices, ...lines.map((l) => l.value), prev);
    return lines.some((l) => l.showLabel && Math.abs(l.value - prev) < range * 0.06);
  }, [lines, quote?.prevClose, chartData]);

  // Chart y-domain: include price + visible pivot levels
  const yDomain = useMemo<[number, number] | undefined>(() => {
    if (!chartData.length) return undefined;
    const prices = chartData.map((c) => c.price as number);
    let min = Math.min(...prices);
    let max = Math.max(...prices);
    // include pivots only if they're within 3% of price (keep chart readable)
    const mid = (min + max) / 2;
    for (const lv of lines) {
      if (Math.abs(lv.value - mid) / mid < 0.035) {
        min = Math.min(min, lv.value);
        max = Math.max(max, lv.value);
      }
    }
    const pad = (max - min) * 0.08;
    return [min - pad, max + pad];
  }, [chartData, lines]);

  // A missing change is shown as "—" in neutral tone, never as +0.00%.
  const chg = quote?.changePct != null && Number.isFinite(quote.changePct) ? quote.changePct : null;
  // Flip semantics for VIX (negative changePct is "green" for the market)
  const chgTone = chg == null ? "text-muted-foreground" : inverted
    ? (chg > 0 ? "text-red-500" : chg < 0 ? "text-emerald-500" : "text-muted-foreground")
    : (chg > 0 ? "text-emerald-500" : chg < 0 ? "text-red-500" : "text-muted-foreground");

  return (
    <Card data-testid={`chart-${symbol}`}>
      <CardContent className="p-4">
        {/* Header row */}
        <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-baseline gap-2">
              <span className={`font-mono text-[11px] font-semibold uppercase tracking-[0.18em] ${a.cls}`}>{symbol}</span>
              <span className="text-[11px] text-muted-foreground">{title}</span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-3">
              <span className="font-mono text-2xl font-bold tabular-nums text-foreground" data-testid={`price-${symbol}`}>
                {quote?.price != null ? quote.price.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 }) : "—"}
              </span>
              <span className={`font-mono text-xs tabular-nums ${chgTone}`}>
                {quote?.change != null ? `${quote.change >= 0 ? "+" : ""}${quote.change.toFixed(2)}` : "—"}
                {" "}({fmt.pct(chg, 2)})
              </span>
            </div>
          </div>

          {/* Session stats + pivot quick ref */}
          <div className="flex flex-wrap items-end gap-3 text-[11px] uppercase tracking-wider text-muted-foreground">
            <MiniStat label="Open" value={quote?.sessionOpen} />
            <MiniStat label="High" value={quote?.sessionHigh} tone="emerald" />
            <MiniStat label="Low"  value={quote?.sessionLow}  tone="red" />
            <MiniStat label="Prev" value={quote?.prevClose} />
            {pivots && (
              <MiniStat label="PP" value={pivots.classic.pp} tone="amber" />
            )}
          </div>
        </div>

        {/* The chart and its pivot table: one under the other, and from 1920 px side by side, the table at the width
            its columns need (the chart takes the rest). */}
        <div className="wide:grid wide:grid-cols-[minmax(0,1fr)_auto] wide:items-start wide:gap-5" data-testid={`pivot-chart-row-${symbol}`}>
        {/* Chart */}
        {chartData.length === 0 ? (
          <div className="flex h-[220px] items-center justify-center rounded-sm border border-dashed border-border text-xs text-muted-foreground">
            No bars returned for this range.
          </div>
        ) : (
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 5, right: 60, left: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id={`grad-${symbol}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={a.stroke} stopOpacity={0.25} />
                    <stop offset="100%" stopColor={a.stroke} stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 6" stroke="hsl(var(--border))" strokeOpacity={0.25} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10, fontFamily: "var(--font-mono)" }}
                  stroke="hsl(var(--border))"
                  minTickGap={40}
                  interval={range === "5d" ? 50 : 30}
                />
                <YAxis
                  orientation="right"
                  domain={yDomain as any}
                  tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10, fontFamily: "var(--font-mono)" }}
                  stroke="hsl(var(--border))"
                  width={55}
                  tickFormatter={(v) => v.toFixed(symbol === "^VIX" ? 2 : 1)}
                />
                <RTooltip
                  contentStyle={{
                    background: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 4,
                    fontSize: 11,
                    fontFamily: "var(--font-mono)",
                  }}
                  labelStyle={{ color: "hsl(var(--muted-foreground))" }}
                  formatter={(v: any) => [typeof v === "number" ? v.toFixed(2) : v, "Price"]}
                />
                <Area
                  type="monotone"
                  dataKey="price"
                  stroke={a.stroke}
                  strokeWidth={1.5}
                  fill={`url(#grad-${symbol})`}
                  isAnimationActive={false}
                  dot={false}
                />
                {/* Pivot overlays — labels are "NAME PRICE" (e.g. "PP 7083.83")
                    so the user never has to eyeball the Y-axis to decode which
                    dashed line is which. Collision suppression hides labels that
                    would stack; the side-panel list has every level regardless. */}
                {lines.map((lv, i) => {
                  const priceStr = lv.value.toFixed(symbol === "^VIX" ? 2 : 2);
                  return (
                    <ReferenceLine
                      key={i}
                      y={lv.value}
                      stroke={lv.color}
                      strokeOpacity={lv.intensity}
                      strokeDasharray={lv.dash}
                      label={lv.showLabel ? {
                        value: `${lv.name} ${priceStr}`,
                        position: "insideLeft",
                        fill: lv.color,
                        fillOpacity: Math.min(1, lv.intensity + 0.3),
                        fontSize: 10,
                        fontWeight: 600,
                        fontFamily: "var(--font-mono)",
                        offset: 6,
                      } : undefined}
                    />
                  );
                })}
                {/* prev close reference */}
                {quote?.prevClose != null && (
                  <ReferenceLine
                    y={quote.prevClose}
                    stroke="hsl(var(--muted-foreground))"
                    strokeDasharray="5 5"
                    strokeOpacity={0.5}
                    label={{
                      value: `Prev ${quote.prevClose.toFixed(2)}`,
                      // Beside a labelled pivot (the pivot point is often within a point or two of the
                      // previous close) the two labels printed over each other: this one moves to the right edge.
                      position: prevNearLabel ? "insideTopRight" : "insideTopLeft",
                      fill: "hsl(var(--muted-foreground))",
                      fontSize: 10,
                      fontFamily: "var(--font-mono)",
                    }}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Full pivot table — every level with its price, color-coded by
            system. This is the authoritative reference; the chart labels
            are just a convenience. */}
        {pivots && <PivotTable pivots={pivots} system={system} spot={quote?.price ?? null} symbol={symbol} />}
        </div>

        {/* Legend + prior OHLC */}
        {pivots && (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-muted-foreground">
            {(system === "classic" || system === "all") && (
              <span><span className="inline-block h-0.5 w-3 bg-blue-400 align-middle" /> Classic</span>
            )}
            {(system === "fib" || system === "all") && (
              <span><span className="inline-block h-0.5 w-3 bg-violet-400 align-middle" /> Fibonacci</span>
            )}
            {(system === "cam" || system === "all") && (
              <span><span className="inline-block h-0.5 w-3 bg-amber-500 align-middle" /> Camarilla</span>
            )}
            <span className="ml-auto">Prior: O {pivots.priorOhlc.o.toFixed(2)} H {pivots.priorOhlc.h.toFixed(2)} L {pivots.priorOhlc.l.toFixed(2)} C {pivots.priorOhlc.c.toFixed(2)}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function MiniStat({ label, value, tone = "neutral" }: { label: string; value: number | null | undefined; tone?: "amber" | "emerald" | "red" | "neutral" }) {
  const cls =
    tone === "amber" ? "text-amber-500"
    : tone === "emerald" ? "text-emerald-500"
    : tone === "red" ? "text-red-500"
    : "text-foreground";
  return (
    <div className="flex flex-col items-end">
      <span>{label}</span>
      <span className={`font-mono text-[11px] tabular-nums ${cls}`}>
        {value != null && isFinite(value) ? value.toFixed(2) : "—"}
      </span>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Gamma Map — per-strike GEX ladder + zero-gamma + hedge zones
// -----------------------------------------------------------------------------

// Gamma Profile Curve — Perfiliev-style hypothetical-spot vs. total-gamma chart
function GammaProfileCurve({
  profile, spot, zeroGamma,
}: {
  profile: { spot: number; gex: number }[];
  spot: number | null;
  zeroGamma: number | null;
}) {
  const data = useMemo(
    () => profile.map((p) => ({ spot: p.spot, gexBn: p.gex / 1e9 })),
    [profile],
  );
  if (!data.length) return null;
  const maxAbs = Math.max(...data.map((d) => Math.abs(d.gexBn)));

  return (
    <div className="mb-4 rounded-sm border border-border bg-card/30 p-3">
      <div className="mb-2 flex items-baseline justify-between">
        <div className="flex items-center gap-2">
          <LineIcon className="h-3.5 w-3.5 text-amber-500" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-500">
            Gamma Profile · total γ vs. hypothetical spot
          </span>
        </div>
        <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
          Perfiliev · 60 levels · 0.9 · S → 1.1 · S
        </span>
      </div>
      <div className="h-[180px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="gex-pos" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity={0.4} />
                <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="gex-neg" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor="#ef4444" stopOpacity={0.4} />
                <stop offset="100%" stopColor="#ef4444" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 6" stroke="hsl(var(--border))" strokeOpacity={0.25} vertical={false} />
            <XAxis
              dataKey="spot"
              type="number"
              domain={["dataMin", "dataMax"]}
              tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10, fontFamily: "var(--font-mono)" }}
              stroke="hsl(var(--border))"
              tickFormatter={(v) => v.toFixed(0)}
              minTickGap={50}
            />
            <YAxis
              orientation="right"
              domain={[-maxAbs * 1.08, maxAbs * 1.08]}
              tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10, fontFamily: "var(--font-mono)" }}
              stroke="hsl(var(--border))"
              width={44}
              tickFormatter={(v) => (v >= 0 ? "+" : "") + v.toFixed(1) + "B"}
            />
            <RTooltip
              contentStyle={{
                background: "hsl(var(--card))",
                border: "1px solid hsl(var(--border))",
                borderRadius: 4,
                fontSize: 11,
                fontFamily: "var(--font-mono)",
              }}
              labelFormatter={(v: any) => `Spot ${Number(v).toFixed(2)}`}
              formatter={(v: any) => [
                (v >= 0 ? "+$" : "−$") + Math.abs(Number(v)).toFixed(2) + "B / 1%",
                "Net GEX",
              ]}
            />
            <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" strokeDasharray="4 4" strokeOpacity={0.5} />
            {/* Two areas: positive in green, negative in red. Recharts doesn't split a single
                area by sign natively, so we render two series: one clipped to >=0, one to <=0. */}
            <Area
              type="monotone"
              dataKey={(d: any) => Math.max(0, d.gexBn)}
              stroke="#10b981"
              strokeWidth={1.5}
              fill="url(#gex-pos)"
              isAnimationActive={false}
              dot={false}
              name="+γ"
            />
            <Area
              type="monotone"
              dataKey={(d: any) => Math.min(0, d.gexBn)}
              stroke="#ef4444"
              strokeWidth={1.5}
              fill="url(#gex-neg)"
              isAnimationActive={false}
              dot={false}
              name="−γ"
            />
            {zeroGamma != null && (
              <ReferenceLine
                x={zeroGamma}
                stroke="#f59e0b"
                strokeWidth={1.5}
                strokeDasharray="4 2"
                label={{
                  value: `${levelCalcName("net-zero")} ${zeroGamma.toFixed(2)}`,
                  position: "insideTopRight",
                  fill: "#f59e0b",
                  fontSize: 10,
                  fontFamily: "var(--font-mono)",
                }}
              />
            )}
            {spot != null && (
              <ReferenceLine
                x={spot}
                stroke="hsl(var(--foreground))"
                strokeWidth={1}
                strokeOpacity={0.6}
                label={{
                  value: `Spot ${spot.toFixed(2)}`,
                  position: "insideBottomRight",
                  fill: "hsl(var(--muted-foreground))",
                  fontSize: 10,
                  fontFamily: "var(--font-mono)",
                }}
              />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] font-mono text-muted-foreground">
        <span><span className="inline-block h-1.5 w-3 bg-emerald-500/60 align-middle" /> Positive γ (dealers dampen)</span>
        <span><span className="inline-block h-1.5 w-3 bg-red-500/60 align-middle" /> Negative γ (dealers amplify)</span>
        <span><span className="inline-block h-0.5 w-3 bg-amber-500 align-middle" /> {levelCalcName("net-zero")}</span>
      </div>
    </div>
  );
}

function GammaMapCard({ gammaMap, spot, readAt }: { gammaMap: GammaMap; spot: number | null; /** When the SPY chain behind the zones was read. */ readAt?: number | null }) {
  // We show hedge zones as horizontal strikes with bars.
  const zones = gammaMap.hedgeZones.slice().sort((a, b) => b.strike - a.strike);
  const maxAbs = Math.max(1, ...zones.map((z) => Math.abs(z.gex))); // for bar scale

  // The labels are shared with the card's Copy for AI lines (lib/deskStack.ts), so the copied row says what is drawn.
  const zoneLabel = DESK_ZONE_LABEL;
  const zoneColor: Record<string, string> = {
    "call-wall": "text-red-400",
    "put-wall": "text-emerald-400",
    "secondary-resistance": "text-red-300",
    "secondary-support": "text-emerald-300",
    "local-extreme": "text-amber-500",
  };

  const regimeColor =
    gammaMap.regime === "positive" ? "text-emerald-500 border-emerald-500/30 bg-emerald-500/5"
    : gammaMap.regime === "negative" ? "text-red-500 border-red-500/30 bg-red-500/5"
    : "text-amber-500 border-amber-500/30 bg-amber-500/5";

  return (
    <Card data-testid="card-gamma-map">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <Activity className="h-4 w-4 text-amber-500" />
          Gamma Map & Dealer Hedge Zones (SPY)
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="mb-3" data-testid="gamma-map-set"><LevelSetChip set="month45" from="SPY" takenAtMs={readAt ?? null} testId="gamma-map-set-chip" /></div>
        {/* Status row */}
        <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
          <GammaTile label="Regime" valueClass={`border ${regimeColor} rounded-sm`} value={
            <span className="px-1.5 py-0.5 font-mono text-[11px] uppercase">
              {gammaMap.regime === "positive" ? "Positive γ" : gammaMap.regime === "negative" ? "Negative γ" : "Near Flip"}
            </span>
          }/>
          <GammaTile label="Net GEX" unit="$ per 1%" value={
            <span className={`font-mono text-sm ${gammaMap.netGex >= 0 ? "text-emerald-500" : "text-red-500"}`}>
              {fmt.bn(gammaMap.netGex)}
            </span>
          }/>
          <GammaTile label={levelCalcName("net-zero")} unit="SPY $" value={
            <span className="font-mono text-sm text-amber-500">
              {gammaMap.zeroGamma != null ? gammaMap.zeroGamma.toFixed(2) : "—"}
            </span>
          }/>
          <GammaTile label="Price to turning point" unit="% of spot" value={
            <span className={`font-mono text-sm ${
              gammaMap.distanceToFlip == null ? "text-muted-foreground"
              : gammaMap.distanceToFlip >= 0 ? "text-emerald-500" : "text-red-500"
            }`}>
              {gammaMap.distanceToFlipPct != null ? fmt.pct(gammaMap.distanceToFlipPct, 2) : "—"}
            </span>
          }/>
        </div>
        {/* From 1920 px the three notes sit across the card, one column each, under the four tiles they explain (they ran
            as one thin column at the card's left with the rest of the card empty). */}
        <div className="wide:mb-4 wide:grid wide:grid-cols-3 wide:items-start wide:gap-4 wide:[&>p]:mb-0" data-testid="gamma-notes">
        <p className="mb-2 font-mono text-[11px] text-muted-foreground" data-testid="text-gamma-tile-units">
          Tiles are in SPY dollars ($ per 1% move); the 0DTE map above is in $SPX points.
        </p>

        {gammaMap.flipInputs?.label && (
          <p className="mb-2 font-mono text-[11px] text-muted-foreground" data-testid="text-gamma-flip-inputs">
            Turning point inputs: {gammaMap.flipInputs.label}. Heatseeker's turning point uses one expiry, so the two can differ.
          </p>
        )}

        {/* Narrative */}
        <p className="mb-4 rounded-sm border border-border bg-card/30 p-3 text-[11.5px] leading-relaxed text-muted-foreground 3xl:!max-w-[66ch]" data-testid="text-gamma-narrative">
          {gammaMap.narrative}
        </p>
        </div>

        {/* Gamma Profile Curve (Perfiliev-style) */}
        {gammaMap.gammaProfile && gammaMap.gammaProfile.length > 0 && (
          <GammaProfileCurve
            profile={gammaMap.gammaProfile}
            spot={spot}
            zeroGamma={gammaMap.zeroGamma}
          />
        )}

        {/* GEX Crossover Strike (legacy — smaller, for reference). The row wraps: at 320 px the name, the strike and
            the note on one line squeezed the name to 68 px over four lines (phone sweep); now the note takes its own line. */}
        {gammaMap.gexCrossoverStrike != null && (
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-sm border border-border/50 bg-card/20 px-3 py-1.5 text-[11px] font-mono text-muted-foreground">
            <span className="uppercase tracking-wider">GEX Crossover Strike (legacy)</span>
            <span className="tabular-nums text-foreground/70">{gammaMap.gexCrossoverStrike.toFixed(2)}</span>
            <span className="text-[11px] normal-case tracking-normal text-muted-foreground/80">
              strike where cumulative per-strike GEX flips · centroid of positioning
            </span>
          </div>
        )}

        {/* Ladder */}
        <div className="rounded-sm border border-border hscroll-contain 3xl:max-w-5xl wide:mx-auto">
          <div className="border-b border-border/40 px-3 py-1 text-[11px] text-muted-foreground sm:hidden" data-testid="gamma-ladder-swipe-hint">
            swipe sideways for more columns
          </div>
          <div className="min-w-[420px]">
          <div className="grid grid-cols-[70px_1fr_90px_80px] gap-2 border-b border-border bg-card/30 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <span>Strike</span>
            <span>GEX exposure</span>
            <span className="text-right">Zone</span>
            <span className="text-right">Dist</span>
          </div>
          <div className="divide-y divide-border/40">
            {zones.map((z, i) => {
              const barWidth = Math.min(100, (Math.abs(z.gex) / maxAbs) * 100);
              const isCall = z.gex >= 0;
              const spotUsable = spot != null && Number.isFinite(spot) && spot > 0;
              const distPct = spotUsable ? ((z.strike - spot!) / spot!) * 100 : 0;
              const isSpotRow = spotUsable && Math.abs(distPct) < 0.05;
              return (
                <div
                  key={i}
                  className={
                    "grid grid-cols-[70px_1fr_90px_80px] items-center gap-2 px-3 py-1.5 text-[11px] " +
                    (isSpotRow ? "bg-amber-500/10" : "")
                  }
                  data-testid={`gamma-row-${z.strike}`}
                >
                  <span className="font-mono tabular-nums text-foreground">{z.strike.toFixed(0)}</span>
                  <div className="flex h-4 w-full items-center">
                    {/* Center axis */}
                    <div className="relative h-full w-full">
                      <div className="absolute left-1/2 top-0 h-full w-px bg-border" />
                      {/* bar */}
                      {isCall ? (
                        <div
                          className="absolute left-1/2 top-0.5 h-3 rounded-sm bg-red-400/60"
                          style={{ width: `${barWidth / 2}%` }}
                        />
                      ) : (
                        <div
                          className="absolute top-0.5 h-3 rounded-sm bg-emerald-400/60"
                          style={{ width: `${barWidth / 2}%`, right: "50%" }}
                        />
                      )}
                    </div>
                  </div>
                  <span className={`text-right font-mono text-[11px] uppercase ${zoneColor[z.zone] ?? "text-muted-foreground"}`}>
                    {zoneLabel[z.zone] ?? z.zone}
                  </span>
                  <span className={`text-right font-mono tabular-nums text-[11px] ${
                    !spotUsable ? "text-muted-foreground" : distPct >= 0 ? "text-red-400/80" : "text-emerald-400/80"
                  }`}>
                    {!spotUsable ? "—" : `${distPct >= 0 ? "+" : ""}${distPct.toFixed(2)}%`}
                  </span>
                </div>
              );
            })}
            {/* spot marker row, or offline note when spot is unavailable */}
            {spot != null && Number.isFinite(spot) && spot > 0 ? (
              <div className="border-t border-amber-500/30 bg-amber-500/5 px-3 py-1 text-center font-mono text-[11px] uppercase tracking-wider text-amber-500">
                ● Spot {spot.toFixed(2)}
              </div>
            ) : (
              <div className="border-t border-border/40 px-3 py-1 text-center font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                spot unavailable — Schwab down, distances hidden
              </div>
            )}
          </div>
          </div>
        </div>

        <div className="mt-2 text-[11px] leading-snug text-muted-foreground 3xl:max-w-[66ch]">
          Red bars (right) = call-side hedging pressure (resistance: dealer hedging leans against a rise).
          Green bars (left) = put-side (support: dealer hedging leans against a fall). The turning point is where net dealer hedging changes sign.
          Zone codes: RES = secondary resistance, SUP = secondary support, EXT = local extreme (largest exposure between the walls).
        </div>
      </CardContent>
    </Card>
  );
}

const GAMMA_TILE_TOOLTIPS: Record<string, string> = {
  "Net GEX": "Net Gamma Exposure: total dealer gamma in dollars per 1% move (SPY chain). Positive = mean-reversion regime; negative = trend/breakout regime.",
  [levelCalcName("net-zero")]: "Price where dealer net gamma crosses zero. Below this = negative gamma (moves amplify); above = positive gamma (moves dampen).",
  "Price to turning point": "Distance from the current price to the turning point. Smaller = closer to regime change.",
  "Regime": "Gamma regime based on current dealer positioning. Positive γ = stabilizing, mean-reversion. Negative γ = amplifying, trend-following.",
};

function GammaTile({ label, value, valueClass, unit }: { label: string; value: React.ReactNode; valueClass?: string; unit?: string }) {
  const tip = GAMMA_TILE_TOOLTIPS[label];
  return (
    <div className="rounded-sm border border-border bg-card/30 px-3 py-2">
      <div className="flex items-center gap-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
        {unit && <span className="ml-1 font-normal normal-case tracking-normal text-muted-foreground/80">({unit})</span>}
        {tip && (
          <UITooltip>
            <TooltipTrigger asChild>
              <HelpCircle className="h-2 w-2 text-muted-foreground cursor-help" />
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-xs text-xs">{tip}</TooltipContent>
          </UITooltip>
        )}
      </div>
      <div className={`mt-0.5 ${valueClass ?? ""}`}>{value}</div>
    </div>
  );
}

// --- Pivot Table -------------------------------------------------------------
// Full reference table: every pivot level with its price, grouped by system.
// Highlights the level closest to current spot (emerald) so traders can
// immediately see what's in play.

function PivotTable({
  pivots,
  system,
  spot,
  symbol,
}: {
  pivots: PivotBundle;
  system: PivotSystem;
  spot: number | null;
  symbol: string;
}) {
  // Build flat arrays of {name, price} per system
  const classicRows = [
    { name: "R3", price: pivots.classic.r3 },
    { name: "R2", price: pivots.classic.r2 },
    { name: "R1", price: pivots.classic.r1 },
    { name: "PP", price: pivots.classic.pp },
    { name: "S1", price: pivots.classic.s1 },
    { name: "S2", price: pivots.classic.s2 },
    { name: "S3", price: pivots.classic.s3 },
  ];
  const fibRows = [
    { name: "F-R3", price: pivots.fibonacci.r3 },
    { name: "F-R2", price: pivots.fibonacci.r2 },
    { name: "F-R1", price: pivots.fibonacci.r1 },
    { name: "F-PP", price: pivots.fibonacci.pp },
    { name: "F-S1", price: pivots.fibonacci.s1 },
    { name: "F-S2", price: pivots.fibonacci.s2 },
    { name: "F-S3", price: pivots.fibonacci.s3 },
  ];
  const camRows = [
    { name: "H4", price: pivots.camarilla.h4 },
    { name: "H3", price: pivots.camarilla.h3 },
    { name: "H2", price: pivots.camarilla.h2 },
    { name: "H1", price: pivots.camarilla.h1 },
    { name: "CPP", price: pivots.camarilla.pp },
    { name: "L1", price: pivots.camarilla.l1 },
    { name: "L2", price: pivots.camarilla.l2 },
    { name: "L3", price: pivots.camarilla.l3 },
    { name: "L4", price: pivots.camarilla.l4 },
  ];

  // Find closest level across all systems (for emerald highlight)
  const allRows = [...classicRows, ...fibRows, ...camRows];
  const closest = spot != null
    ? allRows.reduce((best, r) => (Math.abs(r.price - spot) < Math.abs(best.price - spot) ? r : best), allRows[0])
    : null;

  const decimals = symbol === "VIX" ? 2 : 2;

  const renderRow = (r: { name: string; price: number }, accentClass: string) => {
    const isClosest = closest && r.name === closest.name && r.price === closest.price;
    const above = spot != null && r.price > spot;
    const distance = spot != null ? r.price - spot : null;
    const distancePct = spot != null && spot !== 0 ? ((r.price - spot) / spot) * 100 : null;
    return (
      <div
        key={r.name}
        className={`flex items-center justify-between rounded-sm border px-2 py-1 ${
          isClosest
            ? "border-emerald-500/50 bg-emerald-500/10"
            : "border-border/60 bg-card/30"
        }`}
        data-testid={`pivot-row-${symbol}-${r.name}`}
      >
        <span className={`text-[11px] font-semibold tracking-wider ${accentClass}`}>{r.name}</span>
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-[11px] tabular-nums text-foreground">
            {r.price.toFixed(decimals)}
          </span>
          {distance != null && distancePct != null && (
            <span
              className={`font-mono text-[11px] tabular-nums ${
                above ? "text-emerald-500/70" : "text-red-500/70"
              }`}
            >
              {above ? "+" : ""}
              {distancePct.toFixed(2)}%
            </span>
          )}
        </div>
      </div>
    );
  };

  const showClassic = system === "classic" || system === "all";
  const showFib = system === "fib" || system === "all";
  const showCam = system === "cam" || system === "all";

  const colCount = (showClassic ? 1 : 0) + (showFib ? 1 : 0) + (showCam ? 1 : 0);
  const gridCls =
    colCount === 3 ? "md:grid-cols-3"
    : colCount === 2 ? "md:grid-cols-2"
    : "md:grid-cols-1";
  // From 1920 px the table sits beside its chart, as wide as its systems need.
  const wideCls = colCount === 3 ? "wide:w-[52rem]" : colCount === 2 ? "wide:w-[36rem]" : "wide:w-[24rem]";

  return (
    <div className={`mt-3 rounded-md border border-border bg-card/20 p-2.5 wide:mt-0 ${wideCls}`}>
      <div className="mb-2 flex items-center justify-between">
        <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {symbol} Pivot Levels · Prior-Day Basis
        </div>
        {spot != null && (
          <div className="font-mono text-[11px] tabular-nums text-foreground">
            Spot <span className="text-emerald-500">{spot.toFixed(decimals)}</span>
          </div>
        )}
      </div>
      <div className={`grid grid-cols-1 gap-2 ${gridCls}`}>
        {showClassic && (
          <div className="space-y-1">
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-blue-400">
              <span className="inline-block h-0.5 w-3 bg-blue-400" />
              Classic
            </div>
            {classicRows.map((r) => renderRow(r, "text-blue-400"))}
          </div>
        )}
        {showFib && (
          <div className="space-y-1">
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-violet-400">
              <span className="inline-block h-0.5 w-3 bg-violet-400" />
              Fibonacci
            </div>
            {fibRows.map((r) => renderRow(r, "text-violet-400"))}
          </div>
        )}
        {showCam && (
          <div className="space-y-1">
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-500">
              <span className="inline-block h-0.5 w-3 bg-amber-500" />
              Camarilla
            </div>
            {camRows.map((r) => renderRow(r, "text-amber-500"))}
          </div>
        )}
      </div>
      <div className="mt-2 text-[11px] text-muted-foreground">
        <span className="inline-block h-2 w-2 rounded-sm border border-emerald-500/50 bg-emerald-500/10 align-middle" />{" "}
        Level closest to spot · % shows distance from spot
      </div>
    </div>
  );
}

// ─── Bat SVG icon ──────────────────────────────────────────────────────────
function BatIconSvg({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 50" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-label="BATCAVE" className={className}>
      <path d="M50,10 C45,15 40,10 35,12 C28,8 20,5 12,10 C8,15 5,20 8,25 C12,22 18,22 20,18 C22,22 20,28 25,30 C30,28 35,32 40,30 C45,33 50,30 50,35 C50,30 55,33 60,30 C65,32 70,28 75,30 C80,28 78,22 80,18 C82,22 88,22 92,25 C95,20 92,15 88,10 C80,5 72,8 65,12 C60,10 55,15 50,10 Z" />
    </svg>
  );
}

// ─── Copy button helper ────────────────────────────────────────────────────
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [text]);
  return (
    <button
      onClick={handleCopy}
      className="inline-flex items-center gap-1 rounded border border-border/50 bg-card/40 px-2 py-0.5 text-[11px] text-muted-foreground transition hover:border-amber-500/40 hover:text-amber-400"
      data-testid="button-copy-output"
      title="Copy to clipboard"
    >
      {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

// ─── Model output panel ────────────────────────────────────────────────────
function ModelOutputPanel({
  label, modelSlug, content, error, isLoading, note = null, copyLead = null,
}: {
  label: string;
  modelSlug: string;
  content: string | null;
  error: string | null;
  isLoading: boolean;
  /** A plain, neutral line in place of the output (not an error): e.g. the enhancer was not asked because the brief has no play. */
  note?: string | null;
  /** A line put ahead of the copied text only (not the shown text): the brief's read line, so a pasted copy carries its date and time. */
  copyLead?: string | null;
}) {
  return (
    <div className="flex-1 min-w-0">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">{label}</span>
          <Badge variant="outline" className="font-mono text-[11px] text-muted-foreground">{modelSlug}</Badge>
        </div>
        {content && <CopyButton text={copyLead ? `${copyLead}\n\n${content}` : content} />}
      </div>
      {isLoading && (
        <div className="space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-full" />
        </div>
      )}
      {note && !isLoading && (
        <div className="rounded border border-border/40 bg-muted/10 p-3 text-[11px] text-muted-foreground" data-testid="text-enhancer-not-asked">
          {note}
        </div>
      )}
      {error && !note && (
        <div className="rounded border border-rose-500/30 bg-rose-500/5 p-3 text-[11px] text-rose-400">
          {error}
        </div>
      )}
      {content && !isLoading && (
        <div className="prose prose-invert prose-xs max-w-none rounded border border-border/40 bg-card/30 p-3 text-[11px] leading-relaxed">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
        </div>
      )}
      {!content && !error && !note && !isLoading && (
        <div className="rounded border border-dashed border-border/40 bg-card/20 p-4 text-center text-[11px] text-muted-foreground">
          Output appears here after generation.
        </div>
      )}
    </div>
  );
}

/** The second turning-point box: one level, used twice by the brief (server/routes.ts /api/eod-setup). */
const FLIP_FIELD = `${levelCalcName("net-zero")} (breakout)`;

// ─── Tooltip definitions for EOD Play Maker fields ───────────────────────────
const FIELD_TOOLTIPS: Record<string, string> = {
  "Q-Score": "Quantitative composite sentiment score (0–100). <30 = Pinned/fear, 30–60 = Mixed, >60 = Fragile/greed. Weights VIX, gamma, PCR, term structure, social, and Fear & Greed.",
  "Total GEX ($B)": "Total Gamma Exposure in billions. Dealer gamma in dollars per 1% move. Positive = dealers long gamma (stabilizing, mean-reversion). Negative = short gamma (amplifying, breakout).",
  [levelCalcName("net-calming-above")]: "The Signals map's ceiling for the week's last expiry: the strike above the price where hedging calms moves most.",
  [levelCalcName("net-calming-below")]: "The Signals map's floor for the week's last expiry: the strike below the price where hedging calms moves most.",
  [levelCalcName("call-side-above")]: "Strike at or above the price with the most call positioning; puts are not counted against it. In the model rallies tend to stall there.",
  [levelCalcName("put-side-below")]: "Strike below the price with the most put positioning; calls are not counted against it. A position in the chain, not a measured hedging direction.",
  [levelCalcName("net-zero")]: "The price level where net dealer gamma flips from positive to negative. Above = positive gamma (dampened moves); below = negative gamma (amplified moves).",
  [levelCalcName("model-strongest-pin")]: "The Models tab's strongest pin: the strike with the largest calming total in the week view's expiries. The brief below calls it HVL.",
  [FLIP_FIELD]: "The same turning point as above, kept as a second box because the breakout play in the brief reads it.",
  [modelLevelName("mopexMaxPain")]: "The strike where the options of the week view's expiries, counted together, pay out least. The brief below calls it MOPEX. A level the model describes, not a pull the desk measures.",
  [modelLevelName("upsidePivot")]: "The Models tab's next level past the one above the price. The brief below calls it UPSIDE T1.",
  [modelLevelName("downsidePivot")]: "The Models tab's next level past the one below the price. The brief below calls it DOWNSIDE T1.",
  [modelLevelName("t2Up")]: "The price plus 1.6 times the distance between the level below and the level above. The brief below calls it T2 UP.",
  [modelLevelName("t2Down")]: "The price minus 1.6 times the distance between the level below and the level above. The brief below calls it T2 DOWN.",
  [modelLevelName("vannaFlip")]: "Vanna exposure level: rate of change of delta with respect to vol (dΔ/dσ). Rising vol adds dealer delta demand above the Vanna strike; falling vol removes it. Amplifies vol-driven moves.",
  [modelLevelName("zommaBridge")]: "Zomma level: rate of change of gamma with respect to vol (dΓ/dσ). High zomma = gamma changes significantly when vol moves. Used to anticipate dealer re-hedging flows.",
  [modelLevelName("charmTarget")]: "Charm (delta decay) level: rate of change of delta over time (dΔ/dt). Increases near expiry. Dealers must re-hedge as time passes — drives directional flows into close.",
  "1D IV %": "Implied daily move derived from the nearest-expiry options chain. The market's priced-in ±1 standard deviation range for the session.",
};

// ─── EOD Play Maker form field helper ─────────────────────────────────────
const FIELD_LABEL_EXPANSION: Record<string, string> = {
};

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  const tip = FIELD_TOOLTIPS[label];
  const expansion = FIELD_LABEL_EXPANSION[label];
  const labelEl = (
    <span className="flex items-center gap-0.5 w-28 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
      {label}
      {expansion && <span className="font-normal normal-case tracking-normal text-muted-foreground/80">({expansion})</span>}
      {tip && (
        <UITooltip>
          <TooltipTrigger asChild>
            <HelpCircle className="h-2.5 w-2.5 text-muted-foreground cursor-help" />
          </TooltipTrigger>
          <TooltipContent side="left" className="max-w-xs text-xs">{tip}</TooltipContent>
        </UITooltip>
      )}
    </span>
  );
  return (
    <div className="flex items-center gap-2">
      {labelEl}
      <div className="flex-1">{children}</div>
    </div>
  );
}

// ─── EOD weekly targets ─────────────────────────────────────────────────────
// No hard-coded fallback levels: an empty field is sent empty and the server
// fills it from the user's saved level store (Heatseeker levels editor), or
// leaves it unset. Old-week numbers must never stand in for live or saved ones.
const LOCKED_LEVELS: Record<string, string> = {};

// The exchange's day (Eastern), not the browser's: see shared/opexDay.ts.
const isOpexToday = (): boolean => isMonthlyExpirationDay(etDate());

// ─── Live-aware input: green pulse when streaming, amber LOCK when hardcoded, violet clear when edited ──
function LiveField({
  value, onChange, onClear, status, placeholder, testId,
}: {
  value: string;
  onChange: (v: string) => void;
  onClear: () => void;
  status: "live" | "lock" | "edit" | "cold";
  placeholder?: string;
  testId: string;
}) {
  const ring =
    status === "live" ? "border-emerald-500/40 focus-visible:ring-emerald-500/30" :
    status === "lock" ? "border-amber-500/40 focus-visible:ring-amber-500/30" :
    status === "edit" ? "border-violet-500/50 focus-visible:ring-violet-500/30" :
    "border-border/60";
  return (
    <div className="relative flex items-center">
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`h-7 pr-8 font-mono text-xs bg-card/40 ${ring}`}
        data-testid={testId}
      />
      <div className="absolute right-1.5 flex items-center gap-1">
        {status === "live" && (
          <span className="relative inline-flex h-1.5 w-1.5" title="Live feed">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
          </span>
        )}
        {status === "lock" && (
          <span className="text-[11px] font-bold tracking-wider text-amber-400" title="Locked level">LOCK</span>
        )}
        {status === "edit" && (
          <button
            onClick={onClear}
            className="text-[11px] font-bold text-violet-400 hover:text-violet-300"
            title="Clear override, return to live/locked"
            data-testid={`clear-${testId}`}
          >✕</button>
        )}
      </div>
    </div>
  );
}

// ─── EOD Play Maker ─────────────────────────────────────────────────────────
function EodPlayMaker() {
  // Starts closed (seen live 2026-11-30 at phone width: the open form was 1,499 px of a 2,850 px view). It
  // stays mounted, so typed values, notes and a generated setup survive closing it; its reads wait until
  // it is opened.
  const [isCollapsed, setIsCollapsed] = useState(true);

  // —— live data pulls
  const snap = useQuery<any>({
    queryKey: ["/api/snapshot"],
    queryFn: async () => (await apiRequest("GET", "/api/snapshot")).json(),
    refetchInterval: 30_000,
    enabled: !isCollapsed,
  });
  const models = useQuery<any>({
    queryKey: ["/api/models", "^GSPC"],
    queryFn: async () => (await apiRequest("GET", "/api/models?symbol=%5EGSPC")).json(),
    refetchInterval: 30_000,
    enabled: !isCollapsed,
  });
  // Real SPX spot source — Schwab-backed /api/ohlc returns true $SPX (not SPY×10)
  const spxOhlc = useQuery<any>({
    queryKey: ["/api/ohlc", "^GSPC"],
    queryFn: async () => (await apiRequest("GET", "/api/ohlc?symbol=%5EGSPC&tf=1D")).json(),
    refetchInterval: livePoll(15_000),
    enabled: !isCollapsed,
  });

  // Derive live values from the two endpoints
  const live = useMemo(() => {
    const g = snap.data?.gamma || {};
    const vol = snap.data?.vol || {};
    const spy = snap.data?.spy || {};
    const comp = snap.data?.composite || {};
    const weekly = models.data?.horizons?.weekly || models.data?.horizons?.daily;
    // Priority: real $SPX from ohlc → models weekly.spot → null. Never SPY×10.
    const realSpx = spxOhlc.data?.price ?? null;
    const spot = (realSpx != null && realSpx > 1000) ? realSpx : (weekly?.spot ?? null);

    const vixVal = vol?.vix?.value ?? null;
    // VIX → true ATM vol before scaling to 1d (VIX prices the put wing, ~1.146x rich)
    const iv1d = vixVal != null ? (vixToAtmPct(vixVal) / Math.sqrt(252)).toFixed(2) : null;

    const lvl = (kind: string) => {
      const l = weekly?.levels?.find((x: any) => x.kind === kind);
      return l?.price ?? null;
    };

    const totalGexB = g?.totalGex != null ? (g.totalGex / 1e9).toFixed(2) : null;

    return {
      spx: spot != null ? spot.toFixed(0) : null,
      vix: vixVal != null ? vixVal.toFixed(2) : null,
      iv: iv1d,
      qscore: comp?.score != null ? String(comp.score) : null,
      gex: totalGexB != null ? (totalGexB.startsWith("-") ? totalGexB : `+${totalGexB}`) : null,
      callWall: lvl("callWall") != null ? lvl("callWall").toFixed(0) : (g?.callWall != null ? String(g.callWall) : null),
      putWall: lvl("putWall") != null ? lvl("putWall").toFixed(0) : (g?.putWall != null ? String(g.putWall) : null),
      zeroGamma: lvl("zeroGamma") != null ? lvl("zeroGamma").toFixed(0) : (g?.zeroGamma != null ? String(g.zeroGamma) : null),
      gammaFlip: lvl("zeroGamma") != null ? lvl("zeroGamma").toFixed(0) : null,
      hvl: lvl("dominantMag") != null ? lvl("dominantMag").toFixed(0) : null,
      t2up: lvl("t2Up") != null ? lvl("t2Up").toFixed(0) : null,
      t2down: lvl("t2Down") != null ? lvl("t2Down").toFixed(0) : null,
      upside: lvl("upsidePivot") != null ? lvl("upsidePivot").toFixed(0) : null,
      downside: lvl("downsidePivot") != null ? lvl("downsidePivot").toFixed(0) : null,
      mopex: lvl("mopexMaxPain") != null ? lvl("mopexMaxPain").toFixed(0) : null,
      pcRatio: g?.pcrOi != null ? g.pcrOi.toFixed(2) : null,
    } as Record<string, string | null>;
  }, [snap.data, models.data, spxOhlc.data]);
  // The boxes are the Models week view's levels when it was read; the walls and the turning point fall back to SPY's 45-day
  // read, one by one. Each box's name and set follow whatever filled it (shared/modelLevelWords.ts deskBoxSets).
  const boxSets = useMemo(() => deskBoxSets(models.data?.horizons?.weekly || models.data?.horizons?.daily || null, snap.data as any), [models.data, snap.data]);

  // —— override state: user-typed values shadow live values until cleared
  type OverrideMap = Record<string, string | undefined>;
  const [overrides, setOverrides] = useState<OverrideMap>({});
  const setOverride = (k: string, v: string) => setOverrides((o) => ({ ...o, [k]: v }));
  const clearOverride = (k: string) => setOverrides((o) => { const n = { ...o }; delete n[k]; return n; });

  const resolve = (key: string): string => {
    if (overrides[key] != null) return overrides[key]!;
    if (live[key] != null) return live[key]!;
    if ((LOCKED_LEVELS as any)[key] != null) return (LOCKED_LEVELS as any)[key];
    return "";
  };
  const isOverridden = (key: string) => overrides[key] != null;
  const isLive = (key: string) => overrides[key] == null && live[key] != null;
  const isLocked = (key: string) => overrides[key] == null && live[key] == null && (LOCKED_LEVELS as any)[key] != null;

  const [notes, setNotes] = useState("");

  // Derived: regime bucket, OPEX flag.
  // Null-preserving parse — an absent qscore must NOT coerce to 0 (which would
  // fabricate a "Pinned" verdict). No qscore → no bucket.
  const qParsed = parseFloat(resolve("qscore"));
  const qNum = Number.isFinite(qParsed) ? qParsed : null;
  const regimeBucket = qNum == null ? null : qNum < 30 ? "Pinned" : qNum < 60 ? "Mixed" : "Fragile";
  const opex = isOpexToday();

  // Result state
  type DerivedTgt = {
    name: string; price: number; adjProb: number; distPts: number;
    wfTouchRate: number; basis: string;
    /** The touch figure said as a full-day rule of thumb with its n, and how far past the move still priced (shared/mocBrief.ts derivedTouchNote). */
    note?: string;
  } | null;
  const [result, setResult] = useState<{
    deterministic?: string | null;
    derivedTargets?: {
      up: { t1: DerivedTgt; t2: DerivedTgt; caveats: string[] };
      down: { t1: DerivedTgt; t2: DerivedTgt; caveats: string[] };
    } | null;
    claude: string | null;
    gpt: string | null;
    errors: { claude: string | null; gpt: string | null };
    meta?: { llmEnhancersEnabled?: { claude?: boolean; gpt?: boolean }; generatedAt?: string; readLine?: string; withheld?: string | null };
  } | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const body = {
        spx: resolve("spx"), vix: resolve("vix"), iv: resolve("iv"), qscore: resolve("qscore"),
        gex: resolve("gex"), callWall: resolve("callWall"), putWall: resolve("putWall"),
        zeroGamma: resolve("zeroGamma"), hvl: resolve("hvl"), gammaFlip: resolve("gammaFlip"),
        upside: resolve("upside"), downside: resolve("downside"),
        t2up: resolve("t2up"), t2down: resolve("t2down"),
        mopex: resolve("mopex"), vanna: resolve("vanna"), zomma: resolve("zomma"),
        charm: resolve("charm"), negGamma: resolve("negGamma"),
        upperVomma: resolve("upperVomma"), lowerVomma: resolve("lowerVomma"),
        pcRatio: resolve("pcRatio"), opex, notes,
      };
      const r = await apiRequest("POST", "/api/eod-setup", body);
      return r.json();
    },
    onSuccess: (data) => setResult(data),
  });

  const inputCls = "h-7 font-mono text-xs bg-card/40 border-border/60";
  // When the brief withholds its play the enhancers are not asked; said plainly, not as an error.
  const enhancerNote = result?.meta?.withheld ? `Not asked: ${result.meta.withheld}` : null;

  return (
    <div className="rounded-lg border border-amber-500/20 bg-gradient-to-br from-amber-500/5 via-transparent to-transparent" data-testid="eod-play-maker">
      {/* Header */}
      <button
        className="flex w-full items-center justify-between px-4 py-3"
        onClick={() => setIsCollapsed((v) => !v)}
        data-testid="button-eod-toggle"
      >
        <div className="flex items-center gap-2">
          <BatIconSvg className="h-5 w-5 text-amber-400" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.15em] text-amber-400">
            EOD 0DTE SPX PLAY MAKER — BATCAVE
          </span>
          <Badge variant="outline" className="text-[11px] text-amber-400 border-amber-500/30">
            Claude + GPT
          </Badge>
        </div>
        {isCollapsed ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />}
      </button>

      {!isCollapsed && (
        <div className="px-4 pb-4 space-y-4">
          <Separator className="mb-1" />

          {/* Form */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {/* Market state */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-[0.15em] text-amber-400 mb-1">Market State</div>
              <FieldRow label="SPX Spot">
                <LiveField value={resolve("spx")} onChange={(v) => setOverride("spx", v)} onClear={() => clearOverride("spx")} status={isOverridden("spx") ? "edit" : isLive("spx") ? "live" : isLocked("spx") ? "lock" : "cold"} testId="input-spx" />
              </FieldRow>
              <FieldRow label="VIX">
                <LiveField value={resolve("vix")} onChange={(v) => setOverride("vix", v)} onClear={() => clearOverride("vix")} status={isOverridden("vix") ? "edit" : isLive("vix") ? "live" : isLocked("vix") ? "lock" : "cold"} testId="input-vix" />
              </FieldRow>
              <FieldRow label="1D IV %">
                <LiveField value={resolve("iv")} onChange={(v) => setOverride("iv", v)} onClear={() => clearOverride("iv")} status={isOverridden("iv") ? "edit" : isLive("iv") ? "live" : isLocked("iv") ? "lock" : "cold"} testId="input-iv" />
              </FieldRow>
              <FieldRow label="Q-Score">
                <div className="flex items-center gap-2">
                  <div className="flex-1"><LiveField value={resolve("qscore")} onChange={(v) => setOverride("qscore", v)} onClear={() => clearOverride("qscore")} status={isOverridden("qscore") ? "edit" : isLive("qscore") ? "live" : isLocked("qscore") ? "lock" : "cold"} testId="input-qscore" /></div>
                  <Badge variant="outline" className={`shrink-0 text-[11px] ${
                    qNum == null ? "border-border/40 text-muted-foreground" :
                    qNum < 30 ? "border-emerald-500/40 text-emerald-400" :
                    qNum < 60 ? "border-amber-500/40 text-amber-400" :
                    "border-rose-500/40 text-rose-400"
                  }`}>{regimeBucket ?? "no q-score"}</Badge>
                </div>
              </FieldRow>
              <FieldRow label="P/C Ratio">
                <LiveField value={resolve("pcRatio")} onChange={(v) => setOverride("pcRatio", v)} onClear={() => clearOverride("pcRatio")} status={isOverridden("pcRatio") ? "edit" : isLive("pcRatio") ? "live" : isLocked("pcRatio") ? "lock" : "cold"} testId="input-pc-ratio" />
              </FieldRow>
              <FieldRow label="OPEX Today">
                <div className="flex items-center gap-2" data-testid="checkbox-opex"><span className={`inline-flex h-3 w-3 items-center justify-center rounded border ${opex ? "border-amber-500 bg-amber-500/80 text-[11px] text-black" : "border-border/60 bg-transparent"}`}>{opex ? "✓" : ""}</span><span className="text-[11px] text-muted-foreground">{opex ? "YES — OPEX day (auto-detected)" : "No"}</span></div>
              </FieldRow>
            </div>

            {/* Dealer positioning */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-[0.15em] text-amber-400 mb-1">Dealer Positioning</div>
              <LevelSetChips groups={boxSets.positioning} testId="eod-levels-set-chip" />
              <FieldRow label="Total GEX ($B)">
                <LiveField value={resolve("gex")} onChange={(v) => setOverride("gex", v)} onClear={() => clearOverride("gex")} status={isOverridden("gex") ? "edit" : isLive("gex") ? "live" : isLocked("gex") ? "lock" : "cold"} testId="input-gex" placeholder="+2.1" />
              </FieldRow>
              <FieldRow label={boxSets.up}>
                <LiveField value={resolve("callWall")} onChange={(v) => setOverride("callWall", v)} onClear={() => clearOverride("callWall")} status={isOverridden("callWall") ? "edit" : isLive("callWall") ? "live" : isLocked("callWall") ? "lock" : "cold"} testId="input-call-wall" />
              </FieldRow>
              <FieldRow label={boxSets.down}>
                <LiveField value={resolve("putWall")} onChange={(v) => setOverride("putWall", v)} onClear={() => clearOverride("putWall")} status={isOverridden("putWall") ? "edit" : isLive("putWall") ? "live" : isLocked("putWall") ? "lock" : "cold"} testId="input-put-wall" />
              </FieldRow>
              <FieldRow label={levelCalcName("net-zero")}>
                <LiveField value={resolve("zeroGamma")} onChange={(v) => setOverride("zeroGamma", v)} onClear={() => clearOverride("zeroGamma")} status={isOverridden("zeroGamma") ? "edit" : isLive("zeroGamma") ? "live" : isLocked("zeroGamma") ? "lock" : "cold"} testId="input-zero-gamma" />
              </FieldRow>
              <FieldRow label={levelCalcName("model-strongest-pin")}>
                <LiveField value={resolve("hvl")} onChange={(v) => setOverride("hvl", v)} onClear={() => clearOverride("hvl")} status={isOverridden("hvl") ? "edit" : isLive("hvl") ? "live" : isLocked("hvl") ? "lock" : "cold"} testId="input-hvl" />
              </FieldRow>
              <FieldRow label={FLIP_FIELD}>
                <LiveField value={resolve("gammaFlip")} onChange={(v) => setOverride("gammaFlip", v)} onClear={() => clearOverride("gammaFlip")} status={isOverridden("gammaFlip") ? "edit" : isLive("gammaFlip") ? "live" : isLocked("gammaFlip") ? "lock" : "cold"} testId="input-gamma-flip" />
              </FieldRow>
            </div>

            {/* Weekly targets */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-[0.15em] text-amber-400 mb-1">Weekly levels</div>
              {boxSets.weekly.length > 0 && <LevelSetChips groups={boxSets.weekly} testId="eod-weekly-set-chip" />}
              <FieldRow label={modelLevelName("upsidePivot")}>
                <LiveField value={resolve("upside")} onChange={(v) => setOverride("upside", v)} onClear={() => clearOverride("upside")} status={isOverridden("upside") ? "edit" : isLive("upside") ? "live" : isLocked("upside") ? "lock" : "cold"} testId="input-upside" />
              </FieldRow>
              <FieldRow label={modelLevelName("downsidePivot")}>
                <LiveField value={resolve("downside")} onChange={(v) => setOverride("downside", v)} onClear={() => clearOverride("downside")} status={isOverridden("downside") ? "edit" : isLive("downside") ? "live" : isLocked("downside") ? "lock" : "cold"} testId="input-downside" />
              </FieldRow>
              <FieldRow label={modelLevelName("t2Up")}>
                <LiveField value={resolve("t2up")} onChange={(v) => setOverride("t2up", v)} onClear={() => clearOverride("t2up")} status={isOverridden("t2up") ? "edit" : isLive("t2up") ? "live" : isLocked("t2up") ? "lock" : "cold"} testId="input-t2up" />
              </FieldRow>
              <FieldRow label={modelLevelName("t2Down")}>
                <LiveField value={resolve("t2down")} onChange={(v) => setOverride("t2down", v)} onClear={() => clearOverride("t2down")} status={isOverridden("t2down") ? "edit" : isLive("t2down") ? "live" : isLocked("t2down") ? "lock" : "cold"} testId="input-t2down" />
              </FieldRow>
              <FieldRow label={modelLevelName("mopexMaxPain")}>
                <LiveField value={resolve("mopex")} onChange={(v) => setOverride("mopex", v)} onClear={() => clearOverride("mopex")} status={isOverridden("mopex") ? "edit" : isLive("mopex") ? "live" : isLocked("mopex") ? "lock" : "cold"} testId="input-mopex" />
              </FieldRow>
              <p className="pt-1 text-[11px] text-muted-foreground" data-testid="eod-typed-note">Typed in by you; the desk does not fill these.</p>
              <FieldRow label={modelLevelName("vannaFlip")}>
                <LiveField value={resolve("vanna")} onChange={(v) => setOverride("vanna", v)} onClear={() => clearOverride("vanna")} status={isOverridden("vanna") ? "edit" : isLive("vanna") ? "live" : isLocked("vanna") ? "lock" : "cold"} testId="input-vanna" />
              </FieldRow>
              <FieldRow label={modelLevelName("zommaBridge")}>
                <LiveField value={resolve("zomma")} onChange={(v) => setOverride("zomma", v)} onClear={() => clearOverride("zomma")} status={isOverridden("zomma") ? "edit" : isLive("zomma") ? "live" : isLocked("zomma") ? "lock" : "cold"} testId="input-zomma" />
              </FieldRow>
              <FieldRow label={modelLevelName("charmTarget")}>
                <LiveField value={resolve("charm")} onChange={(v) => setOverride("charm", v)} onClear={() => clearOverride("charm")} status={isOverridden("charm") ? "edit" : isLive("charm") ? "live" : isLocked("charm") ? "lock" : "cold"} testId="input-charm" />
              </FieldRow>
              <FieldRow label={modelLevelName("negGammaEntry")}>
                <LiveField value={resolve("negGamma")} onChange={(v) => setOverride("negGamma", v)} onClear={() => clearOverride("negGamma")} status={isOverridden("negGamma") ? "edit" : isLive("negGamma") ? "live" : isLocked("negGamma") ? "lock" : "cold"} testId="input-neg-gamma" />
              </FieldRow>
              <FieldRow label={modelLevelName("upperVomma")}>
                <LiveField value={resolve("upperVomma")} onChange={(v) => setOverride("upperVomma", v)} onClear={() => clearOverride("upperVomma")} status={isOverridden("upperVomma") ? "edit" : isLive("upperVomma") ? "live" : isLocked("upperVomma") ? "lock" : "cold"} testId="input-upper-vomma" />
              </FieldRow>
              <FieldRow label={modelLevelName("lowerVomma")}>
                <LiveField value={resolve("lowerVomma")} onChange={(v) => setOverride("lowerVomma", v)} onClear={() => clearOverride("lowerVomma")} status={isOverridden("lowerVomma") ? "edit" : isLive("lowerVomma") ? "live" : isLocked("lowerVomma") ? "lock" : "cold"} testId="input-lower-vomma" />
              </FieldRow>
            </div>
          </div>

          {/* Notes */}
          <div>
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.15em] text-muted-foreground">Trader Notes</div>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Current tape observations, catalyst, anything relevant to the setup..."
              className="min-h-[60px] text-xs font-mono bg-card/40 border-border/60"
              data-testid="input-notes"
            />
          </div>

          {/* Generate button */}
          <Button
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending}
            className="w-full h-9 text-xs font-semibold uppercase tracking-wider bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40"
            variant="outline"
            data-testid="button-generate-eod"
          >
            <BatIconSvg className="h-4 w-4 mr-2" />
            {mutation.isPending ? "Generating Brief..." : "Generate EOD Brief"}
          </Button>

          {/* Error */}
          {mutation.isError && (
            <div className="rounded border border-rose-500/30 bg-rose-500/5 p-3 text-xs text-rose-400">
              Request failed: {(mutation.error as Error)?.message ?? "Unknown error"}
            </div>
          )}

          {/* Output columns. Deterministic brief is primary (always works, no
              keys required). Claude/GPT panels only render when their key is
              enabled on the server — otherwise they're hidden so the layout
              doesn't show two permanent error cards. */}
          {(result || mutation.isPending) && (
            <div className="flex flex-col gap-4" data-testid="eod-output">
              {/* Derived T1/T2 — walk-forward touch-rate basis. These are the
                  targets that make fires gradeable (calibration + hazard refit
                  both feed on them). */}
              {result?.derivedTargets && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="eod-derived-targets">
                  {([["UP", result.derivedTargets.up], ["DOWN", result.derivedTargets.down]] as const).map(([dir, side]) => (
                    <div key={dir} className={`rounded-md border p-2.5 ${dir === "UP" ? "border-emerald-500/25 bg-emerald-500/5" : "border-rose-500/25 bg-rose-500/5"}`}>
                      <div className={`text-[11px] font-semibold uppercase tracking-[0.15em] ${dir === "UP" ? "text-emerald-400" : "text-rose-400"}`}>
                        {dir} levels · walk-forward, a rule of thumb
                      </div>
                      {[["T1", side.t1], ["T2", side.t2]].map(([lbl, t]: any) => (
                        <div key={lbl} className="mt-1.5 flex items-baseline justify-between gap-2">
                          <span className="text-[11px] text-muted-foreground">{lbl}</span>
                          {t ? (
                            <span className="text-right text-xs" data-testid={`text-derived-${dir.toLowerCase()}-${String(lbl).toLowerCase()}`}>
                              <span className="font-mono tabular-nums">{t.name} <span className="font-semibold">{t.price.toFixed(0)}</span></span>
                              {/* A full-day rule of thumb with its n, never a bare percentage. */}
                              {t.note && <span className="block text-[11px] text-muted-foreground">{t.note}</span>}
                            </span>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">none viable</span>
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
              {/* When the brief was built: it does not update on its own, so its times are this one. */}
              {result?.meta?.readLine && (
                <p className="text-[11px] text-muted-foreground" data-testid="text-eod-read-at">{result.meta.readLine}</p>
              )}
              {/* The brief keeps its own trade words (its text is graded and copied as written); this line ties them to the boxes. */}
              <p className="text-[11px] text-muted-foreground" data-testid="eod-words-key">In the brief, "call wall" is the {boxSets.up.toLowerCase()} above, "put wall" the {boxSets.down.toLowerCase()}, "zero gamma" and "gamma flip" the {levelCalcWord("net-zero")}, "HVL" the {levelCalcWord("model-strongest-pin")}, "MOPEX" {levelCalcWord("max-pain")}, "UPSIDE T1" and "DOWNSIDE T1" the second levels above and below, and "T2" stretch 2.</p>
              {/* Primary: deterministic brief from dealer-gamma inputs */}
              <ModelOutputPanel
                label="DETERMINISTIC BRIEF"
                modelSlug="pulse-calc"
                content={result?.deterministic ?? null}
                copyLead={result?.meta?.readLine ?? null}
                error={null}
                isLoading={mutation.isPending}
              />
              {/* Optional LLM enhancers — only show when enabled server-side */}
              {(result?.meta?.llmEnhancersEnabled?.claude || result?.meta?.llmEnhancersEnabled?.gpt) && (
                <div className="flex flex-col gap-4 md:flex-row">
                  {result?.meta?.llmEnhancersEnabled?.claude && (
                    <ModelOutputPanel
                      label="CLAUDE (enhancer)"
                      modelSlug="claude_sonnet_4_6"
                      content={result?.claude ?? null}
                      copyLead={result?.meta?.readLine ?? null}
                      error={result?.errors?.claude ?? null}
                      note={enhancerNote}
                      isLoading={mutation.isPending}
                    />
                  )}
                  {result?.meta?.llmEnhancersEnabled?.gpt && (
                    <ModelOutputPanel
                      label="GPT (enhancer)"
                      modelSlug="gpt_5_1"
                      content={result?.gpt ?? null}
                      copyLead={result?.meta?.readLine ?? null}
                      error={result?.errors?.gpt ?? null}
                      note={enhancerNote}
                      isLoading={mutation.isPending}
                    />
                  )}
                </div>
              )}
              {result && !result?.meta?.llmEnhancersEnabled?.claude && !result?.meta?.llmEnhancersEnabled?.gpt && (
                <div className="rounded-md border border-border/40 bg-muted/10 px-3 py-2 text-[11px] text-muted-foreground">
                  LLM enhancers disabled — set OPENAI_API_KEY or ANTHROPIC_API_KEY on the server to add a narrative layer on top of the deterministic brief.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// --- Skeleton ----------------------------------------------------------------

function TradeDeskSkeleton() {
  return (
    <div className="space-y-4" data-testid="trade-desk-skeleton">
      {/* Command bar placeholder */}
      <div className="flex items-center justify-between rounded-md border border-amber-500/10 bg-gradient-to-r from-amber-500/5 to-transparent px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Crosshair className="h-4 w-4 text-amber-500/40" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-500/60">Loading Trade Desk…</span>
        </div>
        <Skeleton className="h-5 w-32" />
      </div>
      <SlowNote waitingOn="the Schwab SPY chain and quotes (a cold models build)" />
      {/* Playbook + squeeze */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Skeleton className="h-64 lg:col-span-8" />
        <Skeleton className="h-64 lg:col-span-4" />
      </div>
      {/* Decision support */}
      <Skeleton className="h-32 w-full" />
      {/* 3 charts */}
      <Skeleton className="h-64 w-full" />
      <Skeleton className="h-64 w-full" />
      <Skeleton className="h-64 w-full" />
      {/* Gamma map */}
      <Skeleton className="h-80 w-full" />
    </div>
  );
}

// --- Color Legend --------------------------------------------------------

const LEGEND_GROUPS: Array<{
  group: string;
  items: Array<{ swatch: string; label: string; meaning: string }>;
}> = [
  {
    group: "Lean / direction",
    items: [
      { swatch: "bg-emerald-500/30 border-emerald-500/60", label: "Leans up", meaning: "Upside scenario, support levels" },
      { swatch: "bg-red-500/30 border-red-500/60", label: "Leans down", meaning: "Downside scenario, resistance levels" },
      { swatch: "bg-amber-500/30 border-amber-500/60", label: "Volatile / Pin", meaning: "Two-sided risk, chop, pin pressure" },
      { swatch: "bg-muted border-border", label: "Neutral", meaning: "No lean, awaiting trigger" },
    ],
  },
  {
    group: "Conviction (heuristic weights)",
    items: [
      { swatch: "bg-amber-500/20 border-amber-500/40", label: "Primary scenario", meaning: "Highest-weight path on the playbook (heuristic)" },
      { swatch: "bg-card/30 border-border", label: "Secondary", meaning: "Plausible alt path" },
      { swatch: "bg-card/10 border-border/50 opacity-80", label: "Tertiary", meaning: "Tail / low-odds" },
    ],
  },
  {
    group: "Gamma / Regime",
    items: [
      { swatch: "bg-purple-500/20 border-purple-500/40", label: "Regime forecast", meaning: "Forward-looking regime transition estimates" },
      { swatch: "bg-cyan-500/20 border-cyan-500/40", label: "News / catalyst", meaning: "Per-event reaction map" },
      { swatch: "bg-emerald-500/40", label: "Positive γ", meaning: "Dampening — moves pull back" },
      { swatch: "bg-red-500/40", label: "Negative γ", meaning: "Acceleration — moves extend" },
    ],
  },
];

function TradeDeskColorLegend() {
  const [open, setOpen] = useState(false);
  return (
    <Card className="border-border/60" data-testid="card-color-legend">
      <CardContent className="p-3">
        <button
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center justify-between text-left"
          data-testid="button-toggle-legend" data-ws-fold="" aria-expanded={open}
        >
          <div className="flex items-center gap-2">
            <div className="flex gap-0.5">
              <span className="h-2 w-2 rounded-sm bg-emerald-500" />
              <span className="h-2 w-2 rounded-sm bg-amber-500" />
              <span className="h-2 w-2 rounded-sm bg-red-500" />
              <span className="h-2 w-2 rounded-sm bg-purple-500" />
            </div>
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Color Legend
            </span>
            <span className="text-[11px] text-muted-foreground">
              {open ? "hide" : "what each tone means"}
            </span>
          </div>
          <span className="font-mono text-[11px] text-muted-foreground">{open ? "−" : "+"}</span>
        </button>
        {open && (
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
            {LEGEND_GROUPS.map((g) => (
              <div key={g.group}>
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-500">
                  {g.group}
                </div>
                <div className="space-y-1">
                  {g.items.map((it) => (
                    <div key={it.label} className="flex items-start gap-2" data-testid={`legend-${it.label}`}>
                      <div className={`mt-0.5 h-3 w-3 flex-shrink-0 rounded-sm border ${it.swatch}`} />
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] uppercase tracking-wider text-foreground">
                          {it.label}
                        </div>
                        <div className="text-[11px] leading-snug text-muted-foreground">{it.meaning}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
