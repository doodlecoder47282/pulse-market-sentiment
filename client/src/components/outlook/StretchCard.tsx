// client/src/components/outlook/StretchCard.tsx
//
// The stretch check (O4): the washout read, the VIX curve and the kind of expiry this week, each with what SPY did after
// similar past cases, or "not enough cases". Every word is shared/stretch.ts, so the tests count them in every state; the
// dates, the rules and the counts at 1, 5 and 20 sessions are in Details. It brings its own read (/api/outlook/stretch):
// daily closes only, no option chain.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import CardDetails from "@/components/CardDetails";
import { readAtText } from "@shared/signalsCompact";
import { STRETCH_NOTE, STRETCH_TITLE, stretchDetails, stretchFace, stretchFaceText, type StretchRead } from "@shared/stretch";

export function StretchCard() {
  const q = useQuery<StretchRead>({
    queryKey: ["/api/outlook/stretch"],
    queryFn: async () => (await apiRequest("GET", "/api/outlook/stretch")).json(),
    refetchInterval: 30 * 60_000, staleTime: 15 * 60_000, retry: 1,
  });
  // A failed refresh is said as failed; the last read is not shown as current.
  const r = q.isError ? null : q.data ?? null, tiles = r ? stretchFace(r) : [];
  const wait = q.isError ? "Not read: the request failed." : "Reading daily closes.";
  return (
    <div className="rounded-md border border-border/60 bg-card/40 p-4" data-testid="outlook-stretch" data-card="outlook-stretch" data-state={r ? "ok" : q.isError ? "not_read" : "loading"}>
      <div className="mb-3 text-[11px] font-mono font-bold uppercase tracking-widest text-foreground">{STRETCH_TITLE}</div>
      {tiles.length > 0 ? (
        <ul className="grid gap-2 sm:grid-cols-3" data-testid="outlook-stretch-tiles">
          {tiles.map((t) => (
            <li key={t.id} className={`flex min-w-0 flex-col gap-1 rounded-xl border px-3 py-2.5 ${t.hot ? "border-amber-400/30 bg-amber-400/[0.05]" : "border-white/[0.07] bg-background/40"}`} data-testid={`outlook-stretch-${t.id}`} data-read={t.read ? "1" : "0"}>
              <span className="text-[12px] text-muted-foreground">{t.label}</span>
              <span className={`text-[15px] font-semibold leading-tight ${t.hot ? "text-amber-300" : t.read ? "text-foreground" : "text-muted-foreground"}`}>{t.word}</span>
              <span className="mt-auto text-[13px] leading-snug tabular-nums text-muted-foreground">{t.followed}</span>
            </li>
          ))}
        </ul>
      ) : q.isError ? <p className="text-[13px] text-muted-foreground" data-testid="outlook-stretch-wait">{wait}</p> : (
        // The tiles' own room while the read is on its way, so nothing below moves when it arrives.
        <div className="grid gap-2 sm:grid-cols-3" aria-hidden="true" data-testid="outlook-stretch-wait">{[0, 1, 2].map((n) => <div key={n} className="h-[85px] animate-pulse rounded-xl bg-muted/20" />)}</div>
      )}
      <p className="mt-2 text-[12px] text-muted-foreground">{r ? STRETCH_NOTE : q.isError ? "" : wait}</p>
      <CardDetails id="outlook-stretch" lines={r ? stretchDetails(r) : [`${wait} It reads the sector funds, SPY, the VIX and the three-month VIX.`]} className="mt-2" ai={{
        title: STRETCH_TITLE, order: 25, read: r ? stretchFaceText(tiles) : wait,
        readAt: r ? readAtText(r.asOfMs) : null, states: [q.isError ? "unavailable" : null, "a count of past cases, not a forecast"].filter((x): x is string => !!x),
      }} />
    </div>
  );
}
