/**
 * AlertsSheet.tsx: the Alerts board (owner's design canvas, Alerts artboard; decision 2026-12-12, 10:30 PM ET:
 * "build the Alerts board, with iPhone push from the start"). Opened from the bell in the header.
 *
 * A glass sheet: ALERTS with "Sent 3 of 6 today", the rule chips, "Push on this iPhone" with its state, one card
 * per alert sent (kind, Eastern time, what the price did at which level, one sentence; Details for the rest), a
 * dashed "Held back" box, the desk's own log (board crossings and rule arms, as the bell listed before), and
 * "Choose levels and limits", which opens the picker: levels, events, the daily limit and the alert hours.
 *
 * Every word on a card comes from shared/levelAlertWords.ts, the same words the push carried. Straight alpha: a
 * card face holds at most 40 words (CI Part E), the rest is behind Details. Descriptive only: an alert says what
 * the price did at a level, never what to do.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { apiRequest, isNativeApp, transportRequest } from "@/lib/queryClient";
import { obtainPushToken, pushPermission, savePushToken, savedPushToken } from "@/lib/pushNative";
import {
  ALERT_EVENTS, ALERT_LEVELS, ALERT_LIMIT_MAX, ALERT_LIMIT_MIN, alertCardView, eventLabel, eventHeadline, heldShort, heldSummary, pushRowView,
  type AlertRules, type LevelAlertRow, type LevelAlertsView, type PushClientState,
} from "@shared/levelAlertWords";
import { clockOfMinutes } from "@shared/levelAlerts";
import { fullDate } from "@shared/fullDate";
import type { AlertItem } from "@shared/alerts";

export const LEVEL_ALERTS_KEY = ["/api/level-alerts"] as const;

/** The desk's own log (rule arms and board crossings), as the bell's panel showed it before. */
export interface DeskLog { items: AlertItem[]; state: string; empty: string; note: string | null; when: (ms: number) => string; notify: React.ReactNode }

const TONE: Record<"touch" | "up" | "down", { bar: string; text: string }> = {
  touch: { bar: "#7CE38B", text: "text-emerald-300 dark:text-[#7CE38B]" },
  down: { bar: "#FFB02E", text: "text-amber-300 dark:text-[#FFB02E]" },
  up: { bar: "#6CB8FF", text: "text-sky-300 dark:text-[#8FC7FF]" },
};

async function postJson(method: string, path: string, body?: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  const r = await transportRequest(method, path, body);
  let data: any = null;
  try { data = await r.json(); } catch { data = null; }
  return { ok: r.ok, status: r.status, data };
}

function AlertCard({ row, limit }: { row: LevelAlertRow; limit: number }) {
  const v = alertCardView(row, limit);
  const [open, setOpen] = useState(false);
  const tone = TONE[v.tone];
  return (
    <article className="flex gap-3 rounded-[18px] border border-border/60 bg-card/70 p-3.5 dark:border-white/10" data-alert-card={row.status} data-testid={`alert-card-${row.id}`}>
      <span className="w-[5px] flex-none rounded-[3px]" style={{ background: tone.bar }} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className={`text-[12px] font-bold uppercase tracking-[0.08em] ${tone.text}`}>{v.label}</span>
          <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{v.time}</span>
        </div>
        <div className="mt-1 break-words text-[17px] font-extrabold leading-tight tracking-[-0.01em] text-foreground">{v.headline}</div>
        <p className="mt-1 text-[14px] leading-snug text-foreground/85">{v.line}</p>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-1 flex min-h-[32px] items-center text-[12px] font-medium text-muted-foreground hover:text-foreground" data-testid="alert-card-details-toggle">
          {open ? "Hide details" : "Details"}
        </button>
        {open && (
          <ul className="space-y-1 pb-1 text-[12px] leading-snug text-muted-foreground" data-testid="alert-card-details">
            {v.details.map((d, i) => <li key={i} className="break-words">{d}</li>)}
          </ul>
        )}
      </div>
    </article>
  );
}

function HeldBox({ rows, limit }: { rows: LevelAlertRow[]; limit: number }) {
  const [open, setOpen] = useState(false);
  // The face names the three biggest groups; the rest are in the list.
  const groups = new Map<string, number>();
  for (const r of rows) groups.set(r.reason ?? "", (groups.get(r.reason ?? "") ?? 0) + 1);
  const top = [...groups.entries()].sort((a, b) => b[1] - a[1]);
  const shown = rows.filter((r) => top.slice(0, 3).some(([k]) => k === (r.reason ?? "")));
  const rest = rows.length - shown.length;
  const summary = heldSummary(shown, limit) + (rest > 0 ? ` ${rest} more for other reasons.` : "");
  return (
    <section className="rounded-[18px] border border-dashed border-foreground/30 px-4 py-3" data-testid="alerts-held" data-alert-card="held-box">
      <div className="text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Held back · {rows.length}</div>
      <p className="mt-1 text-[13px] leading-snug text-foreground/85">{rows.length ? summary : "Nothing held back."}</p>
      {rows.length > 0 && (
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-1 flex min-h-[32px] items-center text-[12px] font-medium text-muted-foreground hover:text-foreground" data-testid="alerts-held-toggle">
          {open ? "Hide held alerts" : "Show held alerts"}
        </button>
      )}
      {open && (
        <ul className="mt-1 space-y-2 text-[12px] leading-snug" data-testid="alerts-held-list">
          {rows.map((r) => {
            const e = r.events[0];
            return (
              <li key={r.id} className="break-words">
                <span className="font-semibold text-foreground">{e ? `${eventLabel(e)}: ${eventHeadline(r.symbol, e)}` : r.title}</span>
                <span className="text-muted-foreground"> · {alertCardView(r, limit).time} · {heldShort(r.reason ?? "", limit)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const HOURS: number[] = Array.from({ length: (20 * 60 - 6 * 60) / 15 + 1 }, (_, i) => 6 * 60 + i * 15);

function Picker({ rules, onDone, sample }: { rules: AlertRules; onDone: (saved: boolean) => void; sample: boolean }) {
  const qc = useQueryClient();
  const [d, setD] = useState<AlertRules>(() => ({ ...rules, levels: { ...rules.levels }, events: { ...rules.events } }));
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const chip = (on: boolean) => `flex min-h-[44px] items-center justify-center rounded-full border px-3 text-[14px] font-semibold transition ${on ? "border-[#FFB02E] bg-[#FFB02E] text-[#0B0B0C]" : "border-border/70 bg-transparent text-foreground hover:border-foreground/50"}`;
  const save = async () => {
    setSaving(true); setErr(null);
    try {
      const r = await postJson("PUT", "/api/level-alerts/rules", { rules: d });
      if (!r.ok) { setErr(r.data?.reason ?? r.data?.message ?? `The server answered ${r.status}.`); return; }
      qc.setQueryData(LEVEL_ALERTS_KEY, r.data);
      onDone(true);
    } catch (e: any) {
      setErr(String(e?.message ?? e).slice(0, 160));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="space-y-4" data-testid="alerts-picker">
      <h3 className="bc-poster text-[24px] text-foreground">Levels and limits</h3>
      <section>
        <div className="mb-2 text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Levels</div>
        <div className="grid grid-cols-2 gap-2">
          {ALERT_LEVELS.map((l) => (
            <button key={l.key} type="button" aria-pressed={d.levels[l.key]} className={chip(d.levels[l.key])} onClick={() => setD({ ...d, levels: { ...d.levels, [l.key]: !d.levels[l.key] } })} data-testid={`picker-level-${l.key}`}>{l.name}</button>
          ))}
        </div>
      </section>
      <section>
        <div className="mb-2 text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Events</div>
        <div className="space-y-2">
          {ALERT_EVENTS.map((e) => (
            <div key={e.key}>
              <button type="button" aria-pressed={d.events[e.key]} className={`${chip(d.events[e.key])} w-full`} onClick={() => setD({ ...d, events: { ...d.events, [e.key]: !d.events[e.key] } })} data-testid={`picker-event-${e.key}`}>{e.name}</button>
              <p className="mt-1 px-1 text-[12px] leading-snug text-muted-foreground">{e.means}</p>
            </div>
          ))}
        </div>
      </section>
      <section>
        <div className="mb-2 text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Daily limit</div>
        <div className="flex items-center gap-3">
          <button type="button" aria-label="One fewer" className={chip(false)} disabled={d.dailyLimit <= ALERT_LIMIT_MIN} onClick={() => setD({ ...d, dailyLimit: Math.max(ALERT_LIMIT_MIN, d.dailyLimit - 1) })}>−</button>
          <span className="bc-poster min-w-[2ch] text-center text-[28px] tabular-nums text-foreground" data-testid="picker-limit">{d.dailyLimit}</span>
          <button type="button" aria-label="One more" className={chip(false)} disabled={d.dailyLimit >= ALERT_LIMIT_MAX} onClick={() => setD({ ...d, dailyLimit: Math.min(ALERT_LIMIT_MAX, d.dailyLimit + 1) })}>+</button>
        </div>
        <p className="mt-1 px-1 text-[12px] leading-snug text-muted-foreground">Alerts a day. Past the limit they are held back and listed here, not sent.</p>
      </section>
      <section>
        <div className="mb-2 text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Alert hours, Eastern, trading days</div>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[12px] text-muted-foreground">From
            <select className="mt-1 block w-full rounded-lg border border-border/70 bg-background px-2 text-foreground" value={d.activeStartMin} onChange={(e) => setD({ ...d, activeStartMin: Number(e.target.value) })} data-testid="picker-from">
              {HOURS.filter((m) => m < 20 * 60).map((m) => <option key={m} value={m}>{clockOfMinutes(m)}</option>)}
            </select>
          </label>
          <label className="text-[12px] text-muted-foreground">To
            <select className="mt-1 block w-full rounded-lg border border-border/70 bg-background px-2 text-foreground" value={d.activeEndMin} onChange={(e) => setD({ ...d, activeEndMin: Number(e.target.value) })} data-testid="picker-to">
              {HOURS.filter((m) => m > 6 * 60).map((m) => <option key={m} value={m}>{clockOfMinutes(m)}</option>)}
            </select>
          </label>
        </div>
        <p className="mt-1 px-1 text-[12px] leading-snug text-muted-foreground">Quiet outside these hours: alerts then are held back. Levels are watched in the regular session only.</p>
      </section>
      {err && <p className="text-[13px] leading-snug text-amber-300 dark:text-amber-300" role="alert" data-testid="picker-error">Not saved: {err}</p>}
      {sample && !err && <p className="text-[12px] leading-snug text-muted-foreground">Sample edition: saving is turned off here.</p>}
      <div className="grid grid-cols-2 gap-2 pb-1">
        <button type="button" onClick={() => onDone(false)} className="min-h-[50px] rounded-full border border-border/70 text-[14px] font-semibold text-foreground" data-testid="picker-cancel">Cancel</button>
        <button type="button" onClick={save} disabled={saving} className="bc-poster min-h-[50px] rounded-full bg-[#FFB02E] text-[15px] tracking-[0.1em] text-[#0B0B0C] disabled:opacity-60" data-testid="picker-save">{saving ? "Saving" : "Save"}</button>
      </div>
    </div>
  );
}

function PushRow({ view, open }: { view: LevelAlertsView | undefined; open: boolean }) {
  const qc = useQueryClient();
  const [client, setClient] = useState<PushClientState>(() => (isNativeApp() ? "checking" : "browser"));
  const [err, setErr] = useState<string | null>(null);
  const [testLine, setTestLine] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void (async () => {
      const perm = await pushPermission();
      if (!live) return;
      if (perm === "browser" || perm === "plugin_missing" || perm === "denied" || perm === "prompt") { setClient(perm === "prompt" ? "prompt" : perm); return; }
      const saved = savedPushToken();
      if (!saved) { setClient("off"); return; }
      // Push was turned on here and iOS still allows it: register again every time the sheet opens. iOS can hand out
      // a new token (after a restore or a reinstall); asking for it with permission granted shows no prompt.
      const got = await obtainPushToken();
      if (!live) return;
      const tok = "token" in got ? got.token : saved;
      if (tok !== saved) { await postJson("POST", "/api/level-alerts/devices/remove", { token: saved }).catch(() => null); savePushToken(tok); }
      const r = await postJson("POST", "/api/level-alerts/devices", { token: tok, platform: "ios" }).catch(() => null);
      if (!live) return;
      if (r?.ok) { setClient("on"); void qc.invalidateQueries({ queryKey: LEVEL_ALERTS_KEY }); return; }
      setErr(r?.data?.message ?? "this iPhone could not be registered again"); setClient("error");
    })();
    return () => { live = false; };
  }, [open]);
  const row = pushRowView(view?.push ?? null, client, err);
  const turnOn = async () => {
    setBusy(true); setErr(null); setTestLine(null); setClient("registering");
    try {
      const r = await obtainPushToken();
      if ("denied" in r) { setClient("denied"); return; }
      if ("error" in r) { setErr(r.error); setClient("error"); return; }
      const reg = await postJson("POST", "/api/level-alerts/devices", { token: r.token, platform: "ios" });
      if (!reg.ok) { setErr(reg.data?.reason ?? reg.data?.message ?? `the server answered ${reg.status}`); setClient("error"); return; }
      savePushToken(r.token);
      setClient("on");
      void qc.invalidateQueries({ queryKey: LEVEL_ALERTS_KEY });
    } finally {
      setBusy(false);
    }
  };
  const turnOff = async () => {
    setBusy(true); setTestLine(null);
    try {
      const tok = savedPushToken();
      if (tok) await postJson("POST", "/api/level-alerts/devices/remove", { token: tok }).catch(() => null);
      savePushToken(null);
      setClient("off");
      void qc.invalidateQueries({ queryKey: LEVEL_ALERTS_KEY });
    } finally {
      setBusy(false);
    }
  };
  const sendTest = async () => {
    setBusy(true); setTestLine(null);
    try {
      const r = await postJson("POST", "/api/level-alerts/test", { token: savedPushToken() });
      setTestLine(r.data?.line ?? r.data?.reason ?? r.data?.message ?? `The server answered ${r.status}.`);
    } catch (e: any) {
      setTestLine(`Not sent: ${String(e?.message ?? e).slice(0, 120)}`);
    } finally {
      setBusy(false);
    }
  };
  const pill = row.state === "on" ? "bg-emerald-500/15 text-emerald-300 dark:text-[#7CE38B]" : row.state === "denied" || row.state === "not_set_up" ? "bg-amber-500/15 text-amber-300 dark:text-[#FFB02E]" : "bg-foreground/10 text-foreground/80";
  return (
    <section className="rounded-[18px] border border-border/60 bg-card/70 p-3.5 dark:border-white/10" data-testid="alerts-push" data-push-state={row.state} data-alert-card="push">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[15px] font-semibold text-foreground">Push on this iPhone</span>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold ${pill}`} data-testid="alerts-push-state">{row.label}</span>
      </div>
      <p className="mt-1 text-[13px] leading-snug text-foreground/85" data-testid="alerts-push-line">{row.line}</p>
      {(row.action || row.canTest) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {row.action === "turn_on" && <button type="button" disabled={busy} onClick={turnOn} className="min-h-[44px] rounded-full bg-[#FFB02E] px-4 text-[14px] font-semibold text-[#0B0B0C] disabled:opacity-60" data-testid="alerts-push-on">Turn on push</button>}
          {row.canTest && <button type="button" disabled={busy} onClick={sendTest} className="min-h-[44px] rounded-full border border-border/70 px-4 text-[14px] font-semibold text-foreground disabled:opacity-60" data-testid="alerts-push-test">Send test</button>}
          {row.action === "turn_off" && <button type="button" disabled={busy} onClick={turnOff} className="min-h-[44px] rounded-full border border-border/70 px-4 text-[14px] font-semibold text-foreground disabled:opacity-60" data-testid="alerts-push-off">Turn off</button>}
        </div>
      )}
      {testLine && <p className="mt-2 text-[13px] leading-snug text-foreground/85" role="status" data-testid="alerts-push-test-line">{testLine}</p>}
    </section>
  );
}

export default function AlertsSheet({ open, onOpenChange, desk }: { open: boolean; onOpenChange: (v: boolean) => void; desk: DeskLog }) {
  const [view, setView] = useState<"board" | "picker">("board");
  const [deskOpen, setDeskOpen] = useState(false);
  const q = useQuery<LevelAlertsView>({
    queryKey: LEVEL_ALERTS_KEY,
    queryFn: async () => (await apiRequest("GET", "/api/level-alerts")).json(),
    refetchInterval: 60_000, refetchIntervalInBackground: true, staleTime: 30_000, retry: false,
  });
  useEffect(() => { if (!open) setView("board"); }, [open]);
  const v = q.data;
  const limit = v?.limit ?? 6;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] max-w-xl overflow-y-auto overscroll-contain rounded-t-[22px] border-x border-t px-4 pb-0 pt-3" data-testid="alerts-sheet" aria-describedby="alerts-sheet-intro">
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-muted-foreground/30" aria-hidden="true" />
        {/* Right padding keeps the count clear of the sheet's close button. */}
        <header className="flex items-end justify-between gap-3 pb-3 pr-12">
          <SheetTitle className="bc-poster text-[32px] leading-none text-foreground">Alerts</SheetTitle>
          <span className="text-right text-[13px] font-semibold tabular-nums text-foreground/90" data-testid="alerts-count">{v ? v.countLine : q.isError ? "Not read" : "Reading"}</span>
        </header>
        {view === "picker" && v ? (
          <div className="pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <Picker rules={v.rules} sample={v.sample} onDone={() => setView("board")} />
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            <section className="rounded-[18px] border border-border/60 bg-card/70 p-3.5 dark:border-white/10" data-testid="alerts-rules" data-alert-card="rules">
              <SheetDescription id="alerts-sheet-intro" className="text-[16px] font-semibold leading-snug text-foreground">Quiet until a level you picked is hit.</SheetDescription>
              {v && (
                <div className="mt-2 flex flex-wrap gap-1.5" data-testid="alerts-chips">
                  {v.chips.map((c) => <span key={c} className="rounded-full bg-foreground/10 px-2.5 py-1 text-[12px] font-semibold text-foreground">{c}</span>)}
                  {v.sample && <span className="rounded-full border border-amber-500/50 px-2.5 py-1 text-[12px] font-semibold text-amber-300 dark:text-amber-300" data-testid="alerts-sample">Sample alerts</span>}
                </div>
              )}
            </section>
            {v && <p className="px-1 text-[12px] leading-snug text-muted-foreground" data-testid="alerts-loop">{v.loop.note}</p>}
            <PushRow view={v} open={open} />
            {q.isError && <p className="px-1 text-[13px] text-muted-foreground" data-testid="alerts-error">Not read, so this is not a list of no alerts.</p>}
            {v && !v.isToday && v.listSession && (v.sent.length > 0 || v.held.length > 0) && (
              <div className="px-1 pt-1 text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{fullDate(v.listSession)}</div>
            )}
            {v && v.sent.length === 0 && <p className="px-1 text-[13px] text-muted-foreground" data-testid="alerts-none">No alert sent{v.isToday || !v.listSession ? " today" : ""}.</p>}
            {v?.sent.map((r) => <AlertCard key={r.id} row={r} limit={limit} />)}
            {v && <HeldBox rows={v.held} limit={limit} />}
            <section className="px-1" data-testid="alerts-desk-log">
              <button type="button" onClick={() => setDeskOpen(!deskOpen)} aria-expanded={deskOpen} className="flex min-h-[32px] items-center text-[12px] font-medium text-muted-foreground hover:text-foreground" data-testid="alerts-desk-toggle">
                {deskOpen ? "Hide the desk log" : `Desk log · ${desk.items.length}`}
              </button>
              {deskOpen && (
                <div className="space-y-2 pb-2 text-[12px] leading-relaxed text-muted-foreground">
                  <div data-testid="alerts-state">Board levels crossed and rules armed, as the desk logged them: {desk.state}.</div>
                  {desk.items.length === 0 ? <p data-testid="alerts-empty">{desk.empty}</p> : (
                    <ul className="space-y-2">
                      {desk.items.map((i) => (
                        <li key={i.id} className="flex gap-3 rounded-xl border border-border/40 py-2 pl-2 pr-3 leading-relaxed" data-kind={i.kind}>
                          {/* Board E's colour bar per item (#360): amber for a rule that armed, the board's quiet grey for a level crossing. */}
                          <span className="w-1 shrink-0 self-stretch rounded-full" style={{ backgroundColor: i.kind === "rule_armed" ? "#FFB300" : "#A8A59C" }} aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                              <span className="text-[14px] font-semibold text-foreground">{i.title}</span>
                              <span className="shrink-0 font-mono text-[12px] text-muted-foreground">{desk.when(i.at)} ET</span>
                            </div>
                            <div className="text-[13px] text-muted-foreground">{i.text}</div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                  {desk.note && <p>{desk.note}</p>}
                  {desk.notify}
                </div>
              )}
            </section>
            <div className="sticky bottom-0 -mx-4 bg-gradient-to-t from-background via-background/90 to-transparent px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
              <button type="button" disabled={!v} onClick={() => setView("picker")} className="bc-poster flex min-h-[50px] w-full items-center justify-center rounded-full bg-[#FFB02E] text-[15px] tracking-[0.1em] text-[#0B0B0C] disabled:opacity-60" data-testid="alerts-choose">
                Choose levels and limits
              </button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
