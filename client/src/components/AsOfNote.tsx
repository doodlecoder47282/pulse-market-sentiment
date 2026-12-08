// client/src/components/AsOfNote.tsx
//
// One small "read HH:MM · N min ago" note for panels whose payload carries an
// asOf the card never showed. Helpers in client/src/lib/asOf.ts (tested).
// `compact` shows the read time and its age in the fewest words, for a card under the phone word budget:
// "chain 4:00 PM ET · 11.7h" ("chain 4:00 PM ET Dec 7 · 11.7h" for an earlier day). The time stays on the card:
// phones have no hover. `showLabel={false}` drops the label when a chip beside it already names it ("chain stale").
import { asOfStampText, asOfText } from "@/lib/asOf";

export default function AsOfNote({ asOf, label, className = "", testId = "as-of-note", compact = false, showLabel = true }: { asOf: number | string | null | undefined; /** what the time is of, e.g. "chain" (default: the payload) */ label?: string; className?: string; /** when one panel draws the note twice (a phone copy and a wide copy), each needs its own id */ testId?: string; compact?: boolean; showLabel?: boolean }) {
  const whose = label ? `when Schwab produced the ${label}` : "when the server produced this payload";
  return (
    <span className={`whitespace-nowrap font-mono text-[11px] text-muted-foreground ${className}`} data-testid={testId} title={compact ? `${whose}: ${asOfText(asOf)}` : whose}>
      {label && showLabel ? `${label} ` : ""}{compact ? asOfStampText(asOf) : asOfText(asOf)}
    </span>
  );
}
