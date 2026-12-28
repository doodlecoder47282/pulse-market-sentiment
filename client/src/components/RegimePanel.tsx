import QuickDetails from "@/components/QuickDetails";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import {
  Sparkle, TrendingUp, TrendingDown, Activity, Clock,
  AlertTriangle, ChevronRight,
  Crown, Target, Zap, BarChart2, Shield,
} from "lucide-react";
import SectorWeb from "./SectorWeb";
import UnderperformerWatcher from "./regime/UnderperformerWatcher";
import WashoutCard from "./regime/WashoutCard";
import WefThemePanel from "./WefThemePanel";
import { CollapsibleCard } from "./CollapsibleCard";
import ErrorBoundary from "./ErrorBoundary";
import SeasonalityPanel from "./SeasonalityPanel";
import SeasonalityResearch from "./SeasonalityResearch";
import JPMCollarPanel from "./JPMCollarPanel";
import { friendlyError } from "@/lib/friendlyError";
import { RSI_CLAUSE, catchUpBadge, catchupTotalLine, type CatchupInput } from "@shared/regimeCopy";
import CardDetails from "@/components/CardDetails";
import { readAtChip, readAtText } from "@shared/signalsCompact";
import { axisWord, namedAxes, NO_ROTATION, rotationStage, SIGMA_BASIS, sigmaText, STAGE_RULE, STAGE_WORD, type RotationStage } from "@shared/rotation";
import { fullDate } from "@shared/fullDate";
import { convictionLine, evidenceShort, fullDatesIn, readingStatsLine, regimeStateChip, regimeWarningChips } from "@shared/regimeCompact";

type WindowKey = "w4" | "w13" | "w52";

type AxisReading = {
  id: string;
  label: string;
  axis: "risk" | "growth" | "cyclical" | "size";
  theme: string;
  roc: number;
  z: number;
  persistenceDays: number;
  stage: RotationStage;
  fresh: boolean;
  durable: boolean;
  direction: 1 | -1 | 0;
  /** The last session both sides hold. */
  through?: string;
  evidence: string;
  window: WindowKey;
  conviction: number;
  stats?: {
    pZ: number;
    pPersist: number;
    qZ?: number;
    qPersist?: number;
    fdrFamily?: number;
    zCrit95: number;
    persistBand: number;
    independentWindows: number;
    sampleDays: number;
    blockLength: number;
    bootstrapReps?: number;
  };
};

type AxisSummary = {
  axis: "risk" | "growth" | "cyclical" | "size";
  label: string;
  direction: 1 | -1 | 0;
  /** The pair the direction rests on; null = no clear rotation (shared/rotation.ts). */
  lead: { id: string; label: string; z: number } | null;
  stage: RotationStage;
  conviction: number;
  narrative: string;
  readings: AxisReading[];
};

type Theme = {
  kind: "fresh" | "durable";
  headline: string;
  body: string;
  evidence: string[];
  axis: AxisReading["axis"];
  conviction: number;
};

type ConstituentRow = {
  symbol: string;
  rocPct: number;
  rocZ: number;
  rsi: number | null;
  close: number;
  pctFrom20DMA: number | null;
  pctFrom52WHigh: number | null;
  role: "leader" | "mid" | "laggard";
  rank: number;
  catchupScore: number;
  catchupInputs?: CatchupInput[];
  catchupCandidate: boolean;
  note: string;
};

type LeadersLaggards = {
  axis: AxisReading["axis"];
  cohortLabel: string;
  cohortDescription: string;
  leaders: ConstituentRow[];
  laggards: ConstituentRow[];
  all: ConstituentRow[];
  catchupPicks: ConstituentRow[];
};

type RegimeResponse = {
  capturedAt: number;
  window: WindowKey;
  headline: string;
  narrative: string;
  axes: AxisSummary[];
  freshThemes: Theme[];
  durableThemes: Theme[];
  leadersLaggards: Record<AxisReading["axis"], LeadersLaggards>;
  through: string | null;
  tests: number;
  warnings: string[];
  universeSize: number;
  missingSymbols: string[];
  /** ok: every axis measured; partial: some; unavailable: none (server/regime.ts). Older servers omit it. */
  dataState?: "ok" | "partial" | "unavailable";
};

const WINDOW_LABELS: Record<WindowKey, string> = {
  w4: "4 weeks",
  w13: "13 weeks",
  w52: "52 weeks",
};

// The methodology line (it was a closed <details> under the axes; now in the read card's Details, word for word).
const METHODOLOGY = "For each axis pair (e.g. SPY/TLT), the ratio's log return over the selected window is z-scored with the " +
  "Newey-West long-run variance of its daily returns (overlapping rolling windows over 2 years hold only a few " +
  "independent observations, so their own spread is not used). Fresh and durable are tested against a " +
  "wild bootstrap of daily returns (random signs at fixed dates, so volatility clustering is kept), the \"no regime\" null: " +
  "fresh = |z| newly beyond the bootstrap 5% critical value; durable = |z|≥1.5 for 30+ sessions and a run that " +
  "long is unusual under the bootstrap. Both are then corrected for testing every pair over every window at once " +
  "(Benjamini-Hochberg false discovery rate, q≤0.05). An axis has a direction only when one of its pairs passes that " +
  "corrected test for z. Baskets hold their funds in equal weight. Returns are price only: dividends are left out. " +
  `${SIGMA_BASIS} So a pair can show a minus while its first side is still ahead. ` +
  "Conviction is a heuristic rank from the q-values, not a probability. " + STAGE_RULE;

// Board E (owner-approved): poster capitals for a card's headline and its key number, tabular mono figures, the glass
// card rim (the shared Card). In the dark themes on glass only (index.css, "Regime, straight alpha"); Solid and the
// light theme keep the plain look.
const CHIP = "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] leading-tight";
const CHIP_QUIET = `${CHIP} border-border/60 text-muted-foreground`;
const CHIP_WARN = `${CHIP} border-amber-500/40 bg-amber-500/10 text-amber-300`;
const CHIP_BAD = `${CHIP} border-rose-500/40 bg-rose-500/10 text-rose-300`;
const warnTone = (c: string) => (/^not read|^refresh failed/.test(c) ? CHIP_BAD : CHIP_WARN);

/** The market state and the washout check first (they load and fail on their own), then the rotation read. */
export default function RegimePanel() {
  return (
    <div className="space-y-6">
      <ErrorBoundary label="Market state and washout check"><WashoutCard /></ErrorBoundary>
      <RotationRead />
    </div>
  );
}

function RotationRead() {
  const [window, setWindow] = useState<WindowKey>("w4");
  const { data, isLoading, isError, error } = useQuery<RegimeResponse>({
    queryKey: ["/api/regime", window],
    queryFn: async () =>
      apiRequest("GET", `/api/regime?window=${window}`).then((r) => r.json()),
    refetchInterval: 30 * 60_000,
    staleTime: 15 * 60_000,
  });

  if (isLoading) return <RegimeSkeleton />;

  if (isError || !data) {
    const why = friendlyError(error, "Could not build the rotation snapshot.");
    return (
      <Card data-testid="regime-unavailable" data-card="regime-read">
        <CardContent className="space-y-2 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <span className="text-sm font-medium text-amber-500">regime data offline — rotation snapshot failed</span>
            <span className={CHIP_BAD} data-testid="regime-read-state">unavailable</span>
          </div>
          <CardDetails id="regime-read" lines={[why]} ai={{
            title: "This week's read", order: 10, read: "Rotation read unavailable: the rotation snapshot failed", readAt: null, states: ["unavailable"],
          }} />
        </CardContent>
      </Card>
    );
  }

  // ── read time and state chips (shared/regimeCompact.ts, shared/signalsCompact.ts) ──
  const now = Date.now();
  const readChip = readAtChip(data.capturedAt, now);
  const readText = readAtText(data.capturedAt, now);
  const stateChip = regimeStateChip(data.dataState, data.axes);
  const warnChips = regimeWarningChips(data.warnings);
  const states = [stateChip, ...warnChips].filter((x): x is string => !!x);
  // ── the moved text, word for word (the read card's Details and its AI context) ──
  const readLines = [
    `Regime rotation tracker: price returns of one group of funds against another · ${data.universeSize} symbols · z-scored vs 2-year baseline.`,
    data.through ? `Closes through ${fullDate(data.through)}: today's price is not in it.` : null,
    data.narrative,
    "The four axes: leaders are the funds with the largest price return over the window, laggards the smallest (each axis's Details lists them).",
    ...data.warnings.map((w) => `Warning: ${fullDatesIn(w)}`),
    data.missingSymbols?.length ? `No price history for: ${data.missingSymbols.join(", ")}.` : null,
    `Methodology: ${METHODOLOGY}`,
  ];
  // The closed section's content (fresh, durable, catch-up) is in this read already: it goes to the AI text too.
  const themeLines = [
    ...data.freshThemes.map((t) => `Fresh this week: ${t.headline}. ${t.body} Evidence: ${t.evidence.join("; ")}. Conviction ${t.conviction}/100 (a heuristic rank, not a probability).`),
    ...data.durableThemes.map((t) => `Durable trend: ${t.headline}. ${t.body} Evidence: ${t.evidence.join("; ")}. Conviction ${t.conviction}/100 (a heuristic rank, not a probability).`),
  ];
  const axisFigure = (a: AxisSummary) => ({ label: a.label, value: a.readings.length === 0 ? "not read" : a.lead ? `${axisWord(a.axis, a.direction)}, ${a.lead.label} ${sigmaText(a.lead.z, 2)}, ${STAGE_WORD[a.stage]}` : "no clear rotation" });

  return (
    <div className="space-y-6" data-testid="regime-panel">
      {/* This week's read: the headline, the leaning axes, the window and the read time; the rest in its Details */}
      <Card className="relative overflow-hidden border-primary/20" data-testid="card-masthead" data-card="regime-read">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-transparent pointer-events-none" />
        <CardContent className="relative space-y-3 p-4 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkle className="h-4 w-4 text-primary" />
              <span className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">Sector rotation</span>
            </div>
            <div className="flex items-center gap-1 rounded-md border border-border bg-card/50 p-1" role="group" aria-label="Window">
              {(["w4", "w13", "w52"] as WindowKey[]).map((w) => (
                <Button
                  key={w}
                  variant={window === w ? "secondary" : "ghost"}
                  size="sm"
                  className="h-11 px-2.5 text-xs lg:h-7"
                  onClick={() => setWindow(w)}
                  aria-pressed={window === w}
                  data-testid={`button-window-${w}`}
                >
                  {WINDOW_LABELS[w]}
                </Button>
              ))}
            </div>
          </div>
          <h1 className="bc-rg-head text-xl font-semibold leading-tight md:text-[1.5rem]" data-testid="text-headline">
            {data.headline}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            {/* The first named axis is the headline itself; any others follow as chips */}
            {namedAxes(data.axes)
              .slice(1)
              .map((a) => (
                <AxisChip key={a.axis} axis={a} />
              ))}
            {states.map((c) => <span key={c} className={warnTone(c)} data-testid="regime-read-state">{c}</span>)}
            {readChip && <span className="text-[11px] text-muted-foreground tabular-nums" data-testid="regime-read-at" title="when the rotation read was built">{readChip}</span>}
            {data.through && <span className="text-[11px] text-muted-foreground tabular-nums" data-testid="regime-closes-through">closes through {fullDate(data.through)}</span>}
          </div>
          <CardDetails id="regime-read" lines={readLines} aiExtra={themeLines} ai={{
            title: "This week's read", order: 10, read: data.headline, readAt: readText,
            states, figures: data.axes.map(axisFigure),
            rules: ["Fresh: |z| newly beyond the bootstrap 5% line, BH q≤0.05 across all readings.", "Durable: same-direction |z|≥1.5 for 30+ sessions, longer than a no-regime bootstrap allows (BH q≤0.05).", STAGE_RULE],
          }} />
        </CardContent>
      </Card>

      {/* Four-axis grid: each card its read, its readings and its stage; leaders and laggards in its Details */}
      <div>
        <h3 className="mb-1 text-sm font-semibold">The four axes</h3>
        <p className="mb-3 text-[11px] text-muted-foreground" data-testid="axes-sigma-basis">{SIGMA_BASIS}</p>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 wide:grid-cols-4">
          {data.axes.map((a, i) => (
            <AxisCard
              key={a.axis}
              axis={a}
              order={20 + i}
              readText={readText}
              through={data.through}
              leadersLaggards={data.leadersLaggards[a.axis]}
            />
          ))}
        </div>
      </div>

      {/* Read first, four axes second; the rest one tap away (2026-11-30: this panel ran 1,423 words). Closed
          sections do not mount, so their own requests wait until opened. */}
      <QuickDetails id="regime-themes" startClosed label="what is new this week, what has lasted, and laggards that may catch up">
        {/* Fresh + Durable columns */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ThemeColumn
            title="Fresh this week"
            subtitle={`Moves that first passed the line in the last 5 trading days and still pass once corrected for ${data.tests} readings`}
            themes={data.freshThemes}
            tone="fresh"
            icon={<Sparkle className="h-4 w-4" />}
            emptyText="No new move passes the corrected test."
          />
          <ThemeColumn
            title="Lasting trends"
            subtitle={`30 or more sessions in a row one way at 1.5σ or more, longer than chance gives once corrected for ${data.tests} readings`}
            themes={data.durableThemes}
            tone="durable"
            icon={<Clock className="h-4 w-4" />}
            emptyText={lastingEmpty(data.axes)}
          />
        </div>

        {/* Catch-up opportunities strip — laggards with oversold RSI + big gap to leader */}
        <CatchupStrip leadersLaggards={data.leadersLaggards} />
      </QuickDetails>

      <QuickDetails id="regime-web" startClosed label="sector map and the largest relative drawdowns">
        {/* Reactive sector web — the new "market constellation" view */}
        <SectorWeb />

        {/* Prime Underperformer Watcher — largest relative drawdowns */}
        <ErrorBoundary label="Prime Underperformer Watcher">
          <UnderperformerWatcher />
        </ErrorBoundary>
      </QuickDetails>

      {/* ================================================================
          NEW SECTIONS: Seasonality, JPM Collar, Vol Event Calendar
          ================================================================ */}
      <Separator className="my-2" />

      {/* Section: Seasonality Research (any ticker) */}
      <QuickDetails id="regime-seasonality-research" startClosed label="seasonality research for any ticker">
        <ErrorBoundary label="Seasonality Research">
          <SeasonalityResearch />
        </ErrorBoundary>
      </QuickDetails>

      {/* Section: Seasonality — collapsible (collapsed below the fold to keep tab scannable on iPad) */}
      <CollapsibleCard
        id="regime-seasonality"
        title={<><BarChart2 className="h-4 w-4 text-cyan-400" />Seasonality<span className="ml-2 text-xs font-normal text-muted-foreground">20-year avg monthly &amp; weekly return patterns</span></>}
        defaultSize="collapsed"
      >
        <ErrorBoundary label="Seasonality">
          <SeasonalityPanel />
        </ErrorBoundary>
      </CollapsibleCard>

      {/* Section: JPM Collar */}
      <CollapsibleCard
        id="regime-jpm-collar"
        title={<><Shield className="h-4 w-4 text-amber-400" />JPM Collar<span className="ml-2 text-xs font-normal text-muted-foreground">JHEQX quarterly hedge · SPX reference lines</span></>}
        defaultSize="collapsed"
      >
        <ErrorBoundary label="JPM Collar">
          <JPMCollarPanel />
        </ErrorBoundary>
      </CollapsibleCard>

      {/* WEF narrative→ticker basket mapper — collapsible context */}
      <CollapsibleCard
        id="regime-wef-themes"
        title={<>WEF Themes<span className="ml-2 text-xs font-normal text-muted-foreground">narrative → ticker basket mapper</span></>}
        defaultSize="collapsed"
      >
        <WefThemePanel />
      </CollapsibleCard>
    </div>
  );
}

// ---- subcomponents ----

function AxisChip({ axis }: { axis: AxisSummary }) {
  const { tone, Icon, label } = axisBadgeProps(axis);
  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] ${tone}`}
      data-testid={`chip-axis-${axis.axis}`}
    >
      <Icon className="h-3 w-3" />
      <span className="font-medium">{label}</span>
      <span className="text-[11px] opacity-70">·</span>
      <span className="text-[11px] opacity-80">{STAGE_WORD[axis.stage]}</span>
    </div>
  );
}

function AxisCard({
  axis,
  leadersLaggards,
  order,
  readText,
  through,
}: {
  axis: AxisSummary;
  leadersLaggards?: LeadersLaggards;
  order: number;
  readText: string | null;
  /** The newest close on the page: a pair that stops earlier prints its own date. */
  through: string | null;
}) {
  // An axis with no readings has no data: "not read", never "Balanced" with a +0.00σ (server/regime.ts summarizeAxis).
  const notRead = axis.readings.length === 0;
  const dirColor =
    axis.direction === 1 ? "text-emerald-500"
    : axis.direction === -1 ? "text-red-500"
    : "text-muted-foreground";
  const stageColor =
    axis.stage === "early" || axis.stage === "not_started" ? "text-sky-400"
    : axis.stage === "mid" ? "text-amber-400"
    : "text-fuchsia-400";
  const catchupCount = leadersLaggards?.catchupPicks.length ?? 0;
  const lead = notRead || axis.direction === 0 ? null : axis.lead;
  const headline = notRead ? "Not read" : lead ? titleCaseFromCopy(axisWord(axis.axis, axis.direction)) : NO_ROTATION;
  const zText = lead ? sigmaText(lead.z, 2) : null;
  // ── the moved text (this card's Details and its AI context): the narrative, the conviction with what it is, each
  // reading's whole evidence line and the statistics its tooltip held ──
  const lines = [
    notRead ? "No reading: this axis's price history could not be loaded, so it is not read (not the same as no rotation)." : axis.narrative,
    notRead ? null : convictionLine(axis.conviction),
    ...axis.readings.map((r) => `${r.label}: ${r.evidence}${olderThrough(r, through) ? ` Closes to ${olderThrough(r, through)} only.` : ""}`),
    ...axis.readings.map((r) => readingStatsLine(r.label, r.stats)),
  ];
  const llLines = leadersLaggards ? [
    leadersLaggards.cohortDescription,
    ...leadersLaggards.leaders.map((c) => `Leader ${c.symbol} #${c.rank}: ${c.note}`),
    ...leadersLaggards.laggards.map((c) => `Laggard ${c.symbol} #${c.rank}: ${c.note}`),
  ] : [];
  return (
    <Card data-testid={`axis-card-${axis.axis}`} data-card={`regime-axis-${axis.axis}`} className="overflow-hidden">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{axis.label}</div>
            <CardTitle className={`bc-rg-head mt-0.5 text-base font-semibold ${dirColor}`}>{headline}</CardTitle>
          </div>
          <div className="shrink-0 text-right">
            {notRead ? (
              <span className={CHIP_BAD} data-testid={`axis-state-${axis.axis}`}>no price history</span>
            ) : lead ? (
              <>
                <div className={`bc-rg-num font-mono text-lg tabular-nums ${dirColor}`} title={`${lead.label}: the pair this axis is named from`}>{zText}</div>
                <div className={`text-[11px] uppercase tracking-wider ${stageColor}`}>{STAGE_WORD[axis.stage]}</div>
              </>
            ) : null}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-2 pt-0">
        {/* One line per reading: the pair's move over the window and its z; p, q and the sample are in the Details */}
        {axis.readings.map((r) => (
          <div key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[12px]" data-testid={`axis-reading-${r.id}`}>
            <span className="min-w-0 break-words font-mono tabular-nums text-foreground/85">{evidenceShort(r.evidence)}{olderThrough(r, through) && <span className="text-amber-500" data-testid={`axis-reading-through-${r.id}`}> to {olderThrough(r, through)}</span>}</span>
            <span className="flex shrink-0 items-center gap-1.5">
              {r.fresh && (
                <Badge variant="outline" className="border-primary/50 bg-primary/10 text-[11px] text-primary">
                  fresh
                </Badge>
              )}
              {r.durable && (
                <Badge variant="outline" className="border-fuchsia-500/50 bg-fuchsia-500/10 text-[11px] text-fuchsia-400">
                  durable
                </Badge>
              )}
              <span className={`font-mono tabular-nums ${r.direction === 0 ? "text-muted-foreground" : r.z >= 0 ? "text-emerald-500" : "text-red-500"}`}>
                {sigmaText(r.z, 2)}
              </span>
            </span>
          </div>
        ))}
        {catchupCount > 0 && (
          <div>
            <Badge variant="outline" className="border-amber-500/50 bg-amber-500/10 text-[11px] font-mono text-amber-400" data-testid={`axis-catchup-${axis.axis}`}>
              <Zap className="mr-0.5 h-2.5 w-2.5" />
              {catchUpBadge(catchupCount)}
            </Badge>
          </div>
        )}
        {/* Leaders · laggards · catch-up: in this card's one Details (it was a second expander on the card) */}
        <CardDetails
          id={`regime-axis-${axis.axis}`}
          label={leadersLaggards ? `Details · ${leadersLaggards.all.length} names` : "Details"}
          lines={lines}
          aiExtra={llLines}
          ai={{
            title: `Axis: ${axis.label}`, order, readAt: readText,
            read: notRead ? `${axis.label}: not read (no price history)` : lead ? `${headline}, ${lead.label} ${zText}, ${STAGE_WORD[axis.stage]}` : headline,
            states: notRead ? ["not read"] : [],
            figures: notRead ? [] : [
              ...axis.readings.map((r) => ({ label: `${r.label} z`, value: sigmaText(r.z, 2), tag: r.stats ? `p ${r.stats.pZ.toFixed(3)}${r.stats.qZ != null && Number.isFinite(r.stats.qZ) ? `, q ${r.stats.qZ.toFixed(3)}` : ""}, n=${r.stats.independentWindows} windows${r.fresh ? ", fresh" : ""}${r.durable ? ", durable" : ""}` : null })),
              ...(catchupCount > 0 ? [{ label: "catch-up candidates", value: String(catchupCount) }] : []),
            ],
          }}
        >
          {leadersLaggards && <LeadersLaggardsTable ll={leadersLaggards} />}
        </CardDetails>
      </CardContent>
    </Card>
  );
}

/** A pair's own last session, in full, when it is older than the newest one on the page. */
function olderThrough(r: AxisReading, newest: string | null): string | null {
  return r.through && newest && r.through < newest ? fullDate(r.through) : null;
}

function LeadersLaggardsTable({ ll }: { ll: LeadersLaggards }) {
  return (
    <div className="space-y-3 rounded-md border border-border/60 bg-background/40 p-3">
      <p className="text-[11px] leading-relaxed text-muted-foreground">{ll.cohortDescription}</p>

      {/* Leaders */}
      <div>
        <div className="mb-1.5 flex items-center gap-1.5">
          <Crown className="h-3 w-3 text-emerald-400" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
            Leaders
          </span>
        </div>
        <div className="space-y-1">
          {ll.leaders.map((c) => (
            <ConstituentRowCard key={c.symbol} c={c} tone="leader" />
          ))}
        </div>
      </div>

      {/* Laggards */}
      <div>
        <div className="mb-1.5 flex items-center gap-1.5">
          <Target className="h-3 w-3 text-amber-400" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
            Laggards
          </span>
          <span className="text-[11px] text-muted-foreground">
            (sorted by catch-up score)
          </span>
        </div>
        <div className="space-y-1">
          {ll.laggards.map((c) => (
            <ConstituentRowCard key={c.symbol} c={c} tone="laggard" />
          ))}
        </div>
      </div>
    </div>
  );
}

function ConstituentRowCard({
  c,
  tone,
}: {
  c: ConstituentRow;
  tone: "leader" | "laggard";
}) {
  const rocColor = c.rocPct >= 0 ? "text-emerald-400" : "text-red-400";
  const rsiColor =
    c.rsi == null ? "text-muted-foreground"
    : c.rsi >= 70 ? "text-red-400"
    : c.rsi <= 35 ? "text-amber-400"
    : "text-foreground/70";
  return (
    <div
      className={`rounded-sm border px-2 py-1.5 ${
        c.catchupCandidate
          ? "border-amber-500/40 bg-amber-500/5"
          : tone === "leader"
            ? "border-emerald-500/30 bg-emerald-500/5"
            : "border-border/60 bg-card/30"
      }`}
      data-testid={`constituent-${c.symbol}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] font-semibold text-foreground">{c.symbol}</span>
          <span className="text-[11px] text-muted-foreground">#{c.rank}</span>
          {c.catchupCandidate && (
            <Badge variant="outline" className="border-amber-500/60 bg-amber-500/15 font-mono text-[11px] text-amber-300">
              <Zap className="mr-0.5 h-2 w-2" />
              catch-up
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px]">
          <span className={rocColor}>
            {c.rocPct >= 0 ? "+" : ""}{c.rocPct.toFixed(1)}%
          </span>
          {c.rsi != null && (
            <span className={rsiColor}>
              RSI {c.rsi.toFixed(0)}
            </span>
          )}
        </div>
      </div>
      <div className="mt-1 text-[11px] leading-snug text-muted-foreground">{c.note}</div>
      {tone === "laggard" && <CatchupPoints c={c} testId={`laggard-points-${c.symbol}`} />}
    </div>
  );
}

/**
 * The hand-set catch-up total with the measured inputs it is built from (master list X8), one tap away. On every laggard,
 * under the line or not: the list is sorted by this score, so each row has to be able to show it.
 */
function CatchupPoints({ c, testId }: { c: ConstituentRow; testId: string }) {
  return (
    <details className="mt-1 text-[11px] text-muted-foreground" data-testid={testId}>
      <summary className="flex min-h-[44px] cursor-pointer items-center underline underline-offset-2 lg:min-h-[24px]">How it is ranked</summary>
      <ul className="mt-1 space-y-0.5">
        {(c.catchupInputs ?? []).map((x) => <li key={x.name} className="flex justify-between gap-2"><span className="min-w-0">{x.name}: <span className="font-mono text-foreground">{x.value}</span></span><span className="shrink-0 font-mono">{x.points} of {x.max}</span></li>)}
      </ul>
      {!c.catchupInputs?.length && <p>The points of each input were not sent by the server.</p>}
      <p className="mt-1">{catchupTotalLine(c.catchupScore)}</p>
    </details>
  );
}

function CatchupStrip({
  leadersLaggards,
}: {
  leadersLaggards: Record<AxisReading["axis"], LeadersLaggards>;
}) {
  // Flatten all catch-up picks across axes, tag with axis, sort by score desc.
  const axes: AxisReading["axis"][] = ["risk", "growth", "cyclical", "size"];
  const picks: Array<ConstituentRow & { axis: AxisReading["axis"] }> = [];
  for (const a of axes) {
    const ll = leadersLaggards?.[a];
    if (!ll) continue;
    for (const p of ll.catchupPicks) picks.push({ ...p, axis: a });
  }
  // Dedupe by symbol, keep highest score.
  const bySym = new Map<string, ConstituentRow & { axis: AxisReading["axis"] }>();
  for (const p of picks) {
    const prev = bySym.get(p.symbol);
    if (!prev || p.catchupScore > prev.catchupScore) bySym.set(p.symbol, p);
  }
  const flagged = Array.from(bySym.values()).sort((a, b) => b.catchupScore - a.catchupScore);
  const top = flagged.slice(0, 6);

  return (
    <Card className="border-amber-500/30 bg-gradient-to-br from-amber-500/5 via-transparent to-transparent">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-amber-400">
              <Zap className="h-4 w-4" />
              Largest relative drawdowns
            </CardTitle>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Lagging funds with a low RSI, a price under the 20-day average and a wide return gap to their group's leader.
              A higher score means a wider gap and a lower RSI. The score is hand-set and has not been checked against what followed. {RSI_CLAUSE}
            </p>
          </div>
          <Badge variant="outline" className="font-mono text-[11px] text-amber-400">
            {flagged.length > top.length ? `${top.length} of ${flagged.length}` : top.length}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        {top.length === 0 ? (
          <div className="rounded-md border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
            No lagging fund is far enough behind the leader and stretched far enough down to flag right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
            {top.map((p) => (
              <div
                key={p.symbol}
                className="rounded-md border border-amber-500/40 bg-amber-500/5 p-2.5"
                data-testid={`catchup-${p.symbol}`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-sm font-semibold text-amber-300">{p.symbol}</span>
                  </div>
                  <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    {axisShortLabel(p.axis)}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2 font-mono text-[11px]">
                  <span className={p.rocPct >= 0 ? "text-emerald-400" : "text-red-400"}>
                    {p.rocPct >= 0 ? "+" : ""}{p.rocPct.toFixed(1)}%
                  </span>
                  {p.rsi != null && (
                    <span className={p.rsi <= 35 ? "text-amber-400" : "text-muted-foreground"}>
                      RSI {p.rsi.toFixed(0)}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[11px] leading-snug text-muted-foreground 3xl:max-w-[66ch]">{p.note}</div>
                <CatchupPoints c={p} testId={`catchup-points-${p.symbol}`} />
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function axisShortLabel(a: AxisReading["axis"]): string {
  switch (a) {
    case "risk": return "Risk";
    case "growth": return "Growth/Value";
    case "cyclical": return "Cyclical";
    case "size": return "Size";
  }
}

function ThemeColumn({
  title, subtitle, themes, tone, icon, emptyText,
}: {
  title: string;
  subtitle: string;
  themes: Theme[];
  tone: "fresh" | "durable";
  icon: React.ReactNode;
  emptyText: string;
}) {
  const borderClass = tone === "fresh" ? "border-primary/30" : "border-fuchsia-500/30";
  const accentClass = tone === "fresh" ? "text-primary" : "text-fuchsia-400";

  return (
    <Card className={`h-full ${borderClass}`}>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between">
          <div>
            <CardTitle className={`flex items-center gap-2 text-sm font-semibold ${accentClass}`}>
              {icon}
              {title}
            </CardTitle>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{subtitle}</p>
          </div>
          <Badge variant="outline" className="font-mono text-[11px]">
            {themes.length}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        {themes.length === 0 ? (
          <div className="rounded-md border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
            {emptyText}
          </div>
        ) : (
          <div className="space-y-3">
            {themes.map((t, i) => (
              <article
                key={i}
                className="group rounded-md border border-border bg-card/40 p-3.5 transition-colors hover:border-border/80"
                data-testid={`theme-${tone}-${i}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <ChevronRight className={`h-3 w-3 ${accentClass}`} />
                    <h4 className="text-sm font-semibold leading-tight">{t.headline}</h4>
                  </div>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{t.body}</p>
                <div className="mt-2.5 border-l-2 border-border/60 pl-2.5">
                  {t.evidence.map((ev, j) => (
                    <div key={j} className="font-mono text-[11px] leading-snug text-foreground/80">
                      {ev}
                    </div>
                  ))}
                </div>
                {/* The hand-set rank with what it is built from (R3, X8): off the face, one tap away. */}
                <details className="mt-1 text-[11px] text-muted-foreground" data-testid={`theme-rank-${tone}-${i}`}>
                  <summary className="flex min-h-[44px] cursor-pointer items-center underline underline-offset-2 lg:min-h-0">How it is ranked</summary>
                  <p className="mt-1">Rank {t.conviction} of 100: up to 60 points for how unusual the move is and up to 40 for how long it has held, from the q values in the line above. The points are hand-set. It is not a probability.</p>
                </details>
              </article>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function RegimeSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-8 w-60" />
      </div>
      <Skeleton className="h-48 w-full" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-56" />)}
      </div>
    </div>
  );
}

// ---- helpers ----

/** What the empty list of lasting trends says: how long the longest run so far is, from the readings on the page. */
function lastingEmpty(axes: AxisSummary[]): string {
  const longest = Math.max(0, ...axes.flatMap((a) => a.readings.map((r) => r.persistenceDays)));
  return `No lasting trend passes the corrected test. ${rotationStage(longest) === "not_started" ? "None has started in this window." : `The longest run in this window is ${longest} ${longest === 1 ? "session" : "sessions"}.`}`;
}

function titleCaseFromCopy(copy: string): string {
  return copy
    .split("-")
    .map((w) => w === "on" || w === "off" || w === "led" ? w : w.charAt(0).toUpperCase() + w.slice(1))
    .join("-");
}

function axisBadgeProps(a: AxisSummary): { tone: string; Icon: typeof TrendingUp; label: string } {
  const pos = a.direction > 0;
  const zero = a.direction === 0;
  const copy = axisWord(a.axis, a.direction);
  const tone = zero
    ? "border-border/60 bg-card/50 text-muted-foreground"
    : pos
      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
      : "border-red-500/40 bg-red-500/10 text-red-400";
  return { tone, Icon: pos ? TrendingUp : zero ? Activity : TrendingDown, label: zero ? a.label.toLowerCase() : copy };
}
