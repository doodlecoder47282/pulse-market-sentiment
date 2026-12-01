// client/src/components/OptionLevelRecordLine.tsx
//
// How often the card's levels have held (docs/OPERATING_FRAMEWORK.md: every card says how often its read has
// been right). The option-level record (server/optionLevelRecord.ts, shared/optionLevelRecord.ts): what the
// index did the first time it reached each morning's ceiling, floor and turning point. Counts only, the
// number of sessions always beside them; the measure in use and the earlier one are never added together.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { LevelRecord, LevelTouch } from "@shared/levelRecord";
import { etTime } from "@shared/etTime";

interface Part { measure: string; record: LevelRecord; rows: string[]; recent?: LevelTouch[]; caution?: string | null }
const OUT: Record<string, string> = { held: "held", broke: "broke", neither: "neither in the time allowed", ungraded: "not graded (a minute of prices missing, or too near the close)" };
const px = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
interface View { state: "ok" | "unavailable"; reason: string | null; rule: string; current: Part | null; earlier: Part | null; comparison?: { shown: Part; other: Part; daysDiffering: number; days: number } | null; dataNote?: string | null }

const span = (r: LevelRecord) => (r.firstSession && r.lastSession ? (r.firstSession === r.lastSession ? r.firstSession : `${r.firstSession} to ${r.lastSession}`) : "");
const sessions = (n: number) => `${n} session${n === 1 ? "" : "s"}`;

function PartLine({ lead, p, testId }: { lead: string; p: Part; testId: string }) {
  const r = p.record;
  const notRead = r.skipped.length ? ` (${r.skipped.length} more could not be read)` : "";
  if (!r.sessions) return <p data-testid={testId}>{lead}: no finished session read yet{notRead}.</p>;
  return (
    <div data-testid={testId}>
      <p>
        {lead}, {sessions(r.sessions)}{notRead}, {span(r)}: {p.rows.join(" · ")}.
        {r.startedNear ? ` "Already at the price" means the level began within ${r.rules.awayPts} points of the index, so reaching it says nothing; those are not scored.` : ""}
      </p>
      {p.caution && <p className="text-amber-300" data-testid={`${testId}-caution`}>{p.caution}</p>}
      {(p.recent?.length ?? 0) > 0 && (
        <details data-testid={`${testId}-touches`}>
          <summary className="cursor-pointer underline">Each time a level was reached ({p.recent!.length})</summary>
          <ul className="mt-1 space-y-0.5">
            {p.recent!.map((t) => (
              <li key={`${t.date}-${t.key}`}>{t.date} · {t.label} {px(t.price)} · reached {etTime(t.touchedAt)} ET from {t.side === "above" ? "below" : "above"} · {OUT[t.outcome] ?? t.outcome}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export default function OptionLevelRecordLine() {
  const q = useQuery<View>({
    queryKey: ["/api/odte/level-record"],
    queryFn: async () => (await apiRequest("GET", "/api/odte/level-record")).json(),
    staleTime: 10 * 60_000,
    retry: false,
  });
  if (q.isLoading) return null;
  if (!q.data) return <p className="text-xs text-amber-400" data-testid="option-level-record-unavailable">Record of these levels not read: the request failed.</p>;
  const v = q.data;
  if (v.state !== "ok" || !v.current) return <p className="text-xs text-amber-400" data-testid="option-level-record-unavailable">Record of these levels unavailable: {v.reason ?? "no reason given"}.</p>;
  return (
    <div className="space-y-1 text-xs text-muted-foreground" data-testid="option-level-record">
      <div className="font-semibold uppercase tracking-wider">How these levels have done</div>
      <PartLine lead={`Morning levels as counted now (${v.current.measure})`} p={v.current} testId="option-level-record-current" />
      {v.earlier && <PartLine lead={`Earlier days, counted apart (levels then used ${v.earlier.measure})`} p={v.earlier} testId="option-level-record-earlier" />}
      {v.comparison && (
        <details data-testid="option-level-record-comparison">
          <summary className="cursor-pointer underline">The same {sessions(v.comparison.days)} counted both ways ({v.comparison.daysDiffering} with different levels)</summary>
          <div className="mt-1 space-y-1">
            <PartLine lead={`Levels the card showed (${v.comparison.shown.measure})`} p={v.comparison.shown} testId="option-level-record-comparison-shown" />
            <PartLine lead={`Levels it would have shown on the other measure (${v.comparison.other.measure}), read within ten minutes of the morning levels`} p={v.comparison.other} testId="option-level-record-comparison-other" />
            <p>Same days, same price bars, both graded from the same minute (the later of the two reads). A turning point within 5 points on both counts as the same level. Neither tally is a forecast.</p>
          </div>
        </details>
      )}
      <p data-testid="option-level-record-rule">{v.rule} A count of what happened, not a forecast.</p>
      {v.dataNote && <p className="text-amber-400" data-testid="option-level-record-data-note">Price bars behind this record: {v.dataNote}.</p>}
    </div>
  );
}
