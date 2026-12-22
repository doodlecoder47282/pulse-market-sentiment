// "Copy image" on the Models tab's head (owner, Sunday, December 13, 2026; redesigned Monday, December 14, 2026): one
// clean share card of the view on screen, the 0DTE, Week, Month or 3 Months board, to paste into a chat. The content is
// shared/weekBoard.ts weekImageSpec or shared/horizonBoard.ts horizonImageSpec (the same numbers the cards show); the
// drawing and the hand-over are client/src/lib/shareCardImage.ts. "Copy image" makes the 16:9 card (the default);
// "Large image" the full picture (4000 by 2600 px). The buttons follow the view on screen: none on the years zoom, and on
// SPY a disabled "Copy image: SPX only" (the boards are SPX's). The board is read at the click when the page does not hold
// a fresh copy. A short line says what happened.
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Image as ImageIcon, X } from "lucide-react";
import { weekImageSpec } from "@shared/weekBoard";
import { horizonImageSpec, type BoardHorizon } from "@shared/horizonBoard";
import type { ShareCardSpec, ShareFormat } from "@shared/shareChart";
import { SHARE_SAID, shareCard, type ShareOutcome } from "@/lib/shareCardImage";
import { fetchWeekBoard } from "./weekBoardData";
import { fetchHorizonBoard } from "./HorizonBoardCards";
import { useModels, viewWordOf } from "./modelsData";
import { useIsDemo } from "@/lib/useEdition";

const BTN = "inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border/60 px-3 text-[12px] font-mono uppercase tracking-wider text-muted-foreground transition hover:border-border hover:text-foreground disabled:opacity-50 lg:min-h-[36px] lg:text-[13px]";

export default function WeekImageButton() {
  const qc = useQueryClient();
  const { horizon, years, symbol } = useModels();
  const [busy, setBusy] = useState<ShareFormat | null>(null);
  const [said, setSaid] = useState<ShareOutcome | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  // The demo keeps the canvas for the layout scan to read back; elsewhere it is emptied once the PNG is made.
  const demo = useIsDemo();
  // The press-and-hold picture's object URL is given back when it is closed, replaced, or the button leaves the page.
  const shownRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = shownRef.current;
    if (prev && prev !== shown) URL.revokeObjectURL(prev);
    shownRef.current = shown;
  }, [shown]);
  useEffect(() => () => { if (shownRef.current) URL.revokeObjectURL(shownRef.current); }, []);
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(null), 6000); return () => clearTimeout(t); }, [said]);
  const specOf = (format: ShareFormat): Promise<ShareCardSpec> => (horizon === "weekly"
    ? fetchWeekBoard(qc).then((b) => weekImageSpec(b, format))
    : fetchHorizonBoard(qc, horizon as BoardHorizon).then((b) => horizonImageSpec(b, format)));
  const run = async (format: ShareFormat) => {
    if (busy) return;
    setBusy(format); setSaid(null);
    const out = await shareCard(specOf(format), setShown, { keepCanvas: demo }).catch((): ShareOutcome => "failed");
    setSaid(out); setBusy(null);
  };
  const word = viewWordOf(horizon);
  // The years zoom has no board of its own: no button there, rather than another view's picture (owner, Monday,
  // December 14, 2026, 1:43 AM ET: "when copy of image from models on 3 month the output is only week").
  if (years) return null;
  // The boards are the S&P 500 index's (SPX): on SPY the buttons say so and make nothing, never an SPX picture unasked.
  const spxOnly = symbol !== "^GSPC";
  return (
    <span className="relative inline-flex gap-1.5" data-testid="models-week-image" data-view={horizon} data-symbol={symbol}>
      <button type="button" onClick={() => void run("card")} disabled={!!busy || spxOnly} data-testid="models-week-image-copy" aria-label={spxOnly ? "Copy image covers SPX only: switch to SPX" : `Copy an image of the ${word} board`} title={spxOnly ? "The boards cover SPX only" : `Copy the ${word} board as an image`} className={BTN}>
        <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
        {busy === "card" ? "Making image" : spxOnly ? "Copy image: SPX only" : `Copy ${word} image`}
      </button>
      {!spxOnly && (
        <button type="button" onClick={() => void run("full")} disabled={!!busy} data-testid="models-week-image-full" aria-label={`Copy the large image of the ${word} board`} title={`Copy the ${word} board as a large image`} className={BTN}>
          {busy === "full" ? "Making image" : "Large image"}
        </button>
      )}
      <span role="status" aria-live="polite" data-testid="models-week-image-said" data-outcome={said ?? undefined}
        className={said ? "absolute left-0 top-full z-20 mt-1 whitespace-nowrap rounded-md border border-border/60 bg-background px-2 py-1 text-[13px] text-foreground shadow" : "sr-only"}>
        {said ? SHARE_SAID[said] : ""}
      </span>
      {shown && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/90 p-4" data-testid="models-week-image-shown" data-no-swipe="">
          <img src={shown} alt={`The ${word} board image`} className="max-h-[80vh] max-w-full rounded-md" />
          <button type="button" onClick={() => setShown(null)} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border/60 px-3 text-[13px] text-foreground">
            <X className="h-4 w-4" aria-hidden="true" /> Close
          </button>
        </div>
      )}
    </span>
  );
}
