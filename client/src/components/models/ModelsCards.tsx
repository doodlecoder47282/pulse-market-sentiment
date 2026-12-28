// client/src/components/models/ModelsCards.tsx
//
// The Models tab's registered cards (HMDI-3 part 3, docs/HMDI_FRAMEWORK.md section 4), as ModelsPanel.tsx drew them
// before the split, word for word, in the tab's order:
//   models-lead          the lead banner: the level nearest the price, and the next one on the other side
//   models-opening       the 0DTE opening re-read (SPX, Today view)
//   models-game-plan     the Game plan: the Hold tile, ceiling and floor, the priced move, the odds, the ladders and,
//                        on the Week view, the day-of-week timing line (SPX, not on the years zoom)
//   models-view          the model view itself (ModelsPanel.tsx ModelsViewCard: it draws the model's chart)
//   models-scorecard     Plans vs outcome: past plans graded against the session (SPX, not on the years zoom)
//   models-weekly-record what every tab's saved levels and ranges did, week by week (WeeklyRecordCard.tsx)
//   models-engine        the physics engine, in testing (SPX)
//   models-record        how the model has done: the backtest and the accuracy history (closed until asked for)
//   models-longer        longer range: the monthly and quarterly levels (closed until asked for)
//   models-cone          the multi-day forward cone (off by default; Customize, Add; owner review R-M6)
//   models-ml-lab        the ML lab (off by default; Customize, Add; owner review R-M4)
//   models-chain-audit   for options specialists: the full chain audit (closed until asked for)
// Every number comes from models/modelsData.tsx (one read per key). A card hidden or collapsed in Customize is not
// mounted, so it reads nothing; off the Models tab a card brings its own reads and says it covers the S&P 500 only.
import { lazy, Suspense } from "react";
import ErrorBoundary from "@/components/ErrorBoundary";
import QuickDetails from "@/components/QuickDetails";
import ChainAudit from "@/components/ChainAudit";
import { BacktestPanel, type BacktestHorizon } from "@/components/BacktestOverlay";
import ModelLeadBanner from "@/components/models/ModelLeadBanner";
import EngineBlock from "@/components/models/EngineBlock";
import MLAccuracyCard from "@/components/models/MLAccuracyCard";
import MultiDayCone from "@/components/models/MultiDayCone";
import PivotProjection from "@/components/models/PivotProjection";
import OpeningReadCard from "@/components/models/OpeningReadCard";
import GamePlanCard from "@/components/models/GamePlanCard";
import PlanScorecardCard from "@/components/models/PlanScorecardCard";
import type { PanelProps } from "@/workspace/registry";
import { ModelsCardShell, failedText, useModels, viewLabelOf, viewWordOf } from "./modelsData";

type CardProps = Partial<PanelProps>;

/** Why the view has no levels, in a few words, for the Nearest level card off the Models tab. */
export const leadNotBuiltWhy = (viewWord: string) => `the ${viewWord} view has no levels right now (the option chain was not read, or it names none).`;

function LeadBody() {
  const { active, livePrice, symbol, horizon, lead, data, openingReadAtMs, now, onTab, isLoading, isError } = useModels();
  if (!active || !livePrice) {
    // On the tab the control bar's own status says the build's state. Off the tab nothing else does (review of #374:
    // the card drew only its scope line), so the card says it in one line.
    if (onTab) return null;
    const state = isLoading ? "loading" : isError ? "unavailable" : "not_built";
    return (
      <p className="rounded-lg border border-border/60 px-3 py-2 text-[13px] text-muted-foreground" data-testid="models-lead-state" data-state={state}>
        <span className="font-semibold text-foreground">Nearest level</span>{" "}
        {isLoading ? "reading the model…" : isError ? "not read: the model's read failed. It is asked again by itself." : `not built: ${leadNotBuiltWhy(viewWordOf(horizon))}`}
      </p>
    );
  }
  return (
        <ErrorBoundary label="Models lead">
          <ModelLeadBanner
            symbolLabel={symbol === "^GSPC" ? "SPX" : "SPY"}
            viewLabel={viewLabelOf(horizon)}
            viewKey={horizon}
            lead={lead}
            levelSource={active.levelSource ?? null}
            status={{
              session: data!.session, stale: (data as any).stale === true, chainStale: (active as any).chainStale ?? null,
              chainAtMs: (active as any).chainAsOfMs ?? null,
              levelsAtMs: openingReadAtMs ?? (active as any).chainAsOfMs ?? active.audit.asOf * 1000, priceAtMs: livePrice.atMs, priceFrom: livePrice.from,
              // The 30-second clock that already drives "UPDATED Xm ago": the pill stops saying LIVE when the price goes old.
              nowMs: now,
            }}
          />
        </ErrorBoundary>
  );
}
/** The lead banner: the level nearest the freshest price on the page, and the next one on the other side. */
export function ModelsLeadCard({ size = null }: CardProps) {
  return <ModelsCardShell card="models-lead" onBoard={size != null}><LeadBody /></ModelsCardShell>;
}

function OpeningBody() {
  const { openingShown, openingQ, premarketLevels } = useModels();
  if (!openingShown) return null;
  return (
        <ErrorBoundary label="Opening re-read">
          <OpeningReadCard view={openingQ.data} failed={failedText(openingQ)} loading={openingQ.isLoading} premarketLevels={premarketLevels} />
        </ErrorBoundary>
  );
}
/** The 0DTE opening re-read (server/openingRead.ts): SPX, Today view only. */
export function ModelsOpeningCard({ size = null }: CardProps) {
  return <ModelsCardShell card="models-opening" onBoard={size != null}><OpeningBody /></ModelsCardShell>;
}

function GamePlanBody() {
  const { planShown, planQ, horizon } = useModels();
  if (!planShown) return null;
  return (
        <ErrorBoundary label="Game plan">
          <GamePlanCard plan={planQ.data} view={horizon} failed={failedText(planQ)} loading={planQ.isLoading} viewWord={viewWordOf(horizon)} />
        </ErrorBoundary>
  );
}
/** The Game plan for the view (server/gamePlan.ts): the Hold tile, ceiling, floor, odds, ladders and the Week's timing line. */
export function ModelsGamePlanCard({ size = null }: CardProps) {
  return <ModelsCardShell card="models-game-plan" onBoard={size != null}><GamePlanBody /></ModelsCardShell>;
}

function ScorecardBody() {
  const { planShown, scoreQ, horizon } = useModels();
  if (!planShown) return null;
  return (
        <ErrorBoundary label="Plans vs outcome">
          <PlanScorecardCard view={horizon} sc={scoreQ.data} failed={failedText(scoreQ)} readAtMs={scoreQ.dataUpdatedAt || null} loading={scoreQ.isLoading} />
        </ErrorBoundary>
  );
}
/** Plans vs outcome: the plans graded against the session, for the view. */
export function ModelsScorecardCard({ size = null }: CardProps) {
  return <ModelsCardShell card="models-scorecard" onBoard={size != null}><ScorecardBody /></ModelsCardShell>;
}

function EngineBody() {
  const { symbol, horizon } = useModels();
  // Physics engine, in testing: after the model view so it reads as secondary (SPX only in this first version).
  if (symbol !== "^GSPC") return null;
  return (
        <ErrorBoundary label="Physics engine">
          <EngineBlock horizon={horizon} />
        </ErrorBoundary>
  );
}
/** The physics engine, in testing (SPX only). */
export function ModelsEngineCard({ size = null }: CardProps) {
  return <ModelsCardShell card="models-engine" onBoard={size != null}><EngineBody /></ModelsCardShell>;
}

function RecordBody() {
  const { horizon, symbol } = useModels();
  // Answer first (master list V7): the model view is the tab's main view. Measured 2026-11-30: 3,113
  // words over 11.6 screens. The record and the longer-range tools are one tap away and start closed.
  return (
      <QuickDetails id="models-record" startClosed ownRowOpen bodyClassName="wide:grid wide:grid-cols-2 wide:items-start wide:gap-6 wide:space-y-0 wide:[&>*]:min-w-0" label="how the model has done: the backtest and the accuracy history">
        {/* Backtest accuracy overlay */}
        <BacktestPanel defaultHorizon={horizon as BacktestHorizon} />
        {/* ML Agent Scorecard: honest accuracy history */}
        <ErrorBoundary label="ML Accuracy">
          <MLAccuracyCard defaultSymbol={symbol} />
        </ErrorBoundary>
      </QuickDetails>
  );
}
/** How the model has done: the backtest and the accuracy history, closed until asked for. */
export function ModelsRecordCard({ size = null }: CardProps) {
  return <ModelsCardShell card="models-record" onBoard={size != null} scope="record"><RecordBody /></ModelsCardShell>;
}

function LongerBody() {
  const { symbol } = useModels();
  return (
      <QuickDetails id="models-longer" startClosed ownRowOpen bodyClassName="wide:[&_li]:max-w-[66ch]" label="longer range: the monthly and quarterly levels">
        {/* Pivot Point Projection: 1-2 month levels */}
        <ErrorBoundary label="Pivot Projection">
          <PivotProjection defaultSymbol={symbol} />
        </ErrorBoundary>
      </QuickDetails>
  );
}
/** Longer range: the monthly and quarterly levels, closed until asked for. */
export function ModelsLongerCard({ size = null }: CardProps) {
  return <ModelsCardShell card="models-longer" onBoard={size != null} scope="longer"><LongerBody /></ModelsCardShell>;
}

/**
 * The multi-day forward cone (10 sessions, from volatility) and the ML lab: off the default layout (owner review,
 * Sunday, December 20, 2026, R-M4 and R-M6: the ML lab is empty and the cone has not earned its place); each is a card
 * under Customize, Add, and draws as before when added.
 */
export function ModelsConeCard({ size = null }: CardProps) {
  return <ModelsCardShell card="models-cone" onBoard={size != null} scope="record"><ConeBody /></ModelsCardShell>;
}
function ConeBody() {
  const { symbol } = useModels();
  return <ErrorBoundary label="Multi-Day Cone"><MultiDayCone defaultSymbol={symbol} /></ErrorBoundary>;
}
const MLProjectionPanel = lazy(() => import("@/components/MLProjectionPanel"));
export function ModelsMlLabCard({ size = null }: CardProps) {
  return (
    <ModelsCardShell card="models-ml-lab" onBoard={size != null} scope="spx">
      <ErrorBoundary label="ML Lab"><Suspense fallback={<p className="text-sm text-muted-foreground">Loading the ML lab</p>}><MLProjectionPanel /></Suspense></ErrorBoundary>
    </ModelsCardShell>
  );
}

function ChainAuditBody() {
  return (
      <div
        className="rounded-lg border border-cyan-500/20 bg-black/30"
        data-testid="chain-audit-section"
      >
        <div className="flex items-center gap-2 border-b border-cyan-500/20 px-3 py-2 font-mono text-[11px] uppercase tracking-widest text-cyan-400/80">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse" />
          For options specialists: the full chain audit
        </div>
        {/* Closed by default: delta, vanna, charm, skew and volatility-premium tables are for a reader who knows the Greeks. */}
        <details className="p-3" data-testid="chain-audit-details">
          <summary className="cursor-pointer text-xs text-muted-foreground max-lg:-my-[7px] max-lg:py-[7px] 3xl:max-w-[66ch]">Open the detailed option tables (exposure by strike, skew, term structure, volatility premium). Nothing above depends on reading these.</summary>
          <div className="pt-3">
            <ErrorBoundary label="Chain Audit">
              <ChainAudit />
            </ErrorBoundary>
          </div>
        </details>
      </div>
  );
}
/** For options specialists: the full chain audit (its tables start closed). */
export function ModelsChainAuditCard({ size = null }: CardProps) {
  return <ModelsCardShell card="models-chain-audit" onBoard={size != null} scope="audit"><ChainAuditBody /></ModelsCardShell>;
}
