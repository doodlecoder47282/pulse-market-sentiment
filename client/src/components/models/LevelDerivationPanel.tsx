// LevelDerivationPanel: "How these levels are found" on the Models tab (owner, 2026-12-07: "the model's
// thinking: how do we get all of those areas in the first place, that exact framework"). One row per kind of
// level or area: inputs, rule, hand-set numbers (shared/levelDerivation.ts, which reads the numbers from the
// code that builds the levels), the time it was read, and its record where the desk keeps one. The records
// are read only when the panel is opened.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import DefineLevel from "@/components/DefineLevel";
import { DERIVATIONS, LEVEL_RECORD_RULE_LINE, type Derivation } from "@shared/levelDerivation";
import { etClockLabel, fullDay } from "@shared/modelFractal";
import { etDate } from "@shared/exchangeCalendar";

interface Tally { key: string; label: string; touches: number; held: number; broke: number; neither: number; ungraded: number }
interface RecordLike { sessions: number; firstSession: string | null; lastSession: string | null; byLevel: Tally[] }
interface LevelRecordReply { state: "ok" | "unavailable"; reason: string | null; record: RecordLike | null }
interface OptionRecordReply { state: "ok" | "unavailable"; reason: string | null; current: { record: RecordLike } | null }

export interface ReadTimes { chain: number | null; daily: number | null; areas: number | null; terms: number | null }

/** "Monday, December 7, 2026" for an ISO date; anything else as given. */
const dateWords = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? fullDay(d) : d);

function tallyLine(r: RecordLike | null | undefined, keys: string[] | undefined): string | null {
  if (!r || !keys?.length) return null;
  const rows = r.byLevel.filter((t) => keys.includes(t.key));
  if (!r.sessions) return "No past session counted yet.";
  if (!rows.length) return `Over ${r.sessions} past session${r.sessions === 1 ? "" : "s"}, none of these was reached.`;
  const span = r.firstSession && r.lastSession ? ` (${dateWords(r.firstSession)} to ${dateWords(r.lastSession)})` : "";
  return `Over ${r.sessions} past session${r.sessions === 1 ? "" : "s"}${span}: ` + rows.map((t) => `${t.label} reached ${t.touches} time${t.touches === 1 ? "" : "s"}, held ${t.held}, broke ${t.broke}, neither ${t.neither}${t.ungraded ? `, not graded ${t.ungraded}` : ""}`).join("; ") + ".";
}

export default function LevelDerivationPanel({ readTimes, areaRecord, areaFrom }: { readTimes: ReadTimes; areaRecord: string | null; areaFrom: string | null }) {
  const [open, setOpen] = useState(false);
  const lv = useQuery<LevelRecordReply>({ queryKey: ["/api/desk/level-record"], queryFn: async () => (await apiRequest("GET", "/api/desk/level-record")).json(), enabled: open, staleTime: 15 * 60_000 });
  const op = useQuery<OptionRecordReply>({ queryKey: ["/api/odte/level-record"], queryFn: async () => (await apiRequest("GET", "/api/odte/level-record")).json(), enabled: open, staleTime: 15 * 60_000 });

  const recordOf = (d: Derivation): string => {
    if (d.record === "areas") return areaRecord ?? "The unusual-volume area record could not be read.";
    if (d.record === "levels") {
      if (lv.isLoading) return "Reading the level record...";
      if (!lv.data || lv.data.state !== "ok") return `The level record could not be read${lv.data?.reason ? `: ${lv.data.reason}` : ""}.`;
      const line = tallyLine(lv.data.record, d.recordKeys);
      const notCounted = d.id === "floor-pivots" ? " Only the day pivot, R1 and S1 are counted; R2, S2 and the week and month sets are not counted yet." : d.id === "recent" ? " The 20-session high and low are not counted yet." : "";
      return `${line ?? ""}${notCounted} ${LEVEL_RECORD_RULE_LINE}`.trim();
    }
    if (d.record === "options") {
      if (op.isLoading) return "Reading the option-level record...";
      if (!op.data || op.data.state !== "ok" || !op.data.current) return `The option-level record could not be read${op.data?.reason ? `: ${op.data.reason}` : ""}.`;
      return `${tallyLine(op.data.current.record, d.recordKeys) ?? ""} The Signals card's morning levels, scored by the same rule. ${LEVEL_RECORD_RULE_LINE}`.trim();
    }
    return "No record is kept for this kind.";
  };
  const readOf = (d: Derivation): string => {
    const t = d.readFrom === "none" ? null : readTimes[d.readFrom];
    if (d.readFrom === "none") return "Drawn on the chart from the levels and moves above.";
    return t != null ? `Read ${fullDay(etDate(t))}, ${etClockLabel(t)} ET.` : "Read time not available.";
  };

  return (
    <details className="mt-2 rounded border border-border/40 bg-muted/10 px-2 py-1.5" data-testid="models-how-levels" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer py-1 max-lg:-my-[9px] max-lg:py-[13px] text-[12px] font-semibold uppercase tracking-widest text-amber-300 font-mono" data-testid="models-how-levels-toggle">How these levels are found</summary>
      <p className="mt-1 text-[12px] leading-snug text-muted-foreground">Every level and area on the chart, the data it is read from and the exact rule, with the numbers the code uses. Where a number was set by hand and not fitted to outcomes, it says so.{areaFrom ? ` ${areaFrom}` : ""}</p>
      <div className="mt-2 space-y-3">
        {DERIVATIONS.map((d) => (
          <section key={d.id} className="border-t border-border/30 pt-2" data-testid={`models-how-${d.id}`}>
            <h4 className="flex flex-wrap gap-x-2 gap-y-1 text-[12px] font-semibold uppercase tracking-wide text-foreground">
              {d.names.map((n) => <span key={n}><DefineLevel label={n} dense>{n}</DefineLevel></span>)}
            </h4>
            <dl className="mt-1 space-y-1 text-[12px] leading-snug">
              <div><dt className="inline font-mono text-[11px] uppercase text-muted-foreground">Inputs: </dt><dd className="inline text-foreground/90">{d.inputs}</dd></div>
              <div><dt className="inline font-mono text-[11px] uppercase text-muted-foreground">Rule: </dt><dd className="inline text-foreground/90">{d.rule}</dd></div>
              <div><dt className="inline font-mono text-[11px] uppercase text-muted-foreground">Hand-set: </dt><dd className="inline text-foreground/90">{d.handSet ?? "No hand-set number."}</dd></div>
              <div><dt className="inline font-mono text-[11px] uppercase text-muted-foreground">Read: </dt><dd className="inline text-foreground/90">{readOf(d)}</dd></div>
              <div><dt className="inline font-mono text-[11px] uppercase text-muted-foreground">Record: </dt><dd className="inline text-foreground/90" data-testid={`models-how-record-${d.id}`}>{open ? recordOf(d) : ""}</dd></div>
            </dl>
          </section>
        ))}
      </div>
    </details>
  );
}
