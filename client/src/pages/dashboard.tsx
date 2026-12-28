import LevelSetChip from "@/components/levels/LevelSetChip";
import { EXPIRY_PAIN_NOTE } from "@shared/chartBannerWords";
import { asOfToMs } from "@shared/asOfTime";
import { levelCalcName } from "@shared/levelPlainName";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useSwipeTabs } from "@/hooks/useSwipeTabs";
import { stockSessionAt } from "@shared/stockSession";
import { vixLine } from "@shared/vixLine";
import TodayCalendarLines from "@/components/TodayCalendarLines";
import VixLineCard from "@/components/VixLineCard";
import CharmLineCard from "@/components/CharmLineCard";
import { etTime, etDayTimeLabel } from "@shared/etTime";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Snapshot_Public, Composite, GammaStructure, SocialSentiment } from "@shared/schema";
import { etDate, isTradingDay, sessionOpenMs, sessionCloseMs } from "@shared/exchangeCalendar";
import { parseUnavailableError } from "@shared/unavailable";
import { gexDteShares, GEX_DTE_SPLIT_TEXT } from "@shared/gammaBasis";
import GammaBasisStamp from "@/components/GammaBasisStamp";
import { AiContextButton, AiContextProvider, useAiCard } from "@/components/AiContext";
import DataStateChip from "@/components/DataStateChip";
import UnavailablePanel from "@/components/UnavailablePanel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Tooltip as UITooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { fmt, scoreBg, scoreColor } from "@/lib/format";
import Gauge from "@/components/Gauge";
import Logo from "@/components/Logo";
import { BatmanLogoSmall } from "@/components/BatmanLogo";
import RegimeHeadline from "@/components/RegimeHeadline";
import GlassBackdrop from "@/components/GlassBackdrop";
import TradeEnvironmentStrip from "@/components/TradeEnvironmentStrip";
import ShellFold from "@/components/ShellFold";
import ThermalHeatmap from "@/components/ThermalHeatmap";
import OfiHistogram from "@/components/OfiHistogram";
import NewsPanel from "@/components/NewsPanel";
import FlowPanel from "@/components/FlowPanel";
import GlobalEdgeBanner from "@/components/GlobalEdgeBanner";
import { RegimeChip } from "@/components/RegimeChip";
import TakeFive, { TakeFiveFab } from "@/components/TakeFive";
import EdgeLabPanel from "@/components/EdgeLabPanel";
import { MacroTicker } from "@/components/MacroCarousel";
import TickerMovesCard from "@/components/TickerMovesCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTickers, type TabKey } from "@/components/TickerContext";
import ErrorBoundary from "@/components/ErrorBoundary";
import WidgetStack from "@/components/WidgetStack";
import { TabImageBar } from "@/components/CardImageButton";
import HeatAiProvider from "@/components/heatseeker/HeatAiProvider";
import DeskAiProvider from "@/components/tradedesk/DeskAiProvider";
import { requestReveal } from "@/lib/stackReveal";
import FlowTidePanel from "@/components/panels/FlowTidePanel";
import LiveQuoteStrip from "@/components/LiveQuoteStrip";
import ShortcutsModal from "@/components/ShortcutsModal";
import { useTheme } from "@/components/ThemeContext";
import { CollapsibleCard } from "@/components/CollapsibleCard";
import { PanelSkeleton } from "@/components/ui/panel-skeleton";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useToast } from "@/hooks/use-toast";
import AlertBell from "@/components/AlertBell";
import {
  RefreshCw, ArrowDownRight, ArrowUpRight, Zap,
  Activity, Waves, MessageSquare, AlertTriangle,
  Keyboard, Settings, Sun, Moon, LayoutGrid, LayoutList,
} from "lucide-react";
import SchwabSettings, { SchwabStatusPill } from "@/components/SchwabSettings";
import SchwabRequiredNotice from "@/components/SchwabRequiredNotice";
import DemoStrip from "@/components/DemoStrip";
import WhaleFlowPanel from "@/components/WhaleFlowPanel";
import TodayCard from "@/components/TodayCard";
import IntoCloseCard from "@/components/IntoCloseCard";
import ScoreboardCard from "@/components/ScoreboardCard";

import TrackedSignalsPanel from "@/components/signals/TrackedSignalsPanel";
import { useEffect, useState, useRef, lazy, Suspense } from "react";

// ── Lazy-loaded heavy components (code splitting) ──────────────────────────
const CryptoPanel = lazy(() => import("@/components/CryptoPanel"));
const StockProjectionCard = lazy(() => import("@/components/StockProjectionCard"));
const ModelsPanel = lazy(() => import("@/components/ModelsPanel"));
const Outlook = lazy(() => import("@/components/Outlook"));
const TabHeadline = lazy(() => import("@/components/TabHeadline"));
import QuickDetails from "@/components/QuickDetails";

// Signals sections that mount only when opened: named in the copied AI text when not read.
const SIGNALS_AI_EXPECTED = [
  { id: "today-charm", title: "Time-decay hedging by hour", why: "the 0DTE map it is worked out from had not been read yet" },
  { id: "signals-spx-moves", title: "What followed past S&P 500 moves like today's", why: "its section was closed, so its counts were not read on this screen" },
  { id: "signals-flow", title: "Option flow (largest trades, tracked signals, put/call flow)", why: "its section was closed, so its data was not read on this screen" },
  { id: "signals-detail", title: "Breadth, sentiment, gamma, term structure, social, Fear & Greed", why: "its section was closed, so its data was not read on this screen" },
];

/** Inside an opened Signals section: tells the copied AI text the section was open, so it is not listed as unread. */
function SectionOpenNote({ id, title, order }: { id: string; title: string; order: number }) {
  useAiCard({ id, title, order, read: "open on screen; its own figures are not copied into this text", states: ["section open"] });
  return null;
}

// Regime (straight alpha): cards that can be off the screen (a widget hidden in Customize, a read not back yet) and the
// closed sections, whose panels are not mounted: the copied text says so instead of leaving them out silently.
const REGIME_AI_EXPECTED = [
  { id: "regime-washout", title: "Market state and washout check", why: "not drawn on this screen (not loaded yet, or the panel is hidden in Customize)" },
  { id: "regime-read", title: "This week's read", why: "not drawn on this screen (the rotation read has not loaded, or the panel is hidden in Customize)" },
  { id: "regime-canary", title: "Canary (cross-asset)", why: "not drawn on this screen (not loaded yet, or hidden in Customize)" },
  { id: "regime-thermal", title: "Thermal dealer exposure map", why: "not drawn on this screen (not loaded yet, or hidden in Customize)" },
  { id: "regime-map-words", title: "What the hedging map's codes mean", why: "not drawn on this screen (not loaded yet, or the map is hidden in Customize)" },
  { id: "order-flow", title: "Signed tick volume (order flow)", why: "not drawn on this screen (not loaded yet, or hidden in Customize)" },
  { id: "regime-sections", title: "Closed sections: what is new this week, sector map and drawdowns, seasonality research, seasonality, JPM collar, WEF themes", why: "closed on screen, so the panels inside were not read (fresh and durable themes are in This week's read)" },
];
const GexChart = lazy(() => import("@/components/GexChart"));
const Heatseeker = lazy(() => import("@/components/Heatseeker"));
const CanaryStrip = lazy(() => import("@/components/CanaryStrip"));
const BreadthCard = lazy(() => import("@/components/BreadthCard"));

// These are lighter but still benefit from lazy loading on non-default tabs
const ChartPanelEager = lazy(() => import("@/components/ChartPanel"));
const TradeDeskPanel = lazy(() => import("@/components/TradeDesk"));
const RegimePanelLazy = lazy(() => import("@/components/RegimePanel"));
const CosmosPanelLazy = lazy(() => import("@/components/CosmosPanel"));
const Workspace = lazy(() => import("@/workspace/Workspace"));

// ── Market status helpers ──────────────────────────────────────────────────
type MarketStatus = "OPEN" | "PRE-MARKET" | "AFTER-HOURS" | "CLOSED";

// ── Composite delta-since-open chip ────────────────────────────────────────
function CompositeDeltaChip({ score }: { score: number }) {
  // Capture the first composite score we see this session (proxy for 9:30 open).
  // Sandboxed iframe blocks localStorage, so this is session-life only.
  const baselineRef = useRef<number | null>(null);
  if (baselineRef.current === null && typeof score === "number" && Number.isFinite(score)) {
    baselineRef.current = score;
  }
  if (baselineRef.current === null) return null;
  const delta = Math.round(score - baselineRef.current);
  if (Math.abs(delta) < 1) return null;
  const tone = delta > 0 ? "text-emerald-400" : "text-red-400";
  const arrow = delta > 0 ? "▲" : "▼";
  return (
    <span
      className={`rounded-md border bg-current/5 px-1.5 py-0.5 font-mono text-[11px] ${tone}`}
      style={{ borderColor: "currentColor" }}
      title="Change since first read this session (proxy for 9:30 open)"
      data-testid="composite-delta-chip"
    >
      {arrow} {delta > 0 ? "+" : ""}{delta}
    </span>
  );
}

/**
 * Session state from the exchange calendar (holidays and 13:00 half days), the same clock the server
 * uses. The old version knew weekends only, so it read OPEN on Thanksgiving and until 16:00 on a half day.
 * Pre-market is 5.5 hours before the open (04:00 ET); after-hours is 4 hours after the close.
 */
export function marketStatusAt(nowMs: number): MarketStatus {
  let date = "";
  try { date = etDate(nowMs); if (!isTradingDay(date)) return "CLOSED"; } catch { return "CLOSED"; }
  const open = sessionOpenMs(date), close = sessionCloseMs(date);
  if (open == null || close == null) return "CLOSED";
  if (nowMs >= open && nowMs < close) return "OPEN";
  if (nowMs >= open - 5.5 * 3_600_000 && nowMs < open) return "PRE-MARKET";
  if (nowMs >= close && nowMs < close + 4 * 3_600_000) return "AFTER-HOURS";
  return "CLOSED";
}

/** Under 768 px: the phone layout of the strips above the tabs (ShellFold.tsx). Read at first render, so the
 *  phone never draws the wide layout's Copy for AI row first. */
function usePhoneWidth(): boolean {
  const q = "(max-width: 767px)";
  const [phone, setPhone] = useState(() => { try { return window.matchMedia(q).matches; } catch { return false; } });
  useEffect(() => {
    let mql: MediaQueryList;
    try { mql = window.matchMedia(q); } catch { return; }
    const on = () => setPhone(mql.matches);
    on();
    mql.addEventListener("change", on);
    return () => mql.removeEventListener("change", on);
  }, []);
  return phone;
}

function getMarketStatus(): MarketStatus {
  return marketStatusAt(Date.now());
}

function MarketStatusPill({ status }: { status: MarketStatus }) {
  // Stocks now trade overnight (9:00 PM to 4:00 AM ET) while options stay on regular hours: when the regular
  // clock reads CLOSED, the pill says which stock session is running (shared/stockSession.ts).
  const [stock, setStock] = useState(() => stockSessionAt());
  useEffect(() => { const id = setInterval(() => setStock(stockSessionAt()), 30_000); return () => clearInterval(id); }, []);
  if (status === "CLOSED" && (stock.state === "overnight" || stock.state === "pause")) {
    return (
      <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-sky-500/50 bg-sky-500/10 px-2 py-0.5 text-sky-300" title={stock.line} data-testid="market-status-overnight">
        <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
        <span className="font-mono text-[11px] font-semibold tracking-wider">{stock.chip}</span>
      </div>
    );
  }
  const cfg = {
    OPEN: { label: "OPEN", cls: "border-emerald-500/50 bg-emerald-500/10 text-emerald-400", pulse: true },
    "PRE-MARKET": { label: "PRE-MKT", cls: "border-amber-500/50 bg-amber-500/10 text-amber-400", pulse: false },
    "AFTER-HOURS": { label: "AFTER-HRS", cls: "border-amber-500/50 bg-amber-500/10 text-amber-400", pulse: false },
    CLOSED: { label: "CLOSED", cls: "border-red-500/40 bg-red-500/5 text-red-400", pulse: false },
  }[status];

  return (
    <div className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 ${cfg.cls}`}>
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          cfg.pulse ? "animate-pulse bg-emerald-400" : "bg-current"
        }`}
        aria-hidden
      />
      <span className="font-mono text-[11px] font-semibold tracking-wider">{cfg.label}</span>
    </div>
  );
}

function LiveClock() {
  const [time, setTime] = useState(() => {
    return etTime(Date.now(), { seconds: true });
  });

  useEffect(() => {
    const id = setInterval(() => {
      setTime(
        etTime(Date.now(), { seconds: true })
      );
    }, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <span className="font-mono text-xs tabular-nums text-muted-foreground" data-testid="live-clock">
      {time} ET
    </span>
  );
}

// /api/snapshot body: the full Snapshot_Public (dataState "ok" | "stale"), or
// when Schwab cannot answer a partial (dataState "partial") whose Schwab
// sections (gamma, composite, quote values) are null with per-section
// reasons (server/snapshotDegrade.ts). A 503 arrives as a query error.
type SectionState = { dataState: string; reason: string | null; source: string };
type SnapshotResponse = Omit<Snapshot_Public, "gamma" | "composite" | "spy"> & {
  spy: Omit<Snapshot_Public["spy"], "price"> & { price: number | null };
  gamma: GammaStructure | null;
  composite: Composite | null;
  dataState?: "ok" | "stale" | "partial";
  dataStateReason?: string | null;
  sections?: Partial<Record<"quotes" | "gamma" | "composite" | "social" | "fearGreed" | "headlines", SectionState>>;
};

const nullVm = (symbol: string, name: string) => ({ symbol, name, value: null, prev: null, changePct: null, stale: null });
// No snapshot at all: every quote-derived value is missing (null, shown as a gap), never 0.
const EMPTY_VOL: Snapshot_Public["vol"] = {
  vix: nullVm("^VIX", "VIX (30-day implied vol)"),
  vvix: nullVm("^VVIX", "VVIX (Vol-of-Vol)"),
  vix9d: nullVm("^VIX9D", "VIX9D (9-day)"),
  vix3m: nullVm("^VIX3M", "VIX3M (3-month)"),
  skew: nullVm("^SKEW", "Cboe SKEW index (via Schwab)"),
};
const EMPTY_TERM: Snapshot_Public["term"] = { vix9d: null, vix: null, vix3m: null, ratio9dOver30d: null, ratio30dOver3m: null };
const EMPTY_SPY: SnapshotResponse["spy"] = { price: null, prevClose: null, changePct: null, stale: null, ageMs: null };

export default function Dashboard() {
  const { theme, toggleTheme, compact, toggleCompact } = useTheme();
  // Take Five overlay state — shared by floating FAB and tab "peek" button.
  const [take5Open, setTake5Open] = useState(false);
  // ?connect=schwab opens Settings (handoff link); ?schwab=connected|error is
  // the automatic sign-in's return (server/index.ts OAUTH_CALLBACK_PATH): open
  // Settings so the result is seen, and say which outcome it was.
  const [settingsOpen, setSettingsOpen] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    return q.get("connect") === "schwab" || q.has("schwab");
  });
  // Keyboard shortcuts help modal
  const [helpOpen, setHelpOpen] = useState(false);
  // PCR DTE bucket selector — drives which horizon of put/call ratio the KeyStat shows.
  const [pcrBucket, setPcrBucket] = useState<string>("0-45D");
  // Market status — computed once per second via clock
  const [marketStatus, setMarketStatus] = useState<MarketStatus>(getMarketStatus);

  // Controlled top-level tab so sector-web / heatmap / wef cards can deep-link
  // into the Chart tab via the TickerContext bridge.
  const { activeTab, setActiveTab } = useTickers();
  const isPhone = usePhoneWidth();
  const { toast } = useToast();
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const result = q.get("schwab");
    if (!result) return;
    const reasons: Record<string, string> = {
      authorization_not_completed: "Schwab did not complete the authorization.",
      no_code: "Schwab returned without a code.",
      expired_or_unknown_sign_in: "This sign-in expired or was already used (links last 15 minutes). Start a new one from Settings.",
      token_exchange_failed: "Schwab did not complete the token exchange. Start a new sign-in; if it repeats, check the app configuration.",
      demo_edition: "Schwab sign-in is disabled in the sample-data preview.",
    };
    if (result === "connected") toast({ title: "Schwab connected", description: "The automatic sign-in completed." });
    else toast({ title: "Schwab sign-in not completed", description: reasons[q.get("reason") ?? ""] ?? "The sign-in did not complete. Start a new one from Settings.", variant: "destructive" });
    // Clear the one-shot result from the address bar so a reload does not repeat it.
    q.delete("schwab"); q.delete("reason");
    const rest = q.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
  }, [toast]);

  // Ref for Chart tab ticker input (for "/" shortcut)
  const tickerInputRef = useRef<HTMLInputElement | null>(null);

  const { data, isLoading, isError, error, dataUpdatedAt } = useQuery<SnapshotResponse>({
    queryKey: ["/api/snapshot"],
    refetchInterval: 60_000,  // auto-refresh every 60s
    // No refetchOnWindowFocus: the 60s interval already keeps data fresh, and on
    // mobile every app-foreground would otherwise fire a redundant network round
    // trip + full-tree re-render. Inherits the queryClient default (false).
    staleTime: 30_000,
  });

  const refreshMut = useMutation({
    mutationFn: async () => apiRequest("POST", "/api/snapshot/refresh").then((r) => r.json()),
    onSuccess: (d) => {
      queryClient.setQueryData(["/api/snapshot"], d);
      toast({ title: "Snapshot updated", description: "All data refreshed." });
    },
    onError: () => {
      toast({
        title: "Refresh failed",
        description: "Couldn't refresh snapshot — check connection.",
        variant: "destructive",
      });
    },
  });

  // Market status: update every 30 seconds (cheap)
  useEffect(() => {
    setMarketStatus(getMarketStatus());
    const id = setInterval(() => setMarketStatus(getMarketStatus()), 30_000);
    return () => clearInterval(id);
  }, []);

  // Swipe left or right on the page to change tab on touch layouts (rules in shared/swipeNav.ts). The new
  // tab slides in from the side the finger came from and starts at its top.
  const mainRef = useRef<HTMLElement | null>(null);
  const [swipeDir, setSwipeDir] = useState<-1 | 0 | 1>(0);
  // The Workspace's phone "Arrange" mode and a fixed tab's Customize turn the tab swipe off (docs/HMDI_FRAMEWORK.md section 5.1).
  const [wsArranging, setWsArranging] = useState(false);
  // The Signals and Models links into a card on another tab (review of #377). The tab is opened and its Customize stack is asked
  // to show the card (lib/stackReveal.ts): a collapsed card is expanded there and scrolled to; a hidden one stays
  // hidden and the tab says so in a line. The tab's stack decides first, and opens only the section that holds the
  // card: a hidden card's section is not opened (it would be saved open, and its other cards would start reading).
  const openHeatPath = () => {
    requestReveal("heatseeker", "odte-forward", ['[data-testid="quick-details-heat-forward"]', '[data-widget="odte-forward"]:not([hidden])']);
    setActiveTab("heatseeker");
  };
  const openDeskMap = () => {
    requestReveal("tradedesk", "desk-odte-map", ['[data-testid="odte-map-card"]', '[data-widget="desk-odte-map"]:not([hidden])']);
    setActiveTab("tradedesk");
  };
  useSwipeTabs(mainRef, MOBILE_TAB_KEYS, activeTab, (next, dir) => {
    setSwipeDir(dir);
    setActiveTab(next);
    window.scrollTo({ top: 0 });
  });

  // The slide belongs to the swipe that caused it: clear the mark once it has run, so a later tab change from
  // any other control (the desktop bar, a "open the desk" button) never replays it.
  useEffect(() => {
    if (swipeDir === 0) return;
    const id = setTimeout(() => setSwipeDir(0), 240);
    return () => clearTimeout(id);
  }, [swipeDir, activeTab]);

  // The desktop tab row scrolls sideways when it cannot fit (1024 px, an iPad in landscape): each end that has more
  // tabs past it is marked, and the row fades out there (screens.css, "tabs-scroll-container[data-more]"), so the row
  // reads as one that scrolls. Set on the element itself: nothing is drawn again while it scrolls.
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const mark = () => {
      const more = el.scrollWidth - el.clientWidth;
      // Each end is judged within a pixel of where the row can actually scroll to. A row that overflows by 2 or 3 px
      // (1180 px, by how wide the page's own scroll bar leaves it) may stop a pixel short of scrollWidth - clientWidth;
      // marked against the margin it reached the end but was never marked "left" (review of #380, W4 at 1180 px).
      const left = el.scrollLeft >= 0.5, right = el.scrollLeft < more - 1.5;
      const v = more <= 1 ? "" : left && right ? "both" : left ? "left" : right ? "right" : "";
      if (v) el.setAttribute("data-more", v); else el.removeAttribute("data-more");
    };
    mark();
    el.addEventListener("scroll", mark, { passive: true });
    window.addEventListener("resize", mark);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(mark) : null;
    ro?.observe(el);
    return () => { el.removeEventListener("scroll", mark); window.removeEventListener("resize", mark); ro?.disconnect(); };
  }, []);

  // Keep the active tab centered in both scrollable nav strips — the strip
  // follows the finger instead of leaving the selection off-screen.
  useEffect(() => {
    for (const sel of [`[data-testid="tab-${activeTab}"]`, `[data-testid="bottomnav-${activeTab}"]`]) {
      const btn = document.querySelector<HTMLElement>(sel);
      const strip = btn?.closest<HTMLElement>(".tabs-scroll-container, .scrollbar-none");
      if (btn && strip && strip.scrollWidth > strip.clientWidth) {
        strip.scrollTo({ left: btn.offsetLeft - (strip.clientWidth - btn.offsetWidth) / 2, behavior: "smooth" });
      }
    }
  }, [activeTab]);

  // Toast on snapshot fetch error
  useEffect(() => {
    if (isError) {
      toast({
        title: "Couldn't refresh quotes — retrying",
        description: "Snapshot data may be stale.",
        variant: "destructive",
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isError]);

  // auto dark mode (respect system)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = (on: boolean) => document.documentElement.classList.toggle("dark", on);
    apply(mq.matches || true); // default to dark for trading feel
    mq.addEventListener("change", (e) => apply(e.matches || true));
  }, []);

  // Keyboard shortcuts
  useKeyboardShortcuts({
    activeTab,
    setActiveTab,
    setTake5Open,
    take5Open,
    setHelpOpen,
    helpOpen,
    tickerInputRef,
  });

  // Keep recovery controls mounted while the first snapshot loads or fails.
  // Replacing the entire shell with a skeleton can cause shared-query children
  // to remount/retry repeatedly, hiding Settings precisely when it is needed.

  // Snapshot unavailable or partial (Schwab not answering): the app shell and
  // all 11 tabs still render; Schwab-dependent cards show the state and
  // reason, context cards (social, F&G) render when the partial carries them.
  // A failed snapshot used to replace the whole app with an error screen.
  const snapErr = isError ? parseUnavailableError(error) : null;
  const snapState: string = snapErr
    ? snapErr.dataState
    : (data?.dataState ?? (data ? "ok" : "unavailable"));
  const snapReason: string | null = snapErr
    ? snapErr.reason
    : (data?.dataStateReason ?? (data ? null : "no snapshot from the server"));
  const vol = data?.vol ?? EMPTY_VOL;
  const term = data?.term ?? EMPTY_TERM;
  const spy = data?.spy ?? EMPTY_SPY;
  const gamma: GammaStructure | null = data?.gamma ?? null;
  const composite: Composite | null = data?.composite ?? null;
  const social: SocialSentiment | null = data?.social ?? null;
  const fearGreed = data?.fearGreed ?? null;
  const sectionReason = (k: "gamma" | "composite" | "quotes") =>
    data?.sections?.[k]?.reason ?? snapReason ?? "Schwab did not answer";

  return (
    <div
      // batcave-shell scopes the legibility floors in index.css (the class was dropped from this root in a
      // later nav rework, so both floors were dead until it was restored).
      className="batcave-shell min-h-screen bg-background"
      style={{ paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}
    >
      {/* Floating Take Five launcher — visible on every tab */}
      <TakeFive mode="overlay" open={take5Open} onClose={() => setTake5Open(false)} />

      {/* Keyboard shortcuts help modal */}
      <ShortcutsModal open={helpOpen} onClose={() => setHelpOpen(false)} />

      {/* Schwab settings dialog */}
      {/* Liquid glass: the slow colour pools behind every tab (index.css, "Batcave liquid glass") */}
      <GlassBackdrop />

      <SchwabSettings open={settingsOpen} onOpenChange={setSettingsOpen} />

      {/* Header */}
      <header
        className="sticky top-0 z-10 border-b bc-glass bc-glass--header"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <DemoStrip />
        {isLoading && <p role="status" className="px-4 py-2 text-sm text-muted-foreground" data-testid="snapshot-loading-status">
          Loading market snapshot. Settings and navigation remain available.
        </p>}
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 px-3 py-3 sm:px-4 md:px-8 xl:px-10 3xl:max-w-[1920px] 4xl:max-w-[2480px]">
          {/* Left: Logo + name + BATCAVE tag */}
          {/* On a phone the session pill takes the line under the name (owner, 2026-12-12: every board draws the
              pill); the TERMINAL line returns from 640 px. Under 375 px the mark gives way so the controls keep 44 px. */}
          <div className="flex items-center gap-2 xs:gap-3">
            <div className="hidden text-primary xs:block"><Logo className="h-7 w-7" /></div>
            <div>
              <div className="font-semibold leading-none">Batcave</div>
              <div className="hidden items-center gap-1 sm:flex">
                <BatmanLogoSmall className="h-3 w-6 text-amber-500" />
                <span className="font-mono text-[11px] uppercase tracking-widest text-amber-500/80">TERMINAL</span>
              </div>
              <div className="mt-1 flex sm:hidden" data-testid="header-session-pill">
                <MarketStatusPill status={marketStatus} />
              </div>
            </div>
          </div>

          {/* Center: Live quotes strip (desktop only) */}
          <div className="hidden lg:flex">
            <ErrorBoundary compact label="LiveQuoteStrip">
              <LiveQuoteStrip />
            </ErrorBoundary>
          </div>

          {/* Right: Clock + market status + last-update + refresh */}
          {/* 1024 to 1279 px (review of #380: the time, the session pill and SAMPLE DATA each wrapped to two lines and
              the last control was cut off): the clock, the pill and the data pill never wrap or shrink, the gaps are
              8 px, Refresh is its icon and the shortcuts hint waits for 1280 px (the ? key and the help page still open it). */}
          <div className="flex items-center gap-1.5 xs:gap-2 md:gap-3 lg:gap-2 xl:gap-3">
            {/* Clock + market status: stacked, visible on md+ */}
            <div className="hidden items-end gap-2 lg:flex">
              <div className="flex flex-col items-end gap-0.5 whitespace-nowrap">
                <LiveClock />
                <MarketStatusPill status={marketStatus} />
              </div>
            </div>

            {/* The session pill from 640 to 767 px (owner, 2026-12-12: every board draws it). A phone has it under
                the name, on the left; from 1024 px it is under the clock, above. From 768 px the header is as it was. */}
            <div className="hidden shrink-0 sm:flex md:hidden">
              <MarketStatusPill status={marketStatus} />
            </div>

            {/* Live quotes on tablet (not desktop) */}
            <div className="hidden sm:flex md:hidden">
              <ErrorBoundary compact label="LiveQuoteStrip">
                <LiveQuoteStrip />
              </ErrorBoundary>
            </div>

            <div className="hidden whitespace-nowrap text-right xl:block">
              <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Last update</div>
              <div className="font-mono text-xs" data-testid="text-last-update">
                {data ? fmt.tsET(data.capturedAt) : "—"}
              </div>
              {snapState !== "ok" ? (
                <DataStateChip state={snapState} reason={snapReason} source="Schwab" testId="chip-snapshot-state" />
              ) : null}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => refreshMut.mutate()}
              disabled={refreshMut.isPending}
              data-testid="button-refresh"
              aria-label="Refresh"
              className="h-11 w-11 shrink-0 p-0 sm:w-auto sm:px-3 lg:h-auto lg:min-h-8 lg:px-2 xl:px-3"
            >
              <RefreshCw className={`h-3.5 w-3.5 sm:mr-2 lg:mr-0 xl:mr-2 ${refreshMut.isPending ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline lg:hidden xl:inline">Refresh</span>
            </Button>
            {/* Schwab status pill — desktop only; mobile uses the gear icon (same dialog) */}
            <div className="hidden shrink-0 whitespace-nowrap md:flex">
              <SchwabStatusPill onClick={() => setSettingsOpen(true)} />
            </div>

            <TakeFiveFab onClick={() => setTake5Open(true)} />

            {/* Method & disclosures: what every number is and is not (#/method). On phones the header has no room for it at full tap size; it is linked from Settings there. */}
            <a
              href="#/method"
              title="Method & disclosures"
              aria-label="Method and disclosures"
              className="hidden sm:flex shrink-0 items-center justify-center rounded-md border border-border/60 h-11 w-11 sm:w-auto sm:min-w-[2.75rem] sm:px-2 lg:h-auto lg:min-w-[2rem] lg:min-h-[1.75rem] lg:p-1.5 font-mono text-[11px] text-muted-foreground transition hover:border-border"
              data-testid="link-method"
            >
              ?
            </a>

            {/* Alerts: what the desk logged while watching (rule arms, levels crossed). Nothing to configure. */}
            <AlertBell />

            {/* Settings gear — always visible (44px tap target on mobile) */}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title="Schwab & Settings"
              className="flex shrink-0 items-center justify-center rounded-md border border-border/60 h-11 w-11 sm:w-auto sm:px-2 lg:h-auto lg:p-1.5 text-muted-foreground transition hover:border-border hover:text-muted-foreground"
              data-testid="button-settings"
            >
              <Settings className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            </button>

            {/* Theme toggle — hidden on small screens to free up nav space */}
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              aria-label="Toggle color theme"
              className="hidden sm:flex items-center rounded-md border border-border/60 p-1.5 text-muted-foreground transition hover:border-border hover:text-amber-500"
              data-testid="button-theme-toggle"
            >
              {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            {/* Compact mode — shrinks all collapsible cards at once */}
            <button
              type="button"
              onClick={toggleCompact}
              title={compact ? "Expand all cards" : "Compact all cards"}
              aria-label="Toggle compact mode"
              className={`hidden items-center rounded-md border p-1.5 transition lg:flex ${
                compact
                  ? "border-amber-500/70 text-amber-500 hover:border-amber-400"
                  : "border-border/60 text-muted-foreground hover:border-border hover:text-muted-foreground"
              }`}
              data-testid="button-compact-toggle"
            >
              {compact ? <LayoutGrid className="h-3.5 w-3.5" /> : <LayoutList className="h-3.5 w-3.5" />}
            </button>

            {/* Shortcut hint */}
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              title="Keyboard shortcuts (?)"
              className="hidden items-center rounded-md border border-border/60 p-1.5 text-muted-foreground transition hover:border-border hover:text-muted-foreground xl:flex"
              data-testid="button-shortcuts-hint"
            >
              <Keyboard className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Straight alpha (owner, 2026-12-08): "Copy for AI" on Signals copies every card on the opening screen, the
          two strips above the tabs included, with what each card's Details holds. Heatseeker has its own (nested). */}
      <AiContextProvider tab="Signals" expected={SIGNALS_AI_EXPECTED}>
      {/* The three strips fold into one tappable line at every width (owner, 2026-12-12, for phones; X10 and V14 for the
          rest), with Signals' Copy for AI on it on a phone; a tap opens them in place (ShellFold.tsx). */}
      {/* The line has its own error guard inside ShellFold; the strips keep theirs, so neither takes the other down. */}
      <ShellFold copy={isPhone && activeTab === "signals" ? <AiContextButton testId="ai-context-copy-signals" compact /> : null}>
      {/* Regime headline — one-sentence read on current market state */}
      <ErrorBoundary compact label="RegimeHeadline">
        <RegimeHeadline />
      </ErrorBoundary>
      <ErrorBoundary compact label="TradeEnvironmentStrip">
        <TradeEnvironmentStrip />
      </ErrorBoundary>

      {/* Ticker tape — flows across the top under the header on every tab */}
      <MacroTicker />
      </ShellFold>

      <main ref={mainRef} data-swipe-dir={swipeDir === 0 ? undefined : swipeDir === 1 ? "next" : "prev"} data-no-swipe={wsArranging ? "" : undefined} data-reading={READING_TABS.has(activeTab) ? "1" : undefined} data-wide={activeTab === "workspace" ? "1" : undefined} className="mx-auto max-w-[1440px] 3xl:max-w-[1920px] 4xl:max-w-[2480px] data-[wide=1]:max-w-none space-y-4 px-3 py-4 pb-[calc(6rem+env(safe-area-inset-bottom))] text-[14px] sm:space-y-6 sm:px-4 sm:py-6 sm:text-[14px] lg:pb-6 md:px-8 md:text-[15px] xl:px-10 xl:text-[16px]">

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabKey)} className="w-full">
          {/* Desktop tab bar — single inline row. Hidden on mobile (replaced by bottom-nav). */}
          {/* Thirteen tabs in one row from 1024 px, each with its own padding and a gap (review of #368: at 1024 px
              "Heatseeker" and "Trade Desk" touched); the strip scrolls sideways (active tab kept in view, see the
              effect above) rather than crush the labels, wrap or overflow the page. */}
          <div ref={stripRef} className="tabs-scroll-container mb-4 hidden overflow-x-auto lg:block">
            <TabsList
              className="flex h-10 w-max min-w-full flex-nowrap items-center justify-center gap-1.5 bg-[hsl(var(--muted)/var(--bc-a-chrome))] p-1 transition-colors duration-200 xl:h-12 xl:gap-1.5 xl:p-1.5 [&>[data-state=active]]:bg-primary/15 [&>[data-state=active]]:text-primary [&>[data-state=active]]:shadow-none"
              data-testid="tabs-dashboard"
            >
              <TabsTrigger value="signals" data-testid="tab-signals" className="min-h-[44px] shrink-0 px-3.5 text-[13px] lg:min-h-0 lg:flex-[1_0_auto] xl:px-4 xl:text-[15px] xl:font-semibold">Signals</TabsTrigger>
              <TabsTrigger value="workspace" data-testid="tab-workspace" className="min-h-[44px] shrink-0 px-3.5 text-[13px] lg:min-h-0 lg:flex-[1_0_auto] xl:px-4 xl:text-[15px] xl:font-semibold">Workspace</TabsTrigger>
              <TabsTrigger value="outlook" data-testid="tab-outlook" className="min-h-[44px] shrink-0 px-3.5 text-[13px] lg:min-h-0 lg:flex-[1_0_auto] xl:px-4 xl:text-[15px] xl:font-semibold">Outlook</TabsTrigger>
              <TabsTrigger value="chart" data-testid="tab-chart" className="min-h-[44px] shrink-0 px-3.5 text-[13px] lg:min-h-0 lg:flex-[1_0_auto] xl:px-4 xl:text-[15px] xl:font-semibold">Chart</TabsTrigger>
              <TabsTrigger value="models" data-testid="tab-models" className="min-h-[44px] shrink-0 px-3.5 text-[13px] lg:min-h-0 lg:flex-[1_0_auto] xl:px-4 xl:text-[15px] xl:font-semibold">Models</TabsTrigger>
              <TabsTrigger
                value="heatseeker"
                data-testid="tab-heatseeker"
                className="min-h-[44px] shrink-0 px-3.5 text-[13px] lg:min-h-0 lg:flex-[1_0_auto] xl:px-4 xl:text-[15px] xl:font-semibold"
              >
                Heatseeker
              </TabsTrigger>
              <TabsTrigger value="tradedesk" data-testid="tab-tradedesk" className="min-h-[44px] shrink-0 px-3.5 text-[13px] lg:min-h-0 lg:flex-[1_0_auto] xl:px-4 xl:text-[15px] xl:font-semibold">Trade Desk</TabsTrigger>
              <TabsTrigger value="regime" data-testid="tab-regime" className="min-h-[44px] shrink-0 px-3.5 text-[13px] lg:min-h-0 lg:flex-[1_0_auto] xl:px-4 xl:text-[15px] xl:font-semibold">Regime</TabsTrigger>
              <TabsTrigger
                value="cosmos"
                data-testid="tab-cosmos"
                className="min-h-[44px] shrink-0 px-3.5 text-[13px] lg:min-h-0 lg:flex-[1_0_auto] xl:px-4 xl:text-[15px] xl:font-semibold"
              >
                Cosmos
              </TabsTrigger>
              <TabsTrigger value="news" data-testid="tab-news" className="min-h-[44px] shrink-0 px-3.5 text-[13px] lg:min-h-0 lg:flex-[1_0_auto] xl:px-4 xl:text-[15px] xl:font-semibold">News</TabsTrigger>
              <TabsTrigger
                value="takefive"
                data-testid="tab-takefive"
                className="min-h-[44px] shrink-0 px-3.5 text-[13px] lg:min-h-0 lg:flex-[1_0_auto] xl:px-4 xl:text-[15px] xl:font-semibold"
              >
                Take Five
              </TabsTrigger>
              <TabsTrigger
                value="edgelab"
                data-testid="tab-edgelab"
                className="min-h-[44px] shrink-0 px-3.5 text-[13px] lg:min-h-0 lg:flex-[1_0_auto] xl:px-4 xl:text-[15px] xl:font-semibold"
              >
                Edge Lab
              </TabsTrigger>
              <TabsTrigger
                value="crypto"
                data-testid="tab-crypto"
                className="min-h-[44px] shrink-0 px-3.5 text-[13px] lg:min-h-0 lg:flex-[1_0_auto] xl:px-4 xl:text-[15px] xl:font-semibold"
              >
                Crypto
              </TabsTrigger>
            </TabsList>
          </div>
          {/* Today, first thing on the opening tab: the plain read, the levels that matter and the projected path, before search or flow */}
          <div hidden={activeTab !== "signals"} className="mb-4" data-testid="today-block">
            {/* One "Copy for AI" for the tab: every card's read and Details as text for the owner's own AI (AiContext.tsx).
                On a phone it is on the folded strip line above, so it takes no row of its own. */}
            {!isPhone && <div className="mb-2 ml-auto w-fit"><AiContextButton testId="ai-context-copy-signals" /></div>}
            {/* Into the close (shared/intoClose.ts): from 60 minutes before the close the magnet and the priced band lead the tab; before that it is one quiet line under the card. */}
            <ErrorBoundary label="Into the close"><div className="mb-3 empty:hidden"><IntoCloseCard active={activeTab === "signals"} only="card" /></div></ErrorBoundary>
            <ErrorBoundary label="Today"><TodayCard active={activeTab === "signals"} onOpenDesk={openDeskMap} onOpenMap={openHeatPath} /></ErrorBoundary>
            <ErrorBoundary label="Into the close"><div className="mt-2 empty:hidden"><IntoCloseCard active={activeTab === "signals"} only="line" /></div></ErrorBoundary>
            {/* The VIX and the one-day range its own options price (shared/vixLine.ts): from values this page already has, no extra request. */}
            {(() => {
              const now = Date.now(), day = etDate(now), o = sessionOpenMs(day), c = sessionCloseMs(day);
              const line = vixLine({
                vix: vol.vix.value, vvix: vol.vvix.value, stale: vol.vix.stale === true || vol.vvix.stale === true,
                sessionOpen: o != null && c != null && now >= o && now < c, loading: isLoading, failed: isError && !data,
              });
              return line.sentence ? <div className="mt-2 px-1" data-testid="today-vix-line" data-state={line.state} data-card="today-vix"><VixLineCard line={line} closed={!(o != null && c != null && now >= o && now < c)} stale={vol.vix.stale === true || vol.vvix.stale === true} readAtMs={data?.capturedAt ?? null} /></div> : null;
            })()}
            {/* Time-decay hedging by hour to the close, from the 0DTE map the Today card already reads (V21). */}
            <ErrorBoundary label="Time-decay hedging"><CharmLineCard active={activeTab === "signals"} /></ErrorBoundary>
            {/* Today's releases and earnings from the week calendar (shared/todayCalendar.ts); fetched only while Signals is open. */}
            <ErrorBoundary label="Today's calendar"><TodayCalendarLines active={activeTab === "signals"} /></ErrorBoundary>
            {/* Owner, 2026-12-01: "when SPX drops a certain percent, the chances of it going up are this much". The same
                counts card the Chart tab shows per ticker, for the S&P 500 itself; closed until asked for, so no request while closed. */}
            {activeTab === "signals" && (
              <div className="mt-2">
                <QuickDetails id="today-spx-moves" startClosed label="what followed past S&P 500 moves like today's (counts, ten years)">
                  <SectionOpenNote id="signals-spx-moves" title="What followed past S&P 500 moves like today's" order={50} />
                  <ErrorBoundary label="Past S&P 500 moves"><TickerMovesCard symbol="$SPX" /></ErrorBoundary>
                </QuickDetails>
              </div>
            )}
          </div>
          {/* Scoreboard: every graded record the desk keeps, one sentence, rows on tap. Mounted only on Signals so it does not poll from other tabs. */}
          {activeTab === "signals" && (
            <div className="mb-4" data-testid="scoreboard-block">
              <ErrorBoundary label="Scoreboard"><ScoreboardCard /></ErrorBoundary>
            </div>
          )}

          {/* ── Workspace tab (lazy): boards of panels the user builds, saved on the server (docs/HMDI_FRAMEWORK.md).
              The page's 1440 px cap is lifted on this tab only (main above). Like every tab's content it is mounted only
              while open, so no panel polls from another tab. ── */}
          <TabsContent value="workspace" className="space-y-4">
            <ErrorBoundary label="Workspace"><Suspense fallback={null}><Workspace onArrangingChange={setWsArranging} /></Suspense></ErrorBoundary>
          </TabsContent>

          {/* ── Outlook tab (lazy): levels, expiries, implied range and events on one page ── */}
          <TabsContent value="outlook" className="space-y-6">
            <SchwabRequiredNotice onConnect={() => setSettingsOpen(true)} what="price and option-chain data" />
            <ErrorBoundary label="Outlook"><Suspense fallback={null}><Outlook active={activeTab === "outlook"} onCustomizingChange={setWsArranging} /></Suspense></ErrorBoundary>
          </TabsContent>

          {/* ── Chart tab (lazy) ── */}
          <TabsContent value="chart" className="space-y-6">
            <Suspense fallback={null}><TabHeadline tab="chart" /></Suspense>
            <SchwabRequiredNotice onConnect={() => setSettingsOpen(true)} what="price and option-chain data" />
            <GlobalEdgeBanner
              vix={vol.vix.value}
              vix9d={vol.vix9d.value}
              vvix={vol.vvix.value}
              ratio9dOver30d={term.ratio9dOver30d}
              spot={spy.price ?? null /* SPY $: same scale as gamma.zeroGamma (Schwab SPY chain); was SPY x10 vs an SPY-scale flip */}
              zeroGamma={gamma?.zeroGamma ?? null}
            />
            {/* Every section is a card in the tab's Customize stack (HMDI-3 part 2), the One ticker cards included
                (one ticker, three views: gamma map, unusual option activity, off-exchange levels; owner, 2026-12-01). */}
            <ErrorBoundary label="Chart Panel">
              <Suspense fallback={<PanelSkeleton variant="chart" />}>
                {/* The ticker box ("Look up a ticker") is the tab's first card, registered in its stack (owner review,
                    December 20, 2026, R-S4: it jumped straight to Chart, so it was moved here from Signals). */}
                <ChartPanelEager onCustomizingChange={setWsArranging} />
              </Suspense>
            </ErrorBoundary>
          </TabsContent>

          {/* ── Models tab (lazy) ── */}
          <TabsContent value="models" className="space-y-2 sm:space-y-6">
            <Suspense fallback={null}><TabHeadline tab="models" /></Suspense>
            <GlobalEdgeBanner
              vix={vol.vix.value}
              vix9d={vol.vix9d.value}
              vvix={vol.vvix.value}
              ratio9dOver30d={term.ratio9dOver30d}
              spot={spy.price ?? null /* SPY $: same scale as gamma.zeroGamma (Schwab SPY chain); was SPY x10 vs an SPY-scale flip */}
              zeroGamma={gamma?.zeroGamma ?? null}
              phoneFold
            />
            <ErrorBoundary label="Models Panel">
              <Suspense fallback={<PanelSkeleton variant="chart" />}>
                <ModelsPanel onCustomizingChange={setWsArranging} onOpenWalkMap={openHeatPath} onConnect={() => setSettingsOpen(true)} />
              </Suspense>
            </ErrorBoundary>
            {/* The same kind of projection for any ticker (docs/MASTER_FIX_LIST.md, "Stock projections on the Models tab"). */}
            <ErrorBoundary label="Stock projection">
              <Suspense fallback={null}><StockProjectionCard /></Suspense>
            </ErrorBoundary>

            {/* Owner review, Sunday, December 20, 2026: one chart per view. The daily playbook repeated the chart with
                other levels (R-M2), so it is no longer drawn anywhere (client/src/components/DailyPlaybookChart.tsx is kept only
                for the tests that read its source; the Trade Desk has its own playbook card), and the ML lab (R-M4) is empty: it is a card under
                Customize, Add (models-ml-lab), off by default. */}
          </TabsContent>

          {/* ── Heatseeker tab (lazy) ─ 0DTE live Greeks + sticky zones ── */}
          <TabsContent value="heatseeker" className="space-y-6">
            {/* Straight alpha (owner, 2026-12-08): each card shows its read; its explanations are in its Details, and
                the tab's "Copy for AI" button (in the Heatseeker header row) copies every card's full context. */}
            <HeatAiProvider>
            <Suspense fallback={null}><TabHeadline tab="heatseeker" /></Suspense>
            <SchwabRequiredNotice onConnect={() => setSettingsOpen(true)} what="0DTE option-chain data" />
            {/* The strike map first (2026-11-30: this tab ran 2,487 to 2,817 words over 7.7 to 11.5 screens). Every
                section is a card in the tab's Customize stack (HMDI-3 part 4); the path-to-the-close chart is its last
                card, one tap below, and the Signals links that promise it open it. */}
            <ErrorBoundary label="Heatseeker">
              <Suspense fallback={<PanelSkeleton variant="chart" />}>
                <Heatseeker onCustomizingChange={setWsArranging} />
              </Suspense>
            </ErrorBoundary>
            </HeatAiProvider>
          </TabsContent>

          {/* ── Trade Desk tab (lazy) ── */}
          <TabsContent value="tradedesk" className="space-y-6">
            {/* Each card on the tab is a card of its Customize stack (HMDI-3 part 5); "Copy for AI" (beside Customize)
                copies every card drawn and names a card that is hidden, collapsed or in a closed section. */}
            <DeskAiProvider>
            <Suspense fallback={null}><TabHeadline tab="tradedesk" /></Suspense>
            <SchwabRequiredNotice onConnect={() => setSettingsOpen(true)} what="live quotes and option marks" />
            <GlobalEdgeBanner
              vix={vol.vix.value}
              vix9d={vol.vix9d.value}
              vvix={vol.vvix.value}
              ratio9dOver30d={term.ratio9dOver30d}
              spot={spy.price ?? null /* SPY $: same scale as gamma.zeroGamma (Schwab SPY chain); was SPY x10 vs an SPY-scale flip */}
              zeroGamma={gamma?.zeroGamma ?? null}
              omit={["gex-flip"]}
            />
            <ErrorBoundary label="Trade Desk">
              <Suspense fallback={<PanelSkeleton variant="chart" />}>
                <TradeDeskPanel onCustomizingChange={setWsArranging} />
              </Suspense>
            </ErrorBoundary>
            </DeskAiProvider>
          </TabsContent>

          {/* ── Regime tab (lazy) ── */}
          <TabsContent value="regime" className="bc-regime space-y-6" data-testid="regime-tab">
            {/* Straight alpha (owner, 2026-12-08): each card shows its read, its numbers, its read time and its states; the
                rest is in its one Details, and "Copy for AI" (beside Customize) copies every card's full context. */}
            <AiContextProvider tab="Regime" expected={REGIME_AI_EXPECTED}>
            <div data-card="regime-headline"><Suspense fallback={null}><TabHeadline tab="regime" /></Suspense></div>
            {/* Customizable widget stack: the regime read first, then canary, thermal, order flow (a saved order still wins) */}
            <WidgetStack tab="regime" defaults={["regime-panel", "canary", "thermal-heatmap", "order-flow"]} lead={<AiContextButton testId="ai-context-copy-regime" />} onEditingChange={setWsArranging} />
            </AiContextProvider>
          </TabsContent>

          {/* ── Cosmos tab (lazy) — astrology intel brief + live sky engine ── */}
          <TabsContent value="cosmos" className={READING_TAB}>
            {/* Copy image (owner, 2026-12-13): a tab with no Customize stack lists its cards here. */}
            <Suspense fallback={null}><TabHeadline tab="cosmos" aside={<TabImageBar tab="cosmos" />} /></Suspense>
            <ErrorBoundary label="Cosmos Panel">
              <Suspense fallback={<PanelSkeleton variant="chart" />}>
                <CosmosPanelLazy />
              </Suspense>
            </ErrorBoundary>
          </TabsContent>

          {/* ── News tab ── */}
          <TabsContent value="news" className={READING_TAB}>
            <Suspense fallback={null}><TabHeadline tab="news" aside={<TabImageBar tab="news" />} /></Suspense>
            <ErrorBoundary label="News Panel">
              <NewsPanel />
            </ErrorBoundary>
          </TabsContent>

          {/* ── Take Five tab ── */}
          <TabsContent value="takefive" className={READING_TAB}>
            <Suspense fallback={null}><TabHeadline tab="takefive" aside={<TabImageBar tab="takefive" />} /></Suspense>
            <ErrorBoundary label="Take Five">
              <TakeFive mode="embedded" />
            </ErrorBoundary>
          </TabsContent>

          {/* ── Edge Lab tab ── */}
          <TabsContent value="edgelab" className={READING_TAB}>
            <SchwabRequiredNotice onConnect={() => setSettingsOpen(true)} what="price and option-chain data" />
            <ErrorBoundary label="Edge Lab">
              <Suspense fallback={<div className="space-y-2"><p className="text-xs text-muted-foreground">loading edge lab…</p><PanelSkeleton variant="card" /></div>}>
                <EdgeLabPanel imageButton={<TabImageBar tab="edgelab" />} />
              </Suspense>
            </ErrorBoundary>
          </TabsContent>

          {/* ── Crypto tab (lazy) ── */}
          <TabsContent value="crypto" className={READING_TAB}>
            <ErrorBoundary label="Crypto">
              <Suspense fallback={<div className="space-y-2"><p className="text-xs text-muted-foreground">loading digital assets…</p><PanelSkeleton variant="list" /></div>}>
                <CryptoPanel imageButton={<TabImageBar tab="crypto" />} />
              </Suspense>
            </ErrorBoundary>
          </TabsContent>

          {/* ── Signals tab (eager — primary tab) ── */}
          <TabsContent value="signals" className="space-y-6">
            <Suspense fallback={null}><TabHeadline tab="signals" /></Suspense>
            <SchwabRequiredNotice onConnect={() => setSettingsOpen(true)} what="option flow data" />


            {/* Regime conditioning chip — pulled from /api/regime, shared across tabs */}
            <div className="flex items-center gap-2" data-card="signals-rotation">
              {/* Its own boundary: outside one, a reply it could not read blanked the whole page. */}
              <ErrorBoundary compact label="Rotation"><RegimeChip origin="signals" showTime /></ErrorBoundary>
            </div>

            {/* Sticky alert strip — surfaces VIX9D inversion / VVIX spike / Kp storm / GEX flip */}
            <GlobalEdgeBanner
              vix={vol.vix.value}
              vix9d={vol.vix9d.value}
              vvix={vol.vvix.value}
              ratio9dOver30d={term.ratio9dOver30d}
              spot={spy.price ?? null /* SPY $: same scale as gamma.zeroGamma (Schwab SPY chain); was SPY x10 vs an SPY-scale flip */}
              zeroGamma={gamma?.zeroGamma ?? null}
            />

            {/* Option flow (master list V6): measured 2026-11-30, the put/call flow panel alone ran to 4,175 words and
                the tab to 20.8 screens. The flow widgets start closed, one tap away; the Today card above is the answer. */}
            <QuickDetails id="signals-flow" startClosed label="option flow: largest trades, tracked signals, put/call flow">
              <SectionOpenNote id="signals-flow" title="Option flow (largest trades, tracked signals, put/call flow)" order={100} />
              {/* Flow Tide (HMDI-2): net call and net put premium across the index and mega-cap set, through the session. */}
              <FlowTidePanel ticker={null} instanceId="signals-tide" aiTab="Signals" />
              {/* Customizable widget stack: reorder, hide, or add widgets from anywhere */}
              <WidgetStack tab="signals" defaults={["whale-flow", "flow-long-dated", "tracked-signals", "pc-flow"]} onEditingChange={setWsArranging} />
            </QuickDetails>

            {/* Answer first: everything below opens on tap on phones (QuickDetails). */}
            <QuickDetails id="signals-detail" startClosed label="breadth, sentiment, gamma, term structure, social, Fear & Greed">
            <>
            <SectionOpenNote id="signals-detail" title="Breadth, sentiment, gamma, term structure, social, Fear & Greed" order={110} />
            {/* MISSION FIX #6 — sampled participation breadth from cached daily bars */}
            <Suspense fallback={null}><BreadthCard /></Suspense>

            {/* Composite gauge — hero panel, full width. Needs the Schwab
                implied-vol and options-positioning blocks: unavailable without them. */}
            {composite ? (<>
            <Card data-testid="card-composite">
              <CardContent className="p-4 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs uppercase tracking-widest text-muted-foreground">Composite Sentiment</div>
                    <h2 className="mt-1 text-lg font-semibold">{composite.label}</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <CompositeDeltaChip score={composite.score} />
                    <Badge variant="outline" className={`${scoreColor(composite.score)} border-current`}>
                      {composite.score}/100
                    </Badge>
                  </div>
                </div>
                <div className="mt-2 flex justify-center [&>*]:max-w-full">
                  <Gauge value={composite.score} label={composite.label} size={280} />
                </div>
                <p className="mt-4 text-sm text-muted-foreground" data-testid="text-takeaway">{composite.takeaway}</p>
                <div className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
                  <div className="flex items-center gap-2 text-amber-500">
                    <Zap className="h-3.5 w-3.5" />
                    <span className="text-[11px] uppercase tracking-widest">Trading Regime</span>
                  </div>
                  <div className="mt-1 text-foreground" data-testid="text-regime">{composite.tradingRegime}</div>
                </div>
              </CardContent>
            </Card>

            {/* Second row: sub-gauges breakdown */}
            <section>
              <CollapsibleCard
                id="signal-breakdown"
                title={
                  <>
                    Signal Breakdown
                    <span className="ml-2 text-xs font-normal text-muted-foreground" title={composite.method ?? ""}>weighted components · 0 fear → 100 greed · weights {composite.weightSource === "estimated" ? `estimated (≈${composite.effectiveGauges} independent gauges)` : "hand-set heuristic"}</span>
                  </>
                }
              >
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                  {composite.gauges.map((g) => (
                    <div key={g.name} className="rounded-md border border-border bg-card/50 p-3" data-testid={`gauge-${g.name}`}>
                      <div className="flex items-center justify-between">
                        <div className="text-xs font-medium">{g.label ?? g.name}</div>
                        <div className={`font-mono text-xs ${scoreColor(g.value)}`}>{Math.round(g.value)}</div>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full ${scoreBg(g.value)} transition-all`}
                          style={{ width: `${g.value}%` }}
                        />
                      </div>
                      <div className="mt-2 text-[11px] leading-snug text-muted-foreground">{g.interpretation}</div>
                      <div className="mt-1 text-[11px] text-muted-foreground">weight {(g.weight * 100).toFixed(0)}%{g.block ? ` · ${g.block} block` : ""}</div>
                    </div>
                  ))}
                </div>
              </CollapsibleCard>
            </section>
            </>) : (
              <Card data-testid="card-composite">
                <CardContent className="p-4 sm:p-6">
                  <div className="text-xs uppercase tracking-widest text-muted-foreground">Composite Sentiment</div>
                  <UnavailablePanel className="mt-3" title="Composite and signal breakdown" state="unavailable"
                    reason={sectionReason("composite")} testId="unavailable-composite" />
                </CardContent>
              </Card>
            )}

            {/* Third row: Gamma structure chart + term structure */}
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <CollapsibleCard
                id="gamma-structure"
                className="lg:col-span-8"
                title={<><Activity className="h-4 w-4" />Dealer Gamma Structure (SPY · 0-45 DTE)</>}
              >
                {!gamma ? (
                  <UnavailablePanel title="Dealer gamma" state="unavailable" reason={sectionReason("gamma")} testId="unavailable-gamma" />
                ) : (
                <>
                  <div className="mb-2" data-testid="dealer-gamma-set"><LevelSetChip set="month45" from="SPY" note={EXPIRY_PAIN_NOTE} takenAtMs={asOfToMs(data?.gammaAsOf ?? null)} state={data?.gammaStale ? "stale" : "ok"} testId="dealer-gamma-set-chip" /></div>
                  <div className="mb-3 flex flex-wrap gap-2 text-xs sm:gap-3">
                    {/* TODO(threshold-context): no baseline for Net GEX in the API. To satisfy
                        North Star rule 5 ("$1.2B (vs 30D avg $0.8B, p25 ...)"), GammaStructure
                        (shared/schema.ts) needs e.g. totalGexAvg30d / totalGexPctile — computed
                        server-side in composite.ts (locked). Render baseline here once present. */}
                    <KeyStat
                      label="Net GEX"
                      value={fmt.bn(gamma.totalGex)}
                      tone={gamma.regime === "positive" ? "bull" : gamma.regime === "negative" ? "bear" : "neutral"}
                      sub="$ per 1% move"
                      testId="stat-net-gex"
                    />
                    <KeyStat
                      label="Regime"
                      value={gamma.regime === "positive" ? "Positive γ" : gamma.regime === "negative" ? "Negative γ" : "Near Flip"}
                      tone={gamma.regime === "positive" ? "bull" : gamma.regime === "negative" ? "bear" : "warn"}
                      sub={gamma.regime === "positive" ? "mean-reversion" : gamma.regime === "negative" ? "trend/breakout" : "net GEX within ±$50M"}
                    />
                    <KeyStat label={levelCalcName("call-side-above")} value={fmt.num(gamma.callWall, 0)} sub="resistance" tone="neutral" />
                    <KeyStat label={levelCalcName("put-side-below")} value={fmt.num(gamma.putWall, 0)} sub="support" tone="neutral" />
                    <KeyStat label={levelCalcName("net-zero")} value={gamma.zeroGamma ? fmt.num(gamma.zeroGamma, 1) : "—"} sub="regime boundary" tone="warn" />
                    <KeyStat label={levelCalcName("max-pain-expiry")} value={fmt.num(gamma.maxPain, 0)} sub={`exp +${gamma.nearestDte}d`} tone="neutral" />
                    {(() => {
                      const buckets = gamma.pcrByBucket && gamma.pcrByBucket.length
                        ? gamma.pcrByBucket
                        : [{ label: "0-45D", dteMax: 45, pcrOi: gamma.pcrOi, pcrVol: gamma.pcrVol, callOi: 0, putOi: 0 }];
                      const active = buckets.find((b) => b.label === pcrBucket) ?? buckets[buckets.length - 1];
                      // TODO(threshold-context): PCR shows the current ratio + DTE bucket + raw P/C,
                      // but no normal range. North Star rule 5 wants "0.82 (avg 0.90, p25 0.78)".
                      // pcrByBucket rows (shared/schema.ts) would need pcrOiAvg / pcrOiP25 / pcrOiP75
                      // from composite.ts (locked). Add the baseline to `sub` once the API returns it.
                      return (
                        <div className="flex flex-col gap-1" data-testid="pcr-selector">
                          <KeyStat
                            label="PCR (OI)"
                            value={fmt.num(active.pcrOi, 2)}
                            sub={`${active.label} · ${fmt.int(active.putOi)}P / ${fmt.int(active.callOi)}C`}
                            tone={active.pcrOi != null && active.pcrOi > 1.5 ? "warn" : "neutral"}
                          />
                          <div className="flex flex-wrap gap-1">
                            {buckets.map((b) => (
                              <button
                                key={b.label}
                                type="button"
                                onClick={() => setPcrBucket(b.label)}
                                data-testid={`pcr-bucket-${b.label}`}
                                className={`inline-flex min-h-[44px] items-center rounded-md border px-2 py-0.5 text-[11px] font-mono transition lg:min-h-0 ${
                                  b.label === active.label
                                    ? "border-amber-400 bg-amber-400/20 text-amber-200"
                                    : "border-border bg-muted/30 text-muted-foreground hover:bg-muted/60"
                                }`}
                              >
                                {b.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                  <GammaBasisStamp oiBasis={gamma.oiBasis} weighting={gamma.weighting} testId="signals-gamma-basis" className="mb-2" />
                  {(() => {
                    const byDte = gamma.gexByDte ?? [];
                    if (byDte.length === 0) return null;
                    const shares = gexDteShares(byDte);
                    return (
                      <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[11px] text-muted-foreground" data-testid="signals-gex-by-dte">
                        <span className="uppercase tracking-wider">Net GEX by days to expiry</span>
                        {byDte.map((b, i) => (
                          <span key={b.label} className="font-mono tabular-nums" data-testid={`signals-gex-dte-${b.label}`}>
                            <span className="text-muted-foreground">{b.label} </span>
                            <span className="text-foreground">{b.netGex == null ? "no priced contracts" : fmt.bn(b.netGex)}</span>
                            {shares[i] != null ? <span className="text-muted-foreground"> ({Math.round((shares[i] ?? 0) * 100)}% of gross)</span> : null}
                          </span>
                        ))}
                        <span className="basis-full" data-testid="signals-gex-by-dte-note">{GEX_DTE_SPLIT_TEXT}</span>
                      </div>
                    );
                  })()}
                  <ErrorBoundary compact label="GexChart">
                    <Suspense fallback={<Skeleton className="h-40 w-full" />}>
                      <GexChart gamma={gamma} />
                    </Suspense>
                  </ErrorBoundary>
                  <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
                    Under the usual convention (customers sell calls and buy puts, so dealers are long calls and short puts), bars above zero = dealers long gamma at that
                    strike (stabilizing) and bars below zero = short gamma (amplifying). Computed from the Schwab SPY options chain
                    (0-45 DTE); calls contribute +, puts contribute − weighted by Γ × OI × 100 × S² × 1%. Open interest is posted
                    once a day, so intraday bars use the prior session's OI: today's trading is not in them.
                  </p>
                </>
                )}
              </CollapsibleCard>

              {/* Term structure + top OI */}
              <div className="space-y-4 lg:col-span-4">
                <CollapsibleCard
                  id="vix-term"
                  title={<><Waves className="h-4 w-4" />VIX Term Structure</>}
                >
                  <div className="space-y-3">
                    {term.vix == null || term.vix9d == null || term.vix3m == null ? (
                      <UnavailablePanel compact state={term.vix == null && term.vix9d == null && term.vix3m == null ? "unavailable" : "partial"}
                        reason={sectionReason("quotes")} testId="unavailable-term" />
                    ) : null}
                    <TermBar label="VIX 9D"  value={term.vix9d}  max={40} />
                    <TermBar label="VIX 30D" value={term.vix}    max={40} highlight />
                    <TermBar label="VIX 3M"  value={term.vix3m}  max={40} />
                    <Separator />
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">9D / 30D ratio (VIX9D/VIX)</span>
                      <span className={`font-mono ${term.ratio9dOver30d && term.ratio9dOver30d > 1 ? "text-red-500" : "text-emerald-500"}`}>
                        {term.ratio9dOver30d ? term.ratio9dOver30d.toFixed(3) : "—"}
                      </span>
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {term.ratio9dOver30d != null && (
                        term.ratio9dOver30d < 0.95 ? "Contango: 9-day vol below 30-day (front end calm)."
                        : term.ratio9dOver30d < 1.05 ? "Flat curve: 9-day and 30-day vol about equal."
                        : "Backwardation: 9-day vol above 30-day (near-term stress priced)."
                      )}
                    </div>
                  </div>
                </CollapsibleCard>

                <CollapsibleCard id="top-oi" title="Top Open Interest">
                  {!gamma ? (
                    <UnavailablePanel compact title="Open interest" state="unavailable" reason={sectionReason("gamma")} testId="unavailable-top-oi" />
                  ) : (
                  <>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="mb-1 font-medium text-emerald-500">Calls</div>
                        {gamma.topCallOi.map((s) => (
                          <div key={`c-${s.strike}-${s.expiry}`} className="flex items-baseline justify-between gap-2 py-0.5">
                            <span className="flex min-w-0 items-baseline gap-1">
                              <span className="font-mono">{s.strike.toFixed(0)}</span>
                              {s.expiry && (
                                <span className="truncate font-mono text-[11px] text-muted-foreground">
                                  {s.expiry.slice(5)}·{s.dte}d
                                </span>
                              )}
                            </span>
                            <span className="font-mono text-muted-foreground">{fmt.int(s.oi)}</span>
                          </div>
                        ))}
                      </div>
                      <div>
                        <div className="mb-1 font-medium text-red-500">Puts</div>
                        {gamma.topPutOi.map((s) => (
                          <div key={`p-${s.strike}-${s.expiry}`} className="flex items-baseline justify-between gap-2 py-0.5">
                            <span className="flex min-w-0 items-baseline gap-1">
                              <span className="font-mono">{s.strike.toFixed(0)}</span>
                              {s.expiry && (
                                <span className="truncate font-mono text-[11px] text-muted-foreground">
                                  {s.expiry.slice(5)}·{s.dte}d
                                </span>
                              )}
                            </span>
                            <span className="font-mono text-muted-foreground">{fmt.int(s.oi)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="mt-2 text-[11px] italic text-muted-foreground">Small text = dominant expiry for that strike (MM-DD·DTE)</div>
                  </>
                  )}
                </CollapsibleCard>
              </div>
            </section>

            {/* Fourth row: social + Fear&Greed (Headlines moved to dedicated News tab) */}
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <CollapsibleCard
                id="social-chatter"
                className="lg:col-span-6"
                title={
                  <>
                    <MessageSquare className="h-4 w-4" />
                    StockTwits Chatter (social, context only)
                    <Badge variant="secondary" className="ml-0 font-mono text-[11px] sm:ml-2" data-testid="badge-social-score">
                      {!social ? "unavailable" : social.score == null
                        ? (social.status === "insufficient" ? "too few tagged posts" : "unavailable")
                        : `score ${social.score >= 0 ? "+" : ""}${social.score}${social.status === "partial" ? " (partial)" : ""}`}
                    </Badge>
                  </>
                }
              >
                {!social ? (
                  <UnavailablePanel title="Social" state={snapState} reason={snapReason} source="server" testId="unavailable-social" />
                ) : (
                <>
                  {social.sources && social.sources.length > 0 && (
                    <div className="mb-2 text-[11px] text-muted-foreground 3xl:max-w-[66ch]" data-testid="text-social-sources">
                      sources: {social.sources.map((x: { name: string; state: string; newest?: string | null }) => `${x.name} ${x.state}${x.newest ? ` (newest ${Math.max(0, Math.round((Date.now() - Date.parse(x.newest)) / 60_000))}m ago)` : ""}`).join(" · ")}
                      {" "}· keyword/tag tone, a heuristic; context only
                    </div>
                  )}
                  <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <span className="text-emerald-500">
                      <ArrowUpRight className="mr-1 inline h-3 w-3" />
                      {social.bullish} bullish
                    </span>
                    <span className="text-red-500">
                      <ArrowDownRight className="mr-1 inline h-3 w-3" />
                      {social.bearish} bearish
                    </span>
                    <span className="text-muted-foreground">{social.neutral} neutral</span>
                  </div>
                  {social.posts.length === 0 ? (
                    <div className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                      {/* About 100 characters a line from 1920 px (the wide tier's line length), centred in the box. */}
                      <span className="inline-block 3xl:max-w-[66ch]">
                        Social feed unavailable{social.sources?.length
                          ? ` (${social.sources.map((x) => `${x.name}: ${x.state}`).join(", ")})`
                          : ""}. The social gauge is left out of the composite until collection recovers.
                      </span>
                    </div>
                  ) : (
                    <ScrollArea className="h-[300px] pr-3 [&>div>div]:!block">
                      <div className="min-w-0 space-y-2">
                        {social.posts.map((p, i) => (
                          <a
                            key={i}
                            href={p.url}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="block w-full max-w-full overflow-hidden rounded-md border border-border p-2.5 text-xs hover-elevate"
                            data-testid={`post-${i}`}
                          >
                            <div className="mb-1 flex items-center gap-2">
                              <Badge variant="outline" className="text-[11px]">{p.source}</Badge>
                              {p.author && <span className="font-mono text-muted-foreground">{p.author}</span>}
                              <span className={`ml-auto text-[11px] ${fmt.toneColor(p.tone)}`}>{p.tone}</span>
                            </div>
                            <div className="break-words leading-snug 3xl:max-w-[66ch]">{p.text}</div>
                          </a>
                        ))}
                      </div>
                    </ScrollArea>
                  )}
                </>
                )}
              </CollapsibleCard>

              <div className="lg:col-span-6">
                <CollapsibleCard id="fear-greed" title="CNN Fear &amp; Greed">
                  <>
                    {fearGreed ? (
                      <div className="flex items-center gap-4">
                        <div className={`font-mono text-4xl font-bold tabular-nums ${scoreColor(fearGreed.value)}`} data-testid="text-fg-value">
                          {fearGreed.value}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium">{fearGreed.label}</div>
                          <div className="text-xs text-muted-foreground">0 (fear) · 50 (neutral) · 100 (greed)</div>
                          <div className={`text-[11px] ${fearGreed.stale ? "text-amber-500" : "text-muted-foreground"}`} data-testid="text-fg-asof">
                            source {fearGreed.source}{fearGreed.asOf ? ` · as of ${etDayTimeLabel(fearGreed.asOf)}` : " · age unknown"}
                            {fearGreed.stale ? " · STALE, left out of the composite" : ""}
                          </div>
                          <div className="mt-2 h-1.5 w-full max-w-[12rem] overflow-hidden rounded-full bg-muted">
                            <div className={`h-full ${scoreBg(fearGreed.value)}`} style={{ width: `${fearGreed.value}%` }} />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs text-muted-foreground">CNN feed unreachable.</div>
                    )}
                  </>
                </CollapsibleCard>
              </div>
            </section>
            </>
            </QuickDetails>

          </TabsContent>
        </Tabs>
      </main>
      </AiContextProvider>

      {/* Mobile bottom-nav — fixed, horizontally scrollable, every tab, swipe left and right */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-50 border-t bc-glass bc-glass--bar lg:hidden"
        style={{
          paddingBottom: "env(safe-area-inset-bottom)",
          paddingLeft: "env(safe-area-inset-left)",
          paddingRight: "env(safe-area-inset-right)",
        }}
        data-testid="mobile-bottom-nav"
        aria-label="Mobile tab navigation"
      >
        <MobileTabBar activeTab={activeTab} onSelect={(k) => { setSwipeDir(0); setActiveTab(k); }} />
      </nav>
    </div>
  );
}

// The reading tabs (Cosmos, News, Take Five, Edge Lab, Crypto) on a wide screen (HMDI-5): the page grows from 1920 px
// for the Customize tabs, and these keep a reading width, centred under the full-width header and tab row.
const READING_TAB = "space-y-6 3xl:mx-auto 3xl:max-w-[1360px]";

const READING_TABS: ReadonlySet<string> = new Set(["cosmos", "news", "takefive", "edgelab", "crypto"]);

const KEY_STAT_TOOLTIPS: Record<string, string> = {
  "Net GEX": "Net Gamma Exposure: total dealer gamma in dollars per 1% move, under the usual convention that customers sell calls and buy puts (dealers long calls, short puts). Positive = dealers long gamma (stabilizing); negative = short gamma (amplifying moves). Uses the prior session's open interest.",
  "Regime": "Gamma regime based on net dealer positioning. Positive gamma → mean-reversion / range-bound. Negative gamma → trend-following / breakout potential.",
  [levelCalcName("call-side-above")]: "Strike at or above the price with the most call positioning; puts are not counted against it. In the model rallies tend to stall there.",
  [levelCalcName("put-side-below")]: "Strike below the price with the most put positioning; calls are not counted against it. In the model drops tend to slow there.",
  [levelCalcName("net-zero")]: "The price where net dealer gamma flips sign. Below = negative gamma (amplified moves); above = positive gamma (dampened).",
  [levelCalcName("max-pain-expiry")]: "Max pain of the nearest expiry alone: the strike price where the total value of outstanding options contracts is minimized. Price tends to gravitate here near expiry.",
  "PCR (OI)": "Put/Call ratio by open interest. >1.5 = heavy put positioning (fear/hedging); <0.7 = call-heavy (complacency/bullish). DTE bucket selectable below.",
  "Q-Score": "Quantitative composite sentiment score (0–100). <30 = pinned/fear, 30–60 = mixed, >60 = fragile/greed. Weights VIX, gamma, PCR, term structure, social, F&G.",
};

function KeyStat({
  label, value, sub, tone = "neutral", testId,
}: { label: string; value: string; sub?: string; tone?: "bull" | "bear" | "warn" | "neutral"; testId?: string }) {
  const toneClass =
    tone === "bull" ? "text-emerald-500"
    : tone === "bear" ? "text-red-500"
    : tone === "warn" ? "text-amber-500"
    : "text-foreground";
  const tooltip = KEY_STAT_TOOLTIPS[label];
  // Touch screens have no hover: a tap on the stat shows the same definition
  // inline (and hides it again); the hover tooltip stays for the desktop.
  const [open, setOpen] = useState(false);
  const inner = (
    <div
      // Phone: two tiles a row (a 132 px starting width, then they share what is left). The width is set as a flex
      // basis, not a min-width: a tile with a definition is a role="button", and the site's touch rule (index.css)
      // sets every button's min-width to 44 px !important, which beat min-w-[90px] and let six tiles shrink to
      // 50 px each with their numbers printed over each other (measured in CI at 390 px, 2026-12-07).
      className={`min-w-[90px] flex-[1_1_132px] rounded-md border border-border bg-card/50 px-2.5 py-1.5 sm:flex-none ${tooltip ? "cursor-pointer" : "cursor-default"}`}
      data-testid={testId}
      role={tooltip ? "button" : undefined}
      tabIndex={tooltip ? 0 : undefined}
      aria-expanded={tooltip ? open : undefined}
      onClick={tooltip ? () => setOpen((v) => !v) : undefined}
      onKeyDown={tooltip ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen((v) => !v); } } : undefined}
    >
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}{tooltip && <span className="ml-0.5 text-muted-foreground">?</span>}</div>
      <div className={`font-mono text-sm font-semibold tabular-nums ${toneClass}`}>{value}</div>
      {sub && <div className="text-[11px] text-muted-foreground">{sub}</div>}
      {tooltip && open && <div className="mt-1 max-w-[18rem] text-[11px] leading-snug text-muted-foreground">{tooltip}</div>}
    </div>
  );
  if (!tooltip) return inner;
  return (
    <UITooltip>
      <TooltipTrigger asChild>{inner}</TooltipTrigger>
      <TooltipContent side="top" className="max-w-xs text-xs">{tooltip}</TooltipContent>
    </UITooltip>
  );
}

function TermBar({ label, value, max, highlight }: { label: string; value: number | null; max: number; highlight?: boolean }) {
  const pct = value != null ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div>
      <div className="mb-1 flex justify-between text-[11px]">
        <span className={highlight ? "font-medium" : "text-muted-foreground"}>{label}</span>
        <span className="font-mono">{value != null ? value.toFixed(2) : "—"}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={`h-full ${highlight ? "bg-primary" : "bg-muted-foreground/50"} transition-all`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// Phone navigation: one strip with every tab, swiped left to right. Snap
// points keep a tab under the thumb, the selected tab is centred when it
// changes (effect near the top of Dashboard), and the edge fades say there is
// more to either side.
const MOBILE_TABS: { key: TabKey; label: string }[] = [
  { key: "signals", label: "Signals" },
  { key: "workspace", label: "Workspace" },
  { key: "outlook", label: "Outlook" },
  { key: "chart", label: "Chart" },
  { key: "models", label: "Models" },
  { key: "heatseeker", label: "Heatseeker" },
  { key: "tradedesk", label: "Desk" },
  { key: "regime", label: "Regime" },
  { key: "cosmos", label: "Cosmos" },
  { key: "news", label: "News" },
  { key: "takefive", label: "Take Five" },
  { key: "edgelab", label: "Edge Lab" },
  { key: "crypto", label: "Crypto" },
];

/** The order a swipe walks: the same order as the strip. */
const MOBILE_TAB_KEYS: readonly TabKey[] = MOBILE_TABS.map((t) => t.key);

function MobileTabBar({ activeTab, onSelect }: { activeTab: TabKey; onSelect: (k: TabKey) => void }) {
  // A pill bar (index.css, "Batcave pro heat"): the active tab amber with dark capitals. The strip keeps its
  // sideways scroll with snap points, and its "scrollbar-none" class, which the centring effect looks for.
  return (
    <div className="bc-tabbar">
      <div className="bc-tabbar-fade bc-tabbar-fade--left" aria-hidden="true" />
      <div className="bc-tabbar-fade bc-tabbar-fade--right" aria-hidden="true" />
      <div className="bc-tabbar-strip scrollbar-none flex snap-x snap-proximity overflow-x-auto overscroll-x-contain scroll-smooth" role="tablist" aria-label="Tabs">
        {MOBILE_TABS.map((t) => {
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelect(t.key)}
              data-testid={`bottomnav-${t.key}`}
              className="bc-poster bc-tab snap-center"
            >
              {t.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
