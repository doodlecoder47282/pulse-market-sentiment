/**
 * OpeningReadCard.tsx — the 0DTE opening re-read on the Models tab's Today view (owner, 2026-12-12).
 *
 * Straight alpha: the face is the state, the four levels, one line against the pre-market map, the named flags,
 * the VIX and 10-year line with its read time, and "in testing" with its n. Every word is built by
 * shared/openingRead.ts openingFace (at most 40 with Details closed, tested per state); the method, every read,
 * the inputs and every rule in plain words are in the one Details (openingDetails) and in Copy for AI.
 * The levels on the chart move with it: ModelsPanel lays the re-read's ceiling, floor and turning point over the
 * Today levels (applyOpeningRead).
 *
 * Look (owner, 2026-12-12 polish): the shared glass Card; the state as a title with six small steps filled as the
 * marks are read (a lock once the map is locked); the four levels as tiles like Heatseeker's header (2 by 2 on a
 * phone, 4 across from 640 px); the flags as state chips (contested in amber, the flow level quiet); the VIX and
 * 10-year as one quiet row with its context flags as quiet chips. Words are the face's own, never added to.
 */
import LevelSetChip from "@/components/levels/LevelSetChip";
import { levelCalcName } from "@shared/levelPlainName";
import { useMemo } from "react";
import CardDetails from "@/components/CardDetails";
import { Card, CardContent } from "@/components/ui/card";
import { faceText, markIndexOf, openingDetails, openingFace, type LevelsLike, type OpeningView } from "@shared/openingRead";
import { openingShape, openingShapeOf, openingStandIn, shapeId } from "@shared/modelsStandIn";
import { keptRead } from "@shared/keptRead";
import { readAtText } from "@shared/signalsCompact";
import CardGhost, { useKeepShape, useShapeIn } from "./CardGhost";

const TONE: Record<OpeningView["state"], string> = {
  closed: "text-foreground",
  before: "text-foreground",
  rereading: "text-sky-300",
  locked: "text-emerald-300",
  moved: "text-amber-300",
  chain_not_read: "text-rose-300",
  stale: "text-amber-300",
};

/** The filled step's colour per state (solid fills: no translucent class, so no glass underlay on a 4 px bar). */
const STEP_FILL: Record<OpeningView["state"], string> = {
  closed: "bg-slate-500",
  before: "bg-slate-500",
  rereading: "bg-sky-400",
  locked: "bg-emerald-400",
  moved: "bg-amber-400",
  chain_not_read: "bg-sky-400",
  stale: "bg-amber-400",
};

const CHIP = "inline-flex min-h-[22px] items-center rounded border px-1.5 py-0.5 text-[11px] leading-tight";
const QUIET = `${CHIP} border-border/50 text-muted-foreground`;
const WARN = `${CHIP} border-amber-500/40 text-amber-300`;

/** A small padlock, stroked (no emoji, no icon font). */
function LockIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <rect x="3" y="7" width="10" height="7" rx="1.5" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
}

type Step = "read" | "missed" | "open";

/** Six steps, one per mark: read (filled), passed with no good read (amber outline), or still to come. */
function stepsOf(v: OpeningView): Step[] {
  const total = v.marksTotal || 6;
  const out: Step[] = Array.from({ length: total }, () => "open");
  const missed = new Set(v.missed.map((m) => markIndexOf(m)).filter((i): i is number => i != null));
  for (const a of v.attempts) {
    if (a.kind !== "mark") continue;
    const i = markIndexOf(a.markMin);
    if (i == null || i > total) continue;
    if (a.state === "ok") out[i - 1] = "read";
    else if (out[i - 1] !== "read") out[i - 1] = "missed";
  }
  for (const i of missed) if (i <= total && out[i - 1] !== "read") out[i - 1] = "missed";
  return out;
}

function Progress({ v }: { v: OpeningView }) {
  const steps = stepsOf(v);
  const read = steps.filter((s) => s === "read").length;
  const missed = steps.filter((s) => s === "missed").length;
  return (
    <div
      className="flex items-center gap-1"
      role="img"
      aria-label={`${read} of ${steps.length} marks read${missed ? `, ${missed} missed` : ""}`}
      data-testid="opening-read-progress"
      data-read={read}
      data-missed={missed}
    >
      {steps.map((s, i) => (
        <span
          key={i}
          className={`h-1.5 w-4 rounded-full ${s === "read" ? STEP_FILL[v.state] : s === "missed" ? "border border-amber-400" : "bg-slate-700"}`}
          data-step={s}
        />
      ))}
    </div>
  );
}

// The share card's colours, as on the Game plan's tiles (owner review, Sunday, December 20, 2026, R-M11).
const LEVEL_INK: Record<string, string> = { [levelCalcName("net-calming-above")]: "text-[rgb(var(--bc-call))]", [levelCalcName("net-calming-below")]: "text-[rgb(var(--bc-put))]" };

/** While it reads: the card in the state it will most likely draw, unseen, so nothing below it jumps. */
function OpeningLoading() {
  const i = useShapeIn();
  const shape = openingShape(i);
  const view = useMemo(() => openingStandIn(shape, i.nowMs), [shape, i.nowMs]);
  return <CardGhost card="models-opening-read" title="Opening re-read" words="reading…" shape={shape}><OpeningReadCard view={view} premarketLevels={null} standIn /></CardGhost>;
}

export default function OpeningReadCard({ view, failed, loading, premarketLevels, standIn = false }: {
  view: OpeningView | null | undefined;
  /** The route itself failed (not the chain): its message. */
  failed?: string | null;
  loading?: boolean;
  /** The Models Today levels as served (the pre-market map), for the closed and before-9:35 states. */
  premarketLevels: LevelsLike | null;
  /** Laid out for its size only (CardGhost): its state is not kept as drawn. */
  standIn?: boolean;
}) {
  const face = useMemo(() => (view ? openingFace(view, premarketLevels) : null), [view, premarketLevels]);
  const readMs = view?.shown?.readAtMs ?? view?.mapNow?.readAtMs ?? null;
  // The newest read failed and the last good one is still drawn: said on the face, with the reason in Details.
  const kept = useMemo(() => (face ? keptRead({ failed, readAtMs: readMs, nowMs: Date.now(), faceText: faceText(face) }) : null), [failed, readMs, face]);
  const details = useMemo(() => (view ? [...(kept ? [kept.line] : []), ...openingDetails(view)] : []), [view, kept]);
  const ai = useMemo(() => (face && view ? {
    title: "Opening re-read",
    order: 1,
    read: faceText(face),
    readAt: readAtText(readMs, view.nowMs),
    states: [...(kept ? [kept.chip] : []), view.state.replace(/_/g, " "), ...face.chips, ...(view.contextMissing.length ? [`${view.contextMissing.join(" and ")} not read`] : [])],
    figures: [
      ...face.levels.map((l) => ({ label: l.name, value: l.value, tag: view.inCharge ? "re-read" : "pre-market map" })),
      ...(view.record ? [{ label: "Locked levels touched", value: `${view.record.held} held, ${view.record.broke} broke`, n: view.record.touches, tag: "in testing" }] : []),
    ],
  } : null), [face, view, readMs, kept]);

  useKeepShape(shapeId("opening"), view && face && !standIn ? openingShapeOf(view, face.levels.length > 0) : null);

  if ((!view || !face) && loading && !failed) return <OpeningLoading />;
  if (!view || !face) {
    return (
      <Card data-card="models-opening-read" data-testid="models-opening-read" data-state="unavailable">
        <CardContent className="p-3 text-[12px] text-muted-foreground sm:p-4">
          <span className="font-semibold text-foreground">Opening re-read</span>{" "}
          {failed ? `not read: ${failed}` : "not read"}
        </CardContent>
      </Card>
    );
  }
  const locked = !!view.lock && (view.state === "locked" || view.state === "moved");
  const showSteps = view.state !== "closed";
  const ctxRow = face.contextRow ?? (face.context[0] ? { line: face.context[0], flags: [] } : null);
  return (
    <Card
      data-card="models-opening-read"
      data-testid="models-opening-read"
      data-state={view.state}
      data-mark={view.markIndex ?? undefined}
      data-in-charge={view.inCharge ? "1" : "0"}
      data-context-missing={view.contextMissing.join(",") || undefined}
    >
      <CardContent className="space-y-3 p-3 sm:p-4">
        {/* The state: a title (a lock once the map is locked), then the six marks as steps and the state chips. */}
        <div className="space-y-1.5">
          <h3 className={`flex min-w-0 items-center gap-1.5 text-[15px] font-semibold leading-snug ${TONE[view.state]}`} data-testid="opening-read-title">
            {locked && <LockIcon className="shrink-0" />}
            <span className="min-w-0">{face.title}</span>
          </h3>
          {(showSteps || face.chips.length > 0 || kept || face.levels.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
              {showSteps && <Progress v={view} />}
              {kept && <span className={WARN} data-testid="opening-read-kept">{kept.chip}</span>}
              {face.chips.map((c) => (
                <span key={c} className={/^stale\b/.test(c) ? WARN : QUIET} data-testid="opening-read-chip">{c}</span>
              ))}
              {face.levels.length > 0 && <span className="inline-flex" data-testid="opening-read-set"><LevelSetChip set="session" takenAtMs={readMs} state={view.state === "stale" ? "stale" : "ok"} nameOnly testId="opening-read-set-chip" /></span>}
            </div>
          )}
        </div>

        {face.levels.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="opening-read-levels">
            {face.levels.map((l) => (
              <div key={l.name} className="min-w-0 rounded-lg border border-border/50 px-2.5 py-2" data-level={l.name}>
                <div className="truncate text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{l.name}</div>
                <div className={`font-mono text-xl font-semibold leading-tight tabular-nums ${l.value === "none" ? "text-muted-foreground" : LEVEL_INK[l.name] ?? "text-foreground"}`}>{l.value}</div>
              </div>
            ))}
          </div>
        )}

        {face.levelsRead && face.levels.length > 0 && <p className="text-[12px] leading-snug text-muted-foreground" data-testid="opening-read-levels-read">Levels: {face.levelsRead}</p>}
        {face.compare && <p className="text-[13px] leading-snug text-foreground/90" data-testid="opening-read-compare">{face.compare}</p>}

        {face.flags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5" data-testid="opening-read-flags">
            {face.flags.map((f) => (
              <span key={f} className={/contested/i.test(f) ? WARN : QUIET} data-testid="opening-read-flag">{f}</span>
            ))}
          </div>
        )}

        {ctxRow && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1" data-testid="opening-read-context">
            <span className={`text-[12px] tabular-nums text-muted-foreground ${ctxRow.flags.length ? "basis-full sm:basis-auto" : ""}`}>{ctxRow.line}</span>
            {ctxRow.flags.map((f) => <span key={f} className={QUIET} data-testid="opening-read-context-flag">{f}</span>)}
          </div>
        )}

        {/* Details, with the record's n on the right (as Heatseeker's header keeps its pencil beside its Details). */}
        {/* The chip's box mirrors the Details toggle's (the same hairline, 4 px, and 44 px, or 24 px from 1024 px as index.css sets buttons), so the two stay level. */}
        <div className="flex items-start">
          <CardDetails id="models-opening-read" lines={details} ai={ai ?? undefined} className="min-w-0 flex-1 [&>button]:min-h-[44px]" />
          <div className="box-content flex min-h-[44px] shrink-0 lg:min-h-[24px] items-center border-t border-border/30 pl-4 pt-1">
            <span className={QUIET} data-testid="opening-read-testing">{face.testing}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
