/**
 * PlanScorecardCard.tsx — "Plans vs outcome" on each Models view (owner, Sunday, December 13, 2026: "do what is
 * best"): ours beside every plan he pastes, graded by the same rules once each window has closed
 * (shared/planGrading.ts, shared/planScorecard.ts). The face is the latest graded window side by side, each criterion
 * marked with a drawn tick or cross (read as yes or no), and the running hold-line total with its n; every past window,
 * every total and the pasted plans (with Edit and Delete) are in the one Details.
 *
 * "Add an outside plan": a source name as he types it, the view, the pasted text; "Read it" shows what was read in
 * the app's own words for him to confirm before "Save". The pasted text is untrusted: it lives in the text box (as
 * plain text, never HTML), is sent only to this app's own server, and is never copied for AI.
 */
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import CardDetails from "@/components/CardDetails";
import { Card, CardContent } from "@/components/ui/card";
import { apiRequest } from "@/lib/queryClient";
import { PLAN_VIEW_NAME, type PlanView } from "@shared/gamePlanRules";
import { scoreShape, scoreShapeOf, scoreStandIn, shapeId } from "@shared/modelsStandIn";
import { scorecardAi, scorecardDetails, scorecardFace, scorecardFaceText, type FaceCell, type ScorecardView } from "@shared/planScorecard";
import { keptRead } from "@shared/keptRead";
import CardGhost, { useKeepShape, useShapeIn } from "./CardGhost";

const BTN = "inline-flex min-h-[44px] items-center rounded-md border border-border/60 px-3 text-[12px] font-medium text-foreground hover:bg-white/5 disabled:opacity-50 lg:min-h-[28px]";
const BTN_QUIET = "inline-flex min-h-[44px] items-center rounded-md px-2 text-[12px] text-muted-foreground hover:text-foreground lg:min-h-[28px]";

function Mark({ yes }: { yes: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" role="img" aria-label={yes ? "yes" : "no"} className={yes ? "text-emerald-400" : "text-rose-400"} data-mark={yes ? "yes" : "no"}>
      <title>{yes ? "yes" : "no"}</title>
      {yes
        ? <path d="M3 8.5l3.2 3.2L13 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        : <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
    </svg>
  );
}

function Cell({ c }: { c: FaceCell }) {
  if (c.kind === "mark") return <Mark yes={c.yes} />;
  if (c.kind === "num") return <span className="font-mono tabular-nums">{c.text}</span>;
  return <span className="text-muted-foreground" title={c.why} aria-label={c.why}>–</span>;
}

/** The server's refusal text out of an apiRequest error ("400: {...}"). */
function reasonOf(e: unknown): string {
  const m = /^(\d{3}): (.*)$/s.exec(String((e as any)?.message ?? e));
  const trim = (x: string) => x.slice(0, 160).replace(/[.\s]+$/, "");
  if (!m) return trim(String((e as any)?.message ?? e));
  try { const j = JSON.parse(m[2]); return trim(String(j.reason ?? j.message ?? j.error ?? m[2])); } catch { return trim(m[2]); }
}

interface Preview { ok: boolean; reason: string | null; source: string; view: PlanView; window: { label: string } | null; lines: string[] }

export function OutsidePlanForm({ view, editing, onDone }: { view: PlanView; editing: { id: number; source: string; view: PlanView; text: string } | null; onDone: (saved: boolean) => void }) {
  const [source, setSource] = useState(editing?.source ?? "");
  const [v, setV] = useState<PlanView>(editing?.view ?? view);
  const [text, setText] = useState(editing?.text ?? "");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const read = async () => {
    setBusy(true); setMsg(null);
    try {
      const r: Preview = await (await apiRequest("POST", "/api/models/outside-plans/preview", { source, view: v, text })).json();
      setPreview(r);
      if (!r.ok) setMsg(`Not ready: ${r.reason}.`);
    } catch (e) { setMsg(`Not read: ${reasonOf(e)}.`); }
    setBusy(false);
  };
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      await apiRequest(editing ? "PUT" : "POST", editing ? `/api/models/outside-plans/${editing.id}` : "/api/models/outside-plans", { source, view: v, text });
      setMsg("Saved.");
      onDone(true);
    } catch (e) { setMsg(`Not saved: ${reasonOf(e)}.`); }
    setBusy(false);
  };
  return (
    <div className="space-y-2 rounded-lg border border-border/50 p-2.5" data-testid="outside-plan-form" data-editing={editing ? String(editing.id) : undefined}>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-[140px] flex-1 flex-col gap-1 text-[12px] text-muted-foreground">
          Source name
          <input className="min-h-[44px] rounded-md border border-border/60 bg-transparent px-2 text-[14px] text-foreground lg:min-h-[32px]" value={source} maxLength={32} onChange={(e) => { setSource(e.target.value); setPreview(null); }} data-testid="outside-plan-source" placeholder="as you call it" autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
          View
          <select className="min-h-[44px] rounded-md border border-border/60 bg-background px-2 text-[14px] text-foreground lg:min-h-[32px]" value={v} onChange={(e) => { setV(e.target.value as PlanView); setPreview(null); }} data-testid="outside-plan-view">
            {(["daily", "weekly", "monthly", "quarterly"] as PlanView[]).map((x) => <option key={x} value={x}>{PLAN_VIEW_NAME[x]}</option>)}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
        Plan text
        <textarea className="min-h-[140px] rounded-md border border-border/60 bg-transparent p-2 font-mono text-[12px] leading-snug text-foreground" value={text} maxLength={6000} spellCheck={false} onChange={(e) => { setText(e.target.value); setPreview(null); }} data-testid="outside-plan-text" />
      </label>
      {preview && (
        <div className="space-y-1 text-[12px] leading-snug" data-testid="outside-plan-parsed" data-ok={preview.ok ? "1" : "0"}>
          <p className="text-foreground">Read as {preview.ok ? preview.source : "(name not accepted)"} · {PLAN_VIEW_NAME[preview.view]}{preview.window ? ` · ${preview.window.label}` : ""}</p>
          <ul className="space-y-0.5 text-muted-foreground">{preview.lines.map((l, i) => <li key={i} className="break-words">{l}</li>)}</ul>
        </div>
      )}
      {msg && <p className="text-[12px] text-amber-300" data-testid="outside-plan-message">{msg}</p>}
      <div className="flex flex-wrap gap-2">
        {!preview?.ok
          ? <button type="button" className={BTN} onClick={read} disabled={busy} data-testid="outside-plan-read">Read it</button>
          : <button type="button" className={BTN} onClick={save} disabled={busy} data-testid="outside-plan-save">{editing ? "Save changes" : "Save"}</button>}
        <button type="button" className={BTN_QUIET} onClick={() => onDone(false)} data-testid="outside-plan-cancel">Cancel</button>
      </div>
    </div>
  );
}

/** While it reads: the card in the state it will most likely draw, unseen, so nothing below it jumps. */
function ScoreLoading({ view }: { view: PlanView }) {
  const i = useShapeIn();
  const shape = scoreShape(view, i);
  const sc = useMemo(() => scoreStandIn(view, shape, i.nowMs), [view, shape, i.nowMs]);
  return <CardGhost key={view} card="models-plan-scorecard" title="Plans vs outcome" words="reading…" shape={shape}><PlanScorecardCard view={view} sc={sc} standIn /></CardGhost>;
}

export default function PlanScorecardCard({ view, sc, failed, readAtMs, loading, standIn = false }: { view: PlanView; sc: ScorecardView | null | undefined; failed?: string | null; /** When the scorecard shown was answered (it has no read time of its own). */ readAtMs?: number | null; loading?: boolean; /** Laid out for its size only (CardGhost): its state is not kept as drawn. */ standIn?: boolean }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<null | { editing: { id: number; source: string; view: PlanView; text: string } | null }>(null);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const face = useMemo(() => (sc ? scorecardFace(sc) : null), [sc]);
  // The newest read failed and the last good one is still drawn: said on the face, with the reason in Details.
  const kept = useMemo(() => (face ? keptRead({ failed, readAtMs, nowMs: Date.now(), faceText: scorecardFaceText(face) }) : null), [failed, readAtMs, face]);
  const details = useMemo(() => (sc ? [...(kept ? [kept.line] : []), ...scorecardDetails(sc)] : []), [sc, kept]);
  const ai = useMemo(() => { const a = sc ? scorecardAi(sc) : null; return a && kept ? { ...a, states: [kept.chip, ...(a.states ?? [])] } : a; }, [sc, kept]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["/api/models/plan-scorecard"] });
  const edit = async (id: number) => {
    setNote(null);
    try { const r = await (await apiRequest("GET", `/api/models/outside-plans/${id}`)).json(); setForm({ editing: { id, source: r.source, view: r.view, text: r.text } }); }
    catch (e) { setNote(`Not opened: ${reasonOf(e)}.`); }
  };
  const del = async (id: number) => {
    if (confirmDel !== id) { setConfirmDel(id); return; }
    setConfirmDel(null);
    try { await apiRequest("DELETE", `/api/models/outside-plans/${id}`); setNote("Deleted."); refresh(); }
    catch (e) { setNote(`Not deleted: ${reasonOf(e)}.`); }
  };

  useKeepShape(shapeId("score", view), sc && !standIn ? scoreShapeOf(sc) : null);

  if (!sc && loading && !failed) return <ScoreLoading view={view} />;
  if (!sc || !face) {
    return (
      <Card data-card="models-plan-scorecard" data-testid="models-plan-scorecard" data-state="unavailable">
        <CardContent className="p-3 text-[12px] text-muted-foreground sm:p-4">
          <span className="font-semibold text-foreground">Plans vs outcome</span> {failed ? `not read: ${failed}` : "not read"}
        </CardContent>
      </Card>
    );
  }
  return (
    <Card data-card="models-plan-scorecard" data-testid="models-plan-scorecard" data-state={face.empty ? "empty" : "graded"} data-view={view} data-fixture={sc.fixture ?? undefined}>
      <CardContent className="space-y-3 p-3 sm:p-4">
        <h3 className="text-[15px] font-semibold leading-snug text-foreground" data-testid="scorecard-title">{face.title}</h3>
        {kept && <p><span className="inline-flex min-h-[22px] items-center rounded border border-amber-500/40 px-1.5 py-0.5 text-[11px] leading-tight text-amber-300" data-testid="scorecard-kept">{kept.chip}</span></p>}
        {face.empty ? (
          <div className="space-y-1 text-[13px] text-muted-foreground">
            <p data-testid="scorecard-empty">{face.empty}</p>
            {face.pending && <p className="tabular-nums" data-testid="scorecard-pending">{face.pending}</p>}
          </div>
        ) : (
          <>
            <p className="text-[12px] tabular-nums text-muted-foreground" data-testid="scorecard-outcome">{face.outcome}</p>
            {face.note && <p className="text-[12px] text-amber-300" title="no save in its slot (the Details say more)" data-testid="scorecard-note">{face.note}</p>}
            <table className="w-full text-[13px]" data-testid="scorecard-table">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-1 text-left font-medium" aria-label="Criterion" />
                  {face.names.map((n, i) => (
                    <th key={face.fullNames[i] ?? n} className="py-1 text-right font-medium" title={face.fullNames[i]} data-full-name={face.fullNames[i]}>
                      <span data-testid="scorecard-name">{n}</span>
                      {face.late[i] && <span className="ml-1 rounded border border-amber-500/40 px-1 text-[11px] normal-case text-amber-300" title="pasted after the window opened" data-testid="scorecard-late">late</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {face.rows.map((r) => (
                  <tr key={r.id} className="border-t border-border/30" data-row={r.id}>
                    <td className="py-1.5 pr-2 text-foreground/90">{r.label}</td>
                    {r.cells.map((c, i) => <td key={i} className="py-1.5 text-right"><span className="inline-flex justify-end"><Cell c={c} /></span></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            {face.total && <p className="text-[12px] tabular-nums text-foreground/90" data-testid="scorecard-total">{face.total}</p>}
          </>
        )}

        {form ? (
          <OutsidePlanForm view={view} editing={form.editing} onDone={(saved) => { setForm(null); if (saved) refresh(); }} />
        ) : (
          <button type="button" className={BTN} onClick={() => { setNote(null); setForm({ editing: null }); }} data-testid="outside-plan-open">Paste a plan</button>
        )}
        {note && <p className="text-[12px] text-amber-300" data-testid="outside-plan-note">{note}</p>}

        <CardDetails id={`models-plan-scorecard-${view}`} lines={details} ai={ai ?? undefined} className="[&>button]:min-h-[44px] lg:[&>button]:min-h-[24px]">
          {sc.pasted.length > 0 && (
            <div className="space-y-1.5" data-testid="scorecard-pasted">
              <p className="font-medium text-foreground/90">Pasted plans</p>
              {sc.pasted.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border/20 pt-1" data-pasted={p.id}>
                  <span className="min-w-0 flex-1 break-words">{p.source} · {p.label}</span>
                  <button type="button" className={BTN_QUIET} onClick={() => edit(p.id)} data-testid={`outside-plan-edit-${p.id}`}>Edit</button>
                  <button type="button" className={BTN_QUIET} onClick={() => del(p.id)} data-testid={`outside-plan-delete-${p.id}`}>{confirmDel === p.id ? "Confirm delete" : "Delete"}</button>
                </div>
              ))}
            </div>
          )}
        </CardDetails>
      </CardContent>
    </Card>
  );
}
