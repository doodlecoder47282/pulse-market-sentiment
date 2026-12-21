// One way to hand a picture over, for every "Copy image" on the site: the Models share card (shareCardImage.ts) and
// any card (cardImage.ts). First found in the week board's button (PR #376) and moved here so both use one path.
//
// The picture is a promise, so the click itself starts the clipboard write as Safari requires (a ClipboardItem built
// in the click with the PNG still being made). It is handed over by the first way that works:
//   1. the image clipboard (navigator.clipboard.write with a ClipboardItem), on a desktop or mobile browser that has it;
//   2. the share sheet with the PNG as a file (navigator.share), first in the iPhone app shell, and where 1 failed;
//   3. a download; in the app shell, where a download goes nowhere, the picture is shown to press and hold (`show`).
import { isNativeApp } from "@/lib/queryClient";
import { CARD_IMAGE_SAID } from "@shared/cardImage";

export type ShareOutcome = "copied" | "shared" | "closed" | "saved" | "shown" | "failed";
/** The short line said after each outcome. */
export const SHARE_SAID: Record<ShareOutcome, string> = CARD_IMAGE_SAID;

/** A canvas as a PNG (or another type the browser makes); rejects when the browser gives nothing back. */
export const toBlob = (canvas: HTMLCanvasElement, type = "image/png", quality?: number) => new Promise<Blob>((res, rej) => {
  try { canvas.toBlob((b) => (b ? res(b) : rej(new Error("no image"))), type, quality); } catch (e) { rej(e); }
});

/** Give the canvas's memory back (a 4000 by 2600 canvas holds about 40 MB). */
export function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  try { if (canvas) { canvas.width = 0; canvas.height = 0; } } catch { /* nothing to free */ }
}

export function download(blob: Blob, file: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = file;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The picture being made: its PNG and the file name it is shared and saved under. */
export interface MadeImage { blob: Blob; file: string }

/**
 * Hands over the picture `made` (see the top of this file). `done` is told the outcome before it is returned (the
 * scan's hooks keep it). A picture that fails to be made is "failed" on every path, never an unhandled rejection.
 */
export async function handOverImage(made: Promise<MadeImage>, show?: (url: string) => void, done: (o: ShareOutcome) => void = () => {}): Promise<ShareOutcome> {
  const blob = made.then((r) => r.blob);
  // Whichever path runs, a failed render is answered below; it must never surface as an unhandled rejection.
  blob.catch(() => {});
  const end = (o: ShareOutcome): ShareOutcome => { done(o); return o; };
  const native = isNativeApp();
  if (!native) {
    try {
      const Item = (window as unknown as { ClipboardItem?: new (items: Record<string, Promise<Blob> | Blob>) => ClipboardItem }).ClipboardItem;
      if (Item && navigator.clipboard && typeof navigator.clipboard.write === "function") {
        await navigator.clipboard.write([new Item({ "image/png": blob })]);
        return end("copied");
      }
    } catch { /* the share sheet next */ }
  }
  let file: string, png: Blob;
  try { const r = await made; file = r.file; png = r.blob; } catch { return end("failed"); }
  try {
    const f = new File([png], file, { type: png.type || "image/png" });
    const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
    if (typeof nav.share === "function" && (!nav.canShare || nav.canShare({ files: [f] }))) {
      await nav.share({ files: [f] });
      return end("shared");
    }
  } catch (e) {
    // The person closed the share sheet without sharing: nothing was handed over, and nothing else is wanted.
    if ((e as { name?: string } | null)?.name === "AbortError") return end("closed");
  }
  try {
    if (native && show) { show(URL.createObjectURL(png)); return end("shown"); }
    download(png, file);
    return end("saved");
  } catch { return end("failed"); }
}
