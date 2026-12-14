// "Copy image" on the Models tab's head (owner, Sunday, December 13, 2026): one clean picture of the week board to
// paste into a chat. The content is shared/weekBoard.ts weekImageSpec (the same faces the week cards draw); the drawing
// and the hand-over are client/src/lib/weekBoardImage.ts. The board is read at the click when the page does not hold a
// fresh copy, so the button works from any Models view. A short line says what happened.
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Image as ImageIcon, X } from "lucide-react";
import { weekImageSpec } from "@shared/weekBoard";
import { SHARE_SAID, shareWeekBoard, type ShareOutcome } from "@/lib/weekBoardImage";
import { fetchWeekBoard } from "./weekBoardData";
import { useIsDemo } from "@/lib/useEdition";

export default function WeekImageButton() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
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
  const run = async () => {
    if (busy) return;
    setBusy(true); setSaid(null);
    const out = await shareWeekBoard(fetchWeekBoard(qc).then(weekImageSpec), setShown, { keepCanvas: demo }).catch((): ShareOutcome => "failed");
    setSaid(out); setBusy(false);
  };
  return (
    <span className="relative inline-flex" data-testid="models-week-image">
      <button type="button" onClick={() => void run()} disabled={busy} data-testid="models-week-image-copy" aria-label="Copy an image of the week board"
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border/60 px-3 text-[12px] font-mono uppercase tracking-wider text-muted-foreground transition hover:border-border hover:text-foreground disabled:opacity-50 lg:min-h-[36px] lg:text-[13px]">
        <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
        {busy ? "Making image" : "Copy image"}
      </button>
      <span role="status" aria-live="polite" data-testid="models-week-image-said" data-outcome={said ?? undefined}
        className={said ? "absolute left-0 top-full z-20 mt-1 whitespace-nowrap rounded-md border border-border/60 bg-background px-2 py-1 text-[13px] text-foreground shadow" : "sr-only"}>
        {said ? SHARE_SAID[said] : ""}
      </span>
      {shown && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/90 p-4" data-testid="models-week-image-shown" data-no-swipe="">
          <img src={shown} alt="The week board image" className="max-h-[80vh] max-w-full rounded-md" />
          <button type="button" onClick={() => setShown(null)} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border/60 px-3 text-[13px] text-foreground">
            <X className="h-4 w-4" aria-hidden="true" /> Close
          </button>
        </div>
      )}
    </span>
  );
}
