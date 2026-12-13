/**
 * OpeningReadCard.tsx — the 0DTE opening re-read on the Models tab's Today view (owner, 2026-12-12).
 *
 * Straight alpha: the face is the state, the four levels, one line against the pre-market map, the named flags,
 * the VIX and 10-year line with its read time, and "in testing" with its n. Every word is built by
 * shared/openingRead.ts openingFace (at most 40 with Details closed, tested per state); the method, every read,
 * the inputs and every rule in plain words are in the one Details (openingDetails) and in Copy for AI.
 * The levels on the chart move with it: ModelsPanel lays the re-read's ceiling, floor and turning point over the
 * Today levels (applyOpeningRead).
 */
import { useMemo } from "react";
import CardDetails from "@/components/CardDetails";
import { faceText, openingDetails, openingFace, type LevelsLike, type OpeningView } from "@shared/openingRead";
import { readAtText } from "@shared/signalsCompact";

const TONE: Record<OpeningView["state"], string> = {
  closed: "text-muted-foreground",
  before: "text-muted-foreground",
  rereading: "text-sky-300",
  locked: "text-emerald-300",
  moved: "text-amber-300",
  chain_not_read: "text-rose-300",
  stale: "text-amber-300",
};

export default function OpeningReadCard({ view, failed, loading, premarketLevels }: {
  view: OpeningView | null | undefined;
  /** The route itself failed (not the chain): its message. */
  failed?: string | null;
  loading?: boolean;
  /** The Models Today levels as served (the pre-market map), for the closed and before-9:35 states. */
  premarketLevels: LevelsLike | null;
}) {
  const face = useMemo(() => (view ? openingFace(view, premarketLevels) : null), [view, premarketLevels]);
  const details = useMemo(() => (view ? openingDetails(view) : []), [view]);
  const readMs = view?.shown?.readAtMs ?? view?.mapNow?.readAtMs ?? null;
  const ai = useMemo(() => (face && view ? {
    title: "Opening re-read",
    order: 1,
    read: faceText(face),
    readAt: readAtText(readMs, view.nowMs),
    states: [view.state.replace(/_/g, " "), ...face.chips, ...(view.contextMissing.length ? [`${view.contextMissing.join(" and ")} not read`] : [])],
    figures: [
      ...face.levels.map((l) => ({ label: l.name, value: l.value, tag: view.inCharge ? "re-read" : "pre-market map" })),
      ...(view.record ? [{ label: "Locked levels touched", value: `${view.record.held} held, ${view.record.broke} broke`, n: view.record.touches, tag: "in testing" }] : []),
    ],
  } : null), [face, view, readMs]);

  if (!view || !face) {
    return (
      <div className="rounded-lg border border-border bg-card/40 px-3 py-2 text-[12px] text-muted-foreground" data-card="models-opening-read" data-testid="models-opening-read" data-state={failed ? "unavailable" : "loading"}>
        <span className="font-semibold text-foreground">Opening re-read</span>{" "}
        {failed ? `not read: ${failed}` : loading ? "reading…" : "not read"}
      </div>
    );
  }
  return (
    <div
      className="space-y-1 rounded-lg border border-border bg-card/40 px-3 py-2 text-[12px]"
      data-card="models-opening-read"
      data-testid="models-opening-read"
      data-state={view.state}
      data-mark={view.markIndex ?? undefined}
      data-in-charge={view.inCharge ? "1" : "0"}
      data-context-missing={view.contextMissing.join(",") || undefined}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className={`text-[13px] font-semibold ${TONE[view.state]}`} data-testid="opening-read-title">{face.title}</span>
        {face.chips.map((c) => (
          <span key={c} className="rounded border border-border/50 px-1.5 text-[11px] text-muted-foreground" data-testid="opening-read-chip">{c}</span>
        ))}
      </div>
      {face.levels.length > 0 && (
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[12px]" data-testid="opening-read-levels">
          {face.levels.map((l) => (
            <span key={l.name} data-level={l.name}><span className="text-muted-foreground">{l.name}</span> <span className="font-semibold text-foreground">{l.value}</span></span>
          ))}
        </div>
      )}
      {face.compare && <p className="text-foreground/90" data-testid="opening-read-compare">{face.compare}</p>}
      {face.flags.length > 0 && <p className="text-amber-200/90" data-testid="opening-read-flags">{face.flags.join(" · ")}</p>}
      {face.context.map((c) => <p key={c} className="font-mono text-[11px] text-muted-foreground" data-testid="opening-read-context">{c}</p>)}
      <p className="text-[11px] text-muted-foreground" data-testid="opening-read-testing">{face.testing}</p>
      <CardDetails id="models-opening-read" lines={details} ai={ai ?? undefined} />
    </div>
  );
}
