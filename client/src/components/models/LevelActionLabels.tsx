/**
 * LevelActionLabels.tsx: the rule labels on the Game plan's levels ("rule: buy zone", "rule: sell zone", "rule: watch";
 * review item R-M10), PERSONAL edition only: the server sends null in every other edition and nothing is drawn.
 *
 * Every word and rule comes from shared/levelActionRules.ts. The face is one row per level (its name and price, its
 * label, where the label ends), at most 40 words; a tap opens the rule, its limit and its record. The whole part is left
 * out of the card's picture (data-bc-image-skip) and is never registered with Copy for AI: labels are not shared.
 */
import { useEffect, useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { ACTION_NOTE, actionDetail, actionFailText, actionHead, actionLevelText, type LevelActionRow, type LevelActionsReply } from "@shared/levelActionRules";

// The tiles' colours (GamePlanCard.tsx): the ceiling in the call blue, the floor in the put amber, the turning point white.
const EDGE: Record<LevelActionRow["role"], string> = {
  ceiling: "border-l-[rgb(var(--bc-call))]", floor: "border-l-[rgb(var(--bc-put))]", hold: "border-l-foreground/70", pocket: "border-l-muted-foreground/60",
};
const TEXT: Record<LevelActionRow["role"], string> = {
  ceiling: "text-[rgb(var(--bc-call))]", floor: "text-[rgb(var(--bc-put))]", hold: "text-foreground", pocket: "text-foreground",
};
const BOX = "rounded-lg border border-l-2 border-border/50";
const ROOM_KEY = (view: string) => `batcave:rule-labels:${view}`;

function Row({ row, view }: { row: LevelActionRow; view: LevelActionsReply["view"] }) {
  const [open, setOpen] = useState(false);
  const body = useId();
  const fail = actionFailText(row);
  return (
    <div className={`${BOX} ${EDGE[row.role]}`} data-testid={`level-action-${row.role}`} data-kind={row.kind}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={body} data-testid={`level-action-toggle-${row.role}`}
        className="flex min-h-[52px] w-full items-center gap-2 px-2.5 py-1.5 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{row.name}</span>
          <span className={`block whitespace-nowrap font-mono text-[15px] font-semibold leading-tight tabular-nums ${TEXT[row.role]}`}>{actionLevelText(row)}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <span className={`whitespace-nowrap rounded border px-1.5 py-0.5 text-[12px] leading-tight ${row.kind === "watch" ? "border-border/50 text-muted-foreground" : "border-foreground/30 font-semibold text-foreground"}`}>{row.label}</span>
          {fail && <span className="whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">{fail}</span>}
        </span>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div id={body} className="space-y-1 border-t border-border/30 px-2.5 py-2 text-[12px] leading-snug text-foreground/90" data-testid={`level-action-body-${row.role}`}>
          {actionDetail(row, view).map((x) => <p key={x}>{x}</p>)}
          <p className="font-medium text-foreground" data-testid={`level-action-record-${row.role}`}>{row.record}</p>
          {row.related && <p className="text-muted-foreground">{row.related}</p>}
          <p className="text-muted-foreground">{ACTION_NOTE}</p>
        </div>
      )}
    </div>
  );
}

export default function LevelActionLabels({ actions }: { actions: LevelActionsReply | null | undefined }) {
  const view = actions?.view ?? null, count = actions?.rows.length ?? 0;
  // How many rows were drawn, for the loading card's room on this device.
  useEffect(() => {
    if (!view) return;
    try { window.localStorage.setItem(ROOM_KEY(view), String(count)); } catch { /* a convenience only */ }
  }, [view, count]);
  if (!actions) return null;
  const head = actionHead(actions);
  return (
    <section aria-label={head.title} className="space-y-1.5 wide:col-span-2" data-bc-image-skip="" data-word-budget="actions" data-testid="level-actions" data-state={actions.state}>
      <p className="flex min-h-[20px] flex-wrap items-baseline gap-x-2 text-[12px]">
        <span className="font-semibold text-foreground">{head.title}</span>
        <span className="tabular-nums text-muted-foreground" data-testid="level-actions-sub">{head.sub}</span>
      </p>
      {count > 0 && (
        <div className="grid grid-cols-1 items-start gap-1.5 md:grid-cols-2">
          {actions.rows.map((r) => <Row key={r.ruleId} row={r} view={actions.view} />)}
        </div>
      )}
    </section>
  );
}

/** The labels' room while the plan loads, as many rows as were last drawn here; nothing where none ever were. */
export function LevelActionRoom({ view }: { view: string }) {
  const n = (() => { try { const v = window.localStorage.getItem(ROOM_KEY(view)); return v == null ? null : Math.min(4, Math.max(0, Number(v) || 0)); } catch { return null; } })();
  if (n == null) return null;
  return (
    <div className="space-y-1.5 wide:col-span-2">
      <div className="min-h-[20px]" />
      {n > 0 && <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2">{Array.from({ length: n }, (_, k) => <div key={k} className={`${BOX} min-h-[54px]`} />)}</div>}
    </div>
  );
}
