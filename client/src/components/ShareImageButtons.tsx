// "Copy image" and "Save image" for one block of the desk (owner direction, 2026-12-06). `card` builds the
// picture's content at the moment of the click, so it always carries the figures on screen. Content:
// shared/shareCard.ts; drawing: client/src/lib/shareImage.ts.
import { useEffect, useState } from "react";
import type { ShareCard } from "@shared/shareCard";
import { copyShareCard, saveShareCard } from "@/lib/shareImage";

const BTN = "inline-flex min-h-[44px] items-center rounded border border-border/60 px-2.5 text-xs text-muted-foreground hover:text-foreground lg:min-h-0 lg:py-1";

export default function ShareImageButtons({ card, testId }: { card: () => ShareCard | null; testId: string }) {
  const [said, setSaid] = useState("");
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(""), 6000); return () => clearTimeout(t); }, [said]);
  const run = async (how: "copy" | "save") => {
    const c = card();
    if (!c) { setSaid("Nothing to copy yet."); return; }
    if (how === "save") { try { await saveShareCard(c); setSaid("Saved to your downloads."); } catch { setSaid("Could not make the image."); } return; }
    const r = await copyShareCard(c);
    setSaid(r === "copied" ? "Copied. Paste it into Discord or any chat." : r === "saved" ? "This browser cannot copy images, so it was saved to your downloads." : "Could not make the image.");
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5" data-testid={testId}>
      <button type="button" className={BTN} onClick={() => void run("copy")} data-testid={`${testId}-copy`}>Copy image</button>
      <button type="button" className={BTN} onClick={() => void run("save")} data-testid={`${testId}-save`}>Save image</button>
      <span role="status" aria-live="polite" className="text-xs text-muted-foreground" data-testid={`${testId}-said`}>{said}</span>
    </span>
  );
}
