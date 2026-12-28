// The set-and-time chip beside a group of levels (owner review, December 20, 2026, R-X1): which set the levels belong
// to and when it was read, Eastern with the full date. "Session set · 9:35 AM ET, Dec 21, 2026".
//
// One component for every tab. The words come from shared/levelBook.ts (levelSetChip, levelSetSheet), the set labels
// from the one naming table (shared/levelPlainName.ts). The chip is a button: a tap opens the definition sheet (the
// sheet DefineLevel opens for a level's name) with what the set counts, when it was read with the full date, and how
// often it is worked out again. Its tone follows the read's state: a last-session read is never in the current tone.
import { useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { levelSetChip, levelSetSheet, setStateAt, type LevelSetState } from "@shared/levelBook";
import { levelSetLabel, type LevelSetId } from "@shared/levelPlainName";

const TONE: Record<LevelSetState, string> = {
  ok: "border-sky-400/30 bg-sky-400/[0.07] text-sky-100/90",
  last_session: "border-border/60 bg-white/[0.04] text-muted-foreground",
  stale: "border-amber-400/40 bg-amber-400/[0.08] text-amber-200",
  not_read: "border-amber-400/40 bg-amber-400/[0.08] text-amber-200",
};
const DOT: Record<LevelSetState, string> = { ok: "bg-sky-300", last_session: "bg-slate-400", stale: "bg-amber-300", not_read: "bg-amber-300" };

export default function LevelSetChip({ set, takenAtMs, replyAtMs, note, state = "ok", reason, expiry, from, nameOnly = false, onBright = false, className = "", testId = "level-set-chip" }: {
  set: LevelSetId;
  /** When the data behind the levels was read: epoch ms or seconds. Null: the chip says "not read". */
  takenAtMs: number | null | undefined;
  /** The desk's own reply time, used only when the option data came with no time of its own; the chip's sheet says so. */
  replyAtMs?: number | null;
  /** One more sentence for the sheet: a level on the card that counts something else. */
  note?: string | null;
  state?: LevelSetState;
  /** Why the set was not read, for the sheet. */
  reason?: string | null;
  expiry?: string | null;
  /** Whose options these are, when they are not the ticker on screen's own ("SPY" on an S&P 500 card). */
  from?: string | null;
  /** For a face that already shows the read's age in a state chip beside this one and has no words to spare: the set's
   *  name alone on the face; the time and full date are in the sheet the chip opens. */
  nameOnly?: boolean;
  /** On a bright band (the Nearest level card): a dark pill with white words, so it can be read there. */
  onBright?: boolean;
  className?: string;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const replied = takenAtMs == null && replyAtMs != null, at = takenAtMs ?? replyAtMs ?? null;
  const text = levelSetChip(set, at, state, from);
  const shown: LevelSetState = /not read$/.test(text) ? "not_read" : setStateAt(state, at, Date.now());
  const sheet = levelSetSheet(set, at, shown, reason, expiry, from, { replied, note });
  return (
    <>
      <button
        type="button" onClick={() => setOpen(true)} data-tap-exempt
        aria-label={`${text}${replied ? " (the desk's reply time)" : ""}. What this set counts`}
        className={`-my-[9px] inline-flex min-h-[44px] max-w-full items-center py-[9px] text-left lg:my-0 lg:min-h-[26px] lg:py-0 ${className}`}
        data-testid={testId} data-level-set={set} data-state={shown} data-taken-at={text}
      >
        {/* The pill is 26 px tall; on a phone the button around it is 44 px, and the margin takes the difference back. */}
        <span className={`inline-flex min-h-[26px] max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[13px] font-medium leading-tight tabular-nums shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] hover:brightness-125 ${onBright ? "border-white/25 bg-black/65 text-white" : TONE[shown]}`}>
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[shown]}`} aria-hidden="true" />
        <span className="min-w-0">{nameOnly ? `${from ? `${from} ` : ""}${levelSetLabel(set)}` : text}</span>
        </span>
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="bc-define mx-auto max-w-xl rounded-t-2xl border-x border-primary/30 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4" data-testid="level-set-sheet" data-level-set={set}>
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-muted-foreground/30" aria-hidden />
          <div className="pr-14">
            <SheetTitle className="bc-poster bc-define-name min-w-0 text-foreground">{sheet.title}</SheetTitle>
            <p className="mt-1 text-[13px] tabular-nums text-muted-foreground" data-testid="level-set-sheet-when">{sheet.when}</p>
          </div>
          <SheetDescription className="mt-3 text-[15px] leading-relaxed text-foreground">{sheet.counts}</SheetDescription>
          <dl className="mt-4 space-y-3 text-[13px] leading-relaxed">
            {sheet.state && (
              <div>
                <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">State of this read</dt>
                <dd className="mt-0.5 text-foreground/90">{sheet.state}</dd>
              </div>
            )}
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">How often it is worked out</dt>
              <dd className="mt-0.5 text-foreground/90">{sheet.recalc}</dd>
            </div>
          </dl>
          <button type="button" onClick={() => setOpen(false)} className="bc-poster bc-define-ok mt-5" data-testid="level-set-sheet-got-it">Got it</button>
        </SheetContent>
      </Sheet>
    </>
  );
}
