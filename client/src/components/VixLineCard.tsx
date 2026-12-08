// The VIX line under the Signals Today card (shared/vixLine.ts), straight alpha (owner, 2026-12-08): the VIX and
// its one-day band on one line, with "closed" and "not current" as chips; the sentence (what VVIX is, how the band
// is scaled, what it is not) is in its Details, word for word, and in the tab's Copy for AI text.
import type { VixLine } from "@shared/vixLine";
import { readAtChip, readAtText, vixShortLine } from "@shared/signalsCompact";
import CardDetails from "@/components/CardDetails";

const CHIP = "rounded border px-1.5 py-0.5 text-[11px]";

export default function VixLineCard({ line, closed, stale, readAtMs }: { line: VixLine; closed: boolean; stale: boolean; readAtMs?: number | null }) {
  // The snapshot carries no quote time of its own, only when the server fetched it: said as "fetched".
  const at = readAtChip(readAtMs, Date.now(), "fetched");
  const states = [closed ? "closed · last session" : null, stale ? "not current" : null, line.state === "no_range" ? "no band: VVIX not read" : null, line.state === "unavailable" ? "not read" : null].filter((x): x is string => !!x);
  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <span className="font-mono tabular-nums text-foreground/90" data-testid="today-vix-short">{vixShortLine(line)}</span>
        {closed && line.state !== "unavailable" && <span className={`${CHIP} border-border/50`} data-testid="today-vix-closed">closed · last session</span>}
        {stale && <span className={`${CHIP} border-amber-500/40 text-amber-300`} data-testid="today-vix-stale">not current</span>}
        {at && <span className="text-[11px]" data-testid="today-vix-read-at">{at}</span>}
      </p>
      <CardDetails id="today-vix" className="!border-t-0 !pt-0 data-[open=1]:basis-full [&>button]:w-auto" lines={line.state === "ok" || line.state === "no_range" ? [line.sentence] : []} ai={{
        title: "VIX and its one-day band", order: 30, read: vixShortLine(line),
        readAt: readAtText(readAtMs) ? `${readAtText(readAtMs)} (when the snapshot was fetched; no quote time)` : null,
        states,
        figures: line.vix != null ? [
          { label: "VIX", value: line.vix.toFixed(2) },
          ...(line.move != null && line.low != null && line.high != null ? [{ label: "One-day band (VVIX scaled to one trading day)", value: `${line.low.toFixed(2)} to ${line.high.toFixed(2)} (±${line.move.toFixed(2)})`, tag: "rough one standard deviation" }] : []),
        ] : [],
      }} />
    </div>
  );
}
