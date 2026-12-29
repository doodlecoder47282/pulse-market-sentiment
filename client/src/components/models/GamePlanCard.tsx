/**
 * GamePlanCard.tsx — the Game plan on each Models view (owner, Sunday, December 13, 2026): his friend's weekly plan
 * layout, filled from what the tab already computes (shared/gamePlan.ts, rules in shared/gamePlanRules.ts).
 *
 * Straight alpha: the face is the window and its read time, the state chip, three tiles (hold line, ceiling, floor),
 * the set chip, the priced move, the two option-priced odds bands and the dealer line; at most
 * 40 words in every state (tested). The ladders, one expiry's levels under their own set chip, and the timing line when the test passed are their own measured
 * part (data-word-budget="ladders"). Everything else, every input with its read time and every rule, is in the one
 * Details and in Copy for AI. Words come only from shared/gamePlan.ts.
 */
import LevelSetChip from "@/components/levels/LevelSetChip";
import LevelSetChips from "@/components/levels/LevelSetChips";
import { useContext, useMemo } from "react";
import { PageStateSaid } from "./pageStateSaid";
import CardDetails from "@/components/CardDetails";
import { Card, CardContent } from "@/components/ui/card";
import { faceText, gamePlanAi, gamePlanDetails, gamePlanFace, ladderPart, type GamePlan } from "@shared/gamePlan";
import { keptRead } from "@shared/keptRead";
import type { PlanView } from "@shared/gamePlanRules";
import { planShape, planStandIn, shapeId } from "@shared/modelsStandIn";
import { readAtText } from "@shared/signalsCompact";
import LevelActionLabels, { LevelActionRoom } from "./LevelActionLabels";
import type { LevelActionsReply } from "@shared/levelActionRules";
import CardGhost, { useKeepShape, useShapeIn } from "./CardGhost";

const CHIP = "inline-flex min-h-[22px] items-center rounded border px-1.5 py-0.5 text-[11px] leading-tight";
const QUIET = `${CHIP} border-border/50 text-muted-foreground`;
const WARN = `${CHIP} border-amber-500/40 text-amber-300`;
// The share card's colours (owner review, Sunday, December 20, 2026, R-M11): calls blue, puts amber, the hold line
// white, max pain violet; the same tokens the picture draws with (--bc-call, --bc-put).
const TONE_TEXT: Record<string, string> = { call: "text-[rgb(var(--bc-call))]", put: "text-[rgb(var(--bc-put))]", hold: "text-foreground", pain: "text-violet-300" };
const TONE_EDGE: Record<string, string> = { call: "border-l-[rgb(var(--bc-call))]", put: "border-l-[rgb(var(--bc-put))]", hold: "border-l-foreground/70" };

/** While it reads: the plan in the state it will most likely draw, unseen, so the chart below does not jump. */
function PlanLoading({ view, viewWord }: { view: PlanView; viewWord: string }) {
  const i = useShapeIn();
  const shape = planShape(view, i);
  const plan = useMemo(() => planStandIn(view, shape), [view, shape]);
  return <CardGhost key={view} card="models-game-plan" title="Game plan" words={`reading the ${viewWord} view…`} shape={shape}><GamePlanCard plan={plan} view={view} viewWord={viewWord} standIn /></CardGhost>;
}

export default function GamePlanCard({ plan, view, failed, loading, viewWord, standIn = false }: {
  plan: GamePlan | null | undefined;
  /** The view asked for (the plan names its own once it is read). */
  view: PlanView;
  failed?: string | null;
  loading?: boolean;
  /** "Today", "Week", "Month", "3M": which view, for the loading line. */
  viewWord: string;
  /** Laid out for its size only (CardGhost): its state is not kept as drawn. */
  standIn?: boolean;
}) {
  const face = useMemo(() => (plan ? gamePlanFace(plan) : null), [plan]);
  const ladders = useMemo(() => (plan ? ladderPart(plan) : null), [plan]);
  // The newest read failed and the last good one is still drawn: said on the face, with the reason in Details.
  const kept = useMemo(() => (plan && face ? keptRead({ failed, readAtMs: plan.readAtMs, nowMs: Date.now(), faceText: faceText(face) }) : null), [failed, plan, face]);
  const details = useMemo(() => (plan ? [...(kept ? [kept.line] : []), ...gamePlanDetails(plan)] : []), [plan, kept]);
  const ai = useMemo(() => {
    if (!plan) return null;
    const a = gamePlanAi(plan);
    return { ...a, states: [...(kept ? [kept.chip] : []), ...(a.states ?? [])], readAt: readAtText(plan.readAtMs, plan.nowMs) };
  }, [plan, kept]);

  // A phone's Models bar says the page's state once; a word of the plan's own (partial, stale) stays.
  const said = useContext(PageStateSaid);
  useKeepShape(shapeId("plan", view), plan && !standIn ? plan.state : null);

  if (!plan && loading && !failed) return <PlanLoading view={view} viewWord={viewWord} />;
  if (!plan || !face || !ladders) {
    return (
      <Card data-card="models-game-plan" data-testid="models-game-plan" data-state="unavailable">
        <CardContent className="p-3 text-[12px] text-muted-foreground sm:p-4">
          <span className="font-semibold text-foreground">Game plan</span>{" "}
          {failed ? `not read: ${failed}` : "not read"}
        </CardContent>
      </Card>
    );
  }
  const ladderOn = !!(ladders.up || ladders.down);
  return (
    <Card data-card="models-game-plan" data-testid="models-game-plan" data-state={plan.state} data-view={plan.view} data-window={plan.window.key} data-fixture={(plan as any).fixture ?? undefined}>
      {/* From 1920 px the face and the routes sit side by side, so the card's width is used and its lines stay short. */}
      <CardContent className="space-y-3 p-3 sm:p-4 wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-6 wide:gap-y-3 wide:space-y-0 wide:[&>*]:min-w-0">
        <div className="space-y-1" data-word-budget="face">
          <h3 className="text-[15px] font-semibold leading-snug text-foreground" data-testid="game-plan-title">{face.title}</h3>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[12px] tabular-nums text-muted-foreground" data-testid="game-plan-sub">{face.sub}</span>
            {kept && <span className={WARN} data-testid="game-plan-kept">{kept.chip}</span>}
            {face.chips.filter((c) => !said.includes(c)).map((c) => <span key={c} className={c === "partial" || c === "last session" ? QUIET : WARN} data-testid="game-plan-chip">{c}</span>)}
            {!face.notRead && !!face.sets?.length && <div data-testid="game-plan-set"><LevelSetChips groups={face.sets} nameOnly testId="game-plan-set-chip" /></div>}
          </div>
        </div>

        {face.notRead ? (
          <p className="text-[13px] text-amber-300" data-testid="game-plan-not-read">{face.notRead}</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2" data-testid="game-plan-tiles">
              {face.tiles.map((t) => (
                <div key={t.name} className={`min-w-0 rounded-lg border border-l-2 border-border/50 px-2.5 py-2 ${t.tone ? TONE_EDGE[t.tone] : ""}`} data-level={t.name} data-tone={t.tone}>
                  <div className="truncate text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{t.name}</div>
                  <div className={`font-mono text-lg font-semibold leading-tight tabular-nums ${t.value === "none" ? "text-muted-foreground" : t.tone ? TONE_TEXT[t.tone] : "text-foreground"}`}>{t.value}</div>
                  {t.note && <div className="text-[11px] leading-snug text-muted-foreground" data-testid="game-plan-tile-note">{t.note}</div>}
                </div>
              ))}
            </div>
            <div className="bc-even-digits space-y-1 text-[13px] leading-snug text-foreground/90">
              {face.move && <p className="tabular-nums" data-testid="game-plan-move">{face.move}</p>}
              {face.odds && <p className="tabular-nums" data-testid="game-plan-odds">{face.odds}</p>}
              <p className={plan.dealer.sign === -1 ? "text-amber-200" : "text-muted-foreground"} data-testid="game-plan-dealer">{face.dealer}</p>
            </div>
          </>
        )}

        {/* Rule labels on the levels: personal edition only (the server sends null elsewhere). Their words stay out of this
            card's face, its Details, Copy for AI and its picture. */}
        {standIn ? <LevelActionRoom view={view} /> : <LevelActionLabels actions={(plan as { actions?: LevelActionsReply | null }).actions} />}

        {/* The ladders: their own measured part (as the Signals Today card's sheet). */}
        {ladderOn && (
          <div className="space-y-1 rounded-lg border border-border/40 px-2.5 py-2 font-mono text-[12px] tabular-nums leading-snug" data-word-budget="ladders" data-testid="game-plan-ladders">
            {ladders.up && <p className="break-words text-emerald-200/90" data-testid="game-plan-ladder-up">{ladders.up}</p>}
            {ladders.down && <p className="break-words text-rose-200/90" data-testid="game-plan-ladder-down">{ladders.down}</p>}
            {/* One expiry's levels: another set than the tiles, so its own line and its own chip. */}
            {ladders.expiry && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border/40 pt-1.5">
              <p className="font-sans text-foreground/90" data-testid="game-plan-expiry">
                {face.expiryParts ? face.expiryParts.map((x, k) => <span key={k} className={x.tone ? `font-semibold ${TONE_TEXT[x.tone]}` : undefined}>{x.t}</span>) : ladders.expiry}
              </p>
              {ladders.expirySet && <div data-testid="game-plan-expiry-set"><LevelSetChip set={ladders.expirySet.set} takenAtMs={ladders.expirySet.takenAtMs} expiry={plan.expiry.iso} nameOnly className="font-sans" testId="game-plan-expiry-set-chip" /></div>}
              </div>
            )}
            {ladders.timing && <p className="font-sans text-foreground/90" data-testid="game-plan-timing">{ladders.timing}</p>}
          </div>
        )}

        <CardDetails id={`models-game-plan-${plan.view}`} lines={details} ai={ai ?? undefined} className="[&>button]:min-h-[44px] lg:[&>button]:min-h-[24px] wide:col-span-2" />
      </CardContent>
    </Card>
  );
}
