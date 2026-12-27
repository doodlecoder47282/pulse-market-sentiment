// client/src/components/ScoreboardCard.tsx
//
// The scoreboard (server/scoreboard.ts, shared/scoreboard.ts): every graded record the desk keeps in one list,
// with its own counts and its own floor. Collapsed to one sentence; the rows open on tap.
import { etTimeLabel } from "@shared/etTime";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import { SCORE_STATE_LABEL, type ScoreRow } from "@shared/scoreboard";
import { useAiCard } from "@/components/AiContext";

interface View { asOfMs: number; answer: string; rows: ScoreRow[]; unread: Array<{ record: string; reason: string }>; note: string }

// Tone marks only whether a row could be read: reaching a floor is not good news and is not coloured as such.
const TONE: Record<string, string> = { enough: "text-foreground", too_few: "text-muted-foreground", none: "text-muted-foreground", no_floor: "text-muted-foreground", never: "text-muted-foreground", off: "text-muted-foreground", unavailable: "text-amber-400" };

export default function ScoreboardCard() {
  const [open, setOpen] = useState(false);
  const q = useQuery<View>({
    queryKey: ["/api/scoreboard"],
    queryFn: async () => (await apiRequest("GET", "/api/scoreboard")).json(),
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
    retry: false,
  });
  // Copy for AI (straight alpha, owner 2026-12-08): the sentence, every row with its n and floor, and the note.
  const v0 = q.data;
  useAiCard({
    id: "scoreboard", order: 60, title: "Scoreboard (every graded record the desk keeps)",
    read: q.isLoading ? "being read" : v0 ? v0.answer : "not read: the request failed",
    readAt: v0 ? etTimeLabel(v0.asOfMs) : null,
    states: [q.isLoading ? "loading" : null, !v0 && !q.isLoading ? "not read" : null, q.isError && v0 ? "the latest refresh failed; last read shown" : null].filter((x): x is string => !!x),
    figures: (v0?.rows ?? []).map((r) => ({ label: r.what, value: `${r.result} (${SCORE_STATE_LABEL[r.state]}${r.floor != null ? `, floor ${r.floor}` : ""}; graded as: ${r.graded}; full record on ${r.where})`, ...(r.n != null ? { n: r.n } : {}) })),
    details: v0 ? [...(v0.unread.length ? [`Not read: ${v0.unread.map((u) => `${u.record} (${u.reason})`).join("; ")}.`] : []), v0.note] : [],
  });
  if (q.isLoading) return <Card data-testid="scoreboard" data-card="scoreboard"><CardContent className="p-3 text-[12px] text-muted-foreground">Reading the scoreboard…</CardContent></Card>;
  if (!q.data) return <Card data-testid="scoreboard-unavailable" data-card="scoreboard"><CardContent className="p-3 text-[12px] text-amber-400">Scoreboard not read: the request failed.</CardContent></Card>;
  const v = q.data;
  return (
    <Card className="border-border/60" data-testid="scoreboard" data-card="scoreboard">
      <CardContent className="p-3">
        <button type="button" className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left lg:min-h-0" data-ws-fold="" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="scoreboard-toggle">
          <span className="min-w-0 break-words text-[13px] leading-snug">
            <span className="mr-1.5 text-[10px] font-semibold uppercase tracking-wide text-cyan-300">Scoreboard</span>
            <span className="font-medium text-foreground" data-testid="scoreboard-answer">{v.answer}</span>
          </span>
          <span className="shrink-0 text-[11px] text-muted-foreground">{open ? "less" : "records"}</span>
        </button>
        {open && (
          <div className="mt-2 space-y-2">
            <ul className="space-y-1.5">
              {v.rows.map((r) => (
                <li key={r.id} className="break-words border-t border-border/40 pt-1.5 text-[12px] leading-snug" data-testid={`score-${r.id}`}>
                  <span className="font-semibold text-foreground">{r.what}</span>
                  <span className="block text-foreground">{r.result}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    <span className={TONE[r.state]}>{SCORE_STATE_LABEL[r.state]}</span>
                    {r.n != null && r.floor != null ? ` · ${r.n} of ${r.floor} graded` : r.n != null ? ` · ${r.n} graded` : ""}
                    {` · graded as: ${r.graded} · full record on ${r.where}`}
                  </span>
                </li>
              ))}
            </ul>
            {v.unread.length > 0 && <p className="break-words text-[11px] text-amber-400">Not read: {v.unread.map((u) => `${u.record} (${u.reason})`).join("; ")}.</p>}
            {q.isError && <p className="break-words text-[11px] text-amber-400">The latest refresh failed; this is the last read, from {etTimeLabel(v.asOfMs)}.</p>}
            <p className="break-words text-[11px] text-muted-foreground">{v.note}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
