// client/src/components/StackNoticeLine.tsx
//
// The line a fixed tab shows when a link on another tab asked for a card that is hidden in the tab's Customize stack
// (lib/useStackReveal.ts): what is hidden, where, and how to turn it on. Closed by its button, or after 15 seconds.
import { X } from "lucide-react";
import { setStackNotice, type StackNotice } from "@/lib/stackReveal";

export default function StackNoticeLine({ tab, notice }: { tab: string; notice: StackNotice | null }) {
  if (!notice) return null;
  return (
    <p role="status" className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-1 text-[13px] text-amber-200" data-testid={`${tab}-stack-notice`}>
      <span className="min-w-0 flex-1">{notice.text}</span>
      <button type="button" aria-label="Close this note" onClick={() => setStackNotice(tab, null)} data-testid={`${tab}-stack-notice-close`}
        className="inline-flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground transition hover:text-foreground lg:h-8 lg:w-8">
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </p>
  );
}
