// Tap a level's name to read what it is (owner, 2026-12-06). The words come from shared/levelGlossary.ts.
// A name the glossary does not know is drawn as plain text: no dead taps.
import { useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { defineLevel } from "@shared/levelGlossary";
import { levelOtherName, type LevelCalc } from "@shared/levelPlainName";

// Board E's look for the sheet (owner, 2026-12-12; the board's "Define" artboard): the name in poster capitals, the
// price large in the level's role colour (the SNIPR rows' own colours, index.css "bc-define"), and a full-width
// "Got it" beside the corner X. A name with no role takes the colour its caller drew it in, else amber.
const roleOf = (name: string): "ceiling" | "turning-point" | "floor" | null =>
  /^CEILING\b/.test(name) ? "ceiling" : /^TURNING POINT\b/.test(name) ? "turning-point" : /^FLOOR\b/.test(name) ? "floor" : null;

export default function DefineLevel({ label, value, sub, color, dense = false, wrap = false, calc, children }: {
  /** Which calculation this ceiling or floor is drawn from ("side": call-side and put-side strikes; "net": the largest
   *  net-positive strike), so the sheet names it rightly. Left out, a ceiling or floor shows no other name. */
  calc?: LevelCalc;
  /** The level's name as drawn. */
  label: string;
  /** Its price, already formatted, and the distance from the current price. */
  value?: string; sub?: string;
  color?: string;
  /** For rows under 20 px tall (the gamma map): 3 px of padding and a 24 px minimum height, so the box reaches at most 3 px into the rows above and below. Default 6 px. */
  dense?: boolean;
  /** The button is a block that holds the whole chip (name and number), so its box is the chip: no padding trick, nothing to overlap. The caller underlines the name itself. */
  wrap?: boolean;
  /** What to draw in place of the label text (defaults to the label). */
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const d = defineLevel(label);
  if (!d) return <>{children ?? label}</>;
  const role = roleOf(d.name);
  // The level's other name, one tap from the face (owner review, December 20, 2026, R-S3; shared/levelPlainName.ts).
  const other = levelOtherName(d.name, calc);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        // A word inside text is an inline target. Without this the site's touch rule (index.css) forces every button to
        // 44 x 44 px on a phone, which blew a 10 px mark up to a 44 px row (seen live on the Signals tiles: 100 x 44).
        data-tap-exempt
        // The words can be 10 px tall. Padding makes the button itself at least 24 px tall and wide (the UX audit measures the
        // real box), and an equal negative margin cancels it in the flow, so the layout does not move.
        className={`${wrap ? "block w-full py-0" : `inline-block min-w-[24px] underline decoration-dotted decoration-muted-foreground/60 underline-offset-[3px] hover:decoration-primary ${dense ? "-my-[3px] min-h-[24px] py-[3px]" : "-my-[6px] py-[6px]"}`} cursor-help appearance-none border-0 bg-transparent px-0 text-left font-[inherit] tracking-[inherit] [text-transform:inherit] text-inherit focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary`}
        aria-label={`What ${d.name.toLowerCase()} means`}
        data-testid={`define-level-${d.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
      >
        {children ?? label}
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          className={`bc-define${role ? ` bc-define--${role}` : ""} mx-auto max-w-xl rounded-t-2xl border-x border-primary/30 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4`}
          style={!role && color ? ({ "--bc-define-accent": color, "--bc-define-ink": color } as React.CSSProperties) : undefined}
          data-testid="define-level-sheet"
          data-role={role ?? "none"}
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-muted-foreground/30" aria-hidden />
          {/* Right padding keeps the price clear of the sheet's close button, which is 45 px wide on a phone (seen live twice: 36 px of padding still overlapped by 4 px). */}
          <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1 pr-14">
            <SheetTitle className="bc-poster bc-define-name min-w-0 text-foreground">{d.name}</SheetTitle>
            {value ? (
              <div className="flex flex-col items-end gap-0.5 text-right">
                <span className="bc-poster bc-define-price" data-testid="define-level-price">{value}</span>
                {sub ? <span className="text-xs text-muted-foreground">{sub} from the price</span> : null}
              </div>
            ) : null}
          </div>
          <SheetDescription className="mt-3 text-[15px] leading-relaxed text-foreground">{d.means}</SheetDescription>
          <dl className="mt-4 space-y-3 text-[13px] leading-relaxed">
            {other && (
              <div data-testid="define-level-term">
                <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">{other.label}</dt>
                <dd className="mt-0.5 font-medium text-foreground">{other.value}</dd>
              </div>
            )}
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Where the number comes from</dt>
              <dd className="mt-0.5 text-foreground/90">{d.from}</dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">What it is not</dt>
              <dd className="mt-0.5 text-foreground/90">{d.not}</dd>
            </div>
          </dl>
          {/* The corner X stays; this is the same close, where a thumb reaches it. */}
          <button type="button" onClick={() => setOpen(false)} className="bc-poster bc-define-ok mt-5" data-testid="define-level-got-it">Got it</button>
        </SheetContent>
      </Sheet>
    </>
  );
}
