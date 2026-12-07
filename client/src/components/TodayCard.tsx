/**
 * TodayCard.tsx: the answer-first card at the top of Signals.
 *
 * What a reader opens the app for, above the fold on a phone: spot, the
 * three dealer levels the 0DTE map names (wall above / gamma flip / magnet
 * below), where spot sits between them, and the straddle range. Everything
 * comes from the map the Trade Desk already fetches (same react-query key,
 * no second request). States are kept apart: loading keeps the height,
 * unavailable says why, a map without gamma says so instead of showing
 * walls that do not exist. Descriptive only. It opens with one plain
 * sentence (shared/plainReads.ts readToday) and closes with the projected
 * levels, so the top of the app answers "what is
 * today" before anything else.
 */
import DefineLevel from "@/components/DefineLevel";
import { withVolumeGapMatters, unpricedNote } from "@shared/levelNotes";
import { WithVolumeCompare, OptionDataFacts } from "@/components/OiOnlyCompare";
import OptionLevelRecordLine from "@/components/OptionLevelRecordLine";
import { levelSheet } from "@shared/levelSheet";
import { etDate, sessionOpenMs } from "@shared/exchangeCalendar";
import { morningSheet, recordByKind, recordSummaryLine, type MorningLevels, type TodaySoFar } from "@shared/morningSheet";
import QuickDetails from "@/components/QuickDetails";
import { levelCheckLine } from "@shared/odteLevelCheck";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import DataStateChip from "@/components/DataStateChip";
import UnavailablePanel from "@/components/UnavailablePanel";
import { Map as MapIcon } from "lucide-react";
import type { OdteMap } from "@shared/odteMap";
import PlainRead from "@/components/PlainRead";
import LevelScopeNote from "@/components/LevelScopeNote";
import TodayWeek from "@/components/TodayWeek";
import { readToday } from "@shared/plainReads";
import { todayPlan, preopenIsLastSession } from "@shared/todayPlan";

type MapResp = OdteMap & { forwardAsOf: string; source: string };

// One level tile. Phone: a row (label + note left, number right) so the three
// tiles stack in price order. From 640 px: a column of label / number / note.
const LEVEL_TILE = "flex items-center justify-between gap-3 rounded-md border bg-muted/10 px-3 py-2 sm:block sm:p-2.5";

const lvl = (n: number | null | undefined) => (n == null ? "n/a" : Math.round(n).toLocaleString("en-US"));

export default function TodayCard({ symbol = "$SPX", onOpenDesk, onOpenMap, active = true }: { symbol?: string; onOpenDesk?: () => void; onOpenMap?: () => void; active?: boolean }) {
  const q = useQuery<MapResp>({
    queryKey: ["/api/odte/map", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/odte/map?symbol=${encodeURIComponent(symbol)}`)).json(),
    // Polls only while the opening tab is showing (the card stays mounted above the tabs).
    // `enabled` is what refetches on return: re-enabled with data older than staleTime, it fetches at once.
    enabled: active,
    refetchInterval: active ? 60_000 : false,
    staleTime: 30_000,
    retry: false,
  });
  // The option-level record, shared with the record line below (same key, so one request): the morning sheet
  // puts each kind's counts beside its level.
  type RecPart = { measure: string; record: NonNullable<Parameters<typeof recordByKind>[0]> & { sessions?: number; firstSession?: string | null; lastSession?: string | null } };
  const rec = useQuery<{ state: string; current: RecPart | null; earlier: RecPart | null }>({
    queryKey: ["/api/odte/level-record"],
    queryFn: async () => (await apiRequest("GET", "/api/odte/level-record")).json(),
    enabled: active && symbol === "$SPX",
    staleTime: 10 * 60_000,
    retry: false,
  });
  const m = q.data;
  const sym = symbol.replace(/^\$/, "");

  if (q.isLoading) {
    return (
      <Card data-testid="today-card-loading">
        <CardContent className="min-h-[224px] p-3 text-[11px] text-muted-foreground sm:p-4">composing today's levels from the chain…</CardContent>
      </Card>
    );
  }
  if (q.isError || !m) {
    return (
      <Card data-testid="today-card-unavailable">
        <CardContent className="min-h-[224px] p-3 sm:p-4">
          <div className="mb-2 flex items-center gap-2">
            <MapIcon className="h-4 w-4 text-amber-400" />
            <span className="text-sm font-semibold">Today · {sym}</span>
          </div>
          <UnavailablePanel title="today's levels" error={q.error} testId="today-card-unavailable-panel" compact />
        </CardContent>
      </Card>
    );
  }

  const spot = m.spot;
  const above = m.landmarks.wallAbove ?? (m.landmarks.pin != null && m.landmarks.pin > spot ? m.landmarks.pin : null);
  const below = m.landmarks.magnetBelow ?? (m.landmarks.pin != null && m.landmarks.pin < spot ? m.landmarks.pin : null);
  // When the wall/magnet is missing and the pin fills the slot, label it as the pin.
  const aboveIsPin = m.landmarks.wallAbove == null && above != null;
  const belowIsPin = m.landmarks.magnetBelow == null && below != null;
  const flip = m.landmarks.flip;
  const priced = m.dataState !== "no_gex";
  // Which notes must be on the card (shared/levelNotes.ts): the blended-count fallback always; the with-volume
  // comparison when it moves a level 10 points or more; unpriced contracts when a fifth or more were not priced.
  const df = (m as any).dataFacts;
  const showCompare = !!(m as any).weightFallback || withVolumeGapMatters(
    { ceiling: m.landmarks.wallAbove ?? null, floor: m.landmarks.magnetBelow ?? null, turningPoint: m.landmarks.flip ?? null },
    (m as any).withVolume, !!df?.intraday || (df?.volume != null && df.volume > 0));
  const unpriced = unpricedNote(df?.contractsPriced, df?.contractsUnpriced);
  // After the close the map is the last session's, read after it finished: that is "last session", not stale.
  const state = m.dataState === "no_gex" ? "no_data" : m.dataState === "stale_session" ? "last_session" : m.dataState === "stale" ? "stale"
    // Before the open: overnight the option data is hours old (seen: "OK" on a 10-hour-old read) and is the
    // last session's; nearer the open it is re-read every minute and is a live pre-market read.
    // Judged on when the option quotes were fetched: the index's own quote time stands at the prior close
    // all morning, which would call a one-minute-old pre-market read "last session".
    : preopenIsLastSession(m.session.state, (m as any).dataFacts?.fetchedAtMs ?? m.chainAsOfMs ?? null, Date.now()) ? "last_session" : "ok";
  const aboveOi = m.strikes.find((s) => s.strike === above);
  const belowOi = m.strikes.find((s) => s.strike === below);
  const share = (s?: { share: number }) => (s ? `${(s.share * 100).toFixed(0)}% of the option map nearby` : "");

  const plan = todayPlan({
    symbol, spot, sessionState: m.session.state, dataState: m.dataState, atSpot: m.band.atSpot,
    straddle: m.range.straddle, low: m.range.low, high: m.range.high, above, below, flip,
    // Only when it is the index's own quote time; a receive time standing in for it is not "last priced".
    readAtMs: (m as any).dataFacts?.indexQuoteTime === false ? null : (m.chainAsOfMs ?? null),
  });

  // The day's first levels, left as they were (shared/morningSheet.ts), with what happened at each and its record.
  const mr = (m as any).morning as { state: "ok" | "not_taken" | "demo" | "unavailable"; levels: MorningLevels | null } | undefined;
  // The record that matches this morning's count: open interest alone, or the labelled fallback's own tally
  // (the two are never added together, shared/optionLevelRecord.ts).
  const recPart = mr?.levels?.weightingKind === "oi_plus_quarter_volume" ? rec.data?.earlier ?? null : rec.data?.current ?? null;
  const recordOf = recPart && recPart.record.sessions
    ? `mornings counted on ${recPart.measure}, ${recPart.record.firstSession === recPart.record.lastSession ? recPart.record.firstSession : `${recPart.record.firstSession} to ${recPart.record.lastSession}`} (${recPart.record.sessions} session${recPart.record.sessions === 1 ? "" : "s"})`
    : null;
  const nowMs = Date.now(), dayEt = etDate(nowMs), openMs = sessionOpenMs(dayEt);
  const morning = morningSheet(mr?.levels ?? null, ((m as any).todaySoFar as TodaySoFar | null) ?? null, recordByKind(recPart?.record), {
    state: mr == null || mr.state === "unavailable" ? "unavailable" : mr.state === "demo" ? "demo" : undefined,
    noMap: openMs == null ? "no_session" : nowMs < openMs ? "before_open" : "none_kept",
    recordOf,
  });

  // What is above and below the price, in order (shared/levelSheet.ts), from the same levels the tiles show.
  const sheet = levelSheet({ spot, above, below, aboveIsPin, belowIsPin, high: m.range.high, low: m.range.low, ladders: m.ladders });

  return (
    <Card data-testid="today-card">
      <CardContent className="min-h-[224px] space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-3">
            <span className="text-3xl leading-none tracking-wide tabular-nums sm:text-4xl" style={{ fontFamily: "'Bebas Neue', sans-serif" }} data-testid="today-spot">{sym} {lvl(spot)}</span>
            {m.gap.pct != null && <span className={`font-mono text-xs ${m.gap.pct >= 0 ? "text-emerald-300" : "text-rose-300"}`}>gap {m.gap.pct >= 0 ? "+" : ""}{m.gap.pct.toFixed(2)}%</span>}
            <span className="font-mono text-[11px] text-muted-foreground">{m.session.state} · {m.expiry} chain</span>
          </div>
          <DataStateChip state={state} reason={m.reason} asOf={m.chainAsOfMs ?? m.asOf} stale={m.chainStale} lastSession={(m as any).chainLastSession ?? null} source="Schwab" testId="today-state" />
        </div>

        {/* the answer first, in ordinary words (shared/plainReads.ts) */}
        {/* The answer is the plain plan (shared/todayPlan.ts); "more" keeps the model's own wording and limits. */}
        <PlainRead testId="today-plain" read={{ answer: plan.headline, detail: readToday({
          spot, sessionState: m.session.state, dataState: m.dataState, atSpot: m.band.atSpot,
          straddle: m.range.straddle, low: m.range.low, high: m.range.high,
          above, below, aboveIsPin, belowIsPin, flip,
        }).detail }} />

        {!priced ? (
          <div className="min-h-[96px] rounded-md border border-dashed border-amber-500/30 bg-amber-500/5 p-3 text-[11px] text-amber-300" data-testid="today-no-gex">
            {m.reason ?? "the chain carries no priced gamma yet: no walls to show"}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" data-testid="today-levels">
              <div className={LEVEL_TILE + " border-border/60"}>
                <div className="min-w-0">
                  {/* One tap target holds the name and, on a phone, the note under it: a padded name alone overlapped the note. */}
                  <DefineLevel wrap label={plan.labels.above} value={lvl(above)}>
                    <span className="block font-mono text-[10px] uppercase tracking-widest text-muted-foreground underline decoration-dotted decoration-muted-foreground/60 underline-offset-[3px]">{plan.labels.above}</span>
                    <span className="block truncate font-mono text-[10px] text-muted-foreground sm:hidden">{plan.notes.above}{above != null && share(aboveOi) ? ` · ${share(aboveOi)}` : ""}</span>
                  </DefineLevel>
                </div>
                <div className="font-mono text-xl font-semibold tabular-nums text-rose-300 sm:text-2xl" data-testid="today-wall-above">{lvl(above)}</div>
                <div className="hidden font-mono text-[10px] text-muted-foreground sm:block">{plan.notes.above}{above != null && share(aboveOi) ? ` · ${share(aboveOi)}` : ""}</div>
              </div>
              <div className={LEVEL_TILE + " border-amber-500/50"}>
                <div className="min-w-0">
                  {/* One tap target holds the name and, on a phone, the note under it: a padded name alone overlapped the note. */}
                  <DefineLevel wrap label={plan.labels.flip} value={lvl(flip)}>
                    <span className="block font-mono text-[10px] uppercase tracking-widest text-amber-300 underline decoration-dotted decoration-muted-foreground/60 underline-offset-[3px]">{plan.labels.flip}</span>
                    <span className="block truncate font-mono text-[10px] text-muted-foreground sm:hidden">{plan.notes.flip}</span>
                  </DefineLevel>
                </div>
                <div className="font-mono text-xl font-semibold tabular-nums text-amber-200 sm:text-2xl" data-testid="today-flip">{lvl(flip)}</div>
                <div className="hidden font-mono text-[10px] text-muted-foreground sm:block">{plan.notes.flip}</div>
              </div>
              <div className={LEVEL_TILE + " border-border/60"}>
                <div className="min-w-0">
                  {/* One tap target holds the name and, on a phone, the note under it: a padded name alone overlapped the note. */}
                  <DefineLevel wrap label={plan.labels.below} value={lvl(below)}>
                    <span className="block font-mono text-[10px] uppercase tracking-widest text-muted-foreground underline decoration-dotted decoration-muted-foreground/60 underline-offset-[3px]">{plan.labels.below}</span>
                    <span className="block truncate font-mono text-[10px] text-muted-foreground sm:hidden">{plan.notes.below}{below != null && share(belowOi) ? ` · ${share(belowOi)}` : ""}</span>
                  </DefineLevel>
                </div>
                <div className="font-mono text-xl font-semibold tabular-nums text-emerald-300 sm:text-2xl" data-testid="today-magnet-below">{lvl(below)}</div>
                <div className="hidden font-mono text-[10px] text-muted-foreground sm:block">{plan.notes.below}{below != null && share(belowOi) ? ` · ${share(belowOi)}` : ""}</div>
              </div>
            </div>

            {/* The levels compared with a second, separate calculation (shared/odteLevelCheck.ts). A match is one quiet
                line; a difference is in amber and stays in view; no check is said as no check, never as a match. */}
            <p
              className={`text-[11px] ${m.levelCheck?.state === "differs" ? "rounded border border-amber-500/50 bg-amber-500/10 px-2 py-1 font-medium text-amber-200" : "text-muted-foreground"}`}
              data-testid="today-level-check"
              data-state={m.levelCheck?.state ?? "none"}
              title={m.levelCheck?.basis}
            >
              {levelCheckLine(m.levelCheck)}
            </p>

            {/* A fallback to the blended count is a state of the levels themselves, so it stays in view. */}
            {showCompare && (
              <WithVolumeCompare served={{ ceiling: m.landmarks.wallAbove ?? null, floor: m.landmarks.magnetBelow ?? null, turningPoint: m.landmarks.flip ?? null }} withVolume={(m as any).withVolume} fallback={(m as any).weightFallback} intraday={(m as any).dataFacts?.intraday} volume={(m as any).dataFacts?.volume} testId="today-with-volume" />
            )}
            {unpriced && <p className="text-xs text-amber-300" data-testid="today-unpriced">{unpriced}</p>}

            {/* The morning sheet: today's first levels, which do not move, each with what happened at it since and
                the record of that kind of level (owner 2026-12-01: levels that stay put and mean something). */}
            {symbol === "$SPX" && (
              <div className="space-y-1.5 rounded-md border border-amber-500/30 bg-background/40 p-2" data-testid="today-morning-sheet" data-state={morning.state}>
                <div className="text-xs font-semibold text-foreground/90" data-testid="today-morning-heading">{morning.heading}</div>
                {morning.rows.length > 0 && (
                  <ul className="space-y-1.5">
                    {morning.rows.map((r) => (
                      <li key={r.key} data-testid={`today-morning-${r.key}`} data-status={r.status}>
                        <p className="text-sm leading-snug"><span className="font-semibold">{r.name.charAt(0).toUpperCase() + r.name.slice(1)}</span> {r.line} <span className="text-xs text-muted-foreground">{r.record}</span></p>
                      </li>
                    ))}
                  </ul>
                )}
                {morning.notes.length > 0 && (
                  <details className="text-xs text-muted-foreground" data-testid="today-morning-notes">
                    <summary className="inline-flex min-h-[44px] cursor-pointer items-center underline underline-offset-2 lg:min-h-[28px]">How to read these</summary>
                    {morning.notes.map((n) => <p key={n} className="mt-1">{n}</p>)}
                  </details>
                )}
              </div>
            )}

            {/* The level sheet (shared/levelSheet.ts; owner 2026-12-01): what sits above the price and what sits
                below it, in order. Descriptive: the order is distance, not a forecast. The four-step list it
                replaces is one tap away, in the notes under the record. */}
            <div className="space-y-1.5" data-testid="today-level-sheet">
              {/* The turning-point sentence stays in view (the if-then); the two columns are one tap away: the tiles
                  and the morning sheet already give the levels, the columns add what lies beyond them (V26). */}
              {plan.path.length > 0 && <p className="text-sm leading-snug" data-testid="today-sheet-why">{plan.path[0]}</p>}
              <QuickDetails id="today-now-ladder" label="What sits above and below the price now, in order" startClosed>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {([["above", "Above the price", sheet.above, "border-rose-500/40"], ["below", "Below the price", sheet.below, "border-emerald-500/40"]] as const).map(([key, title, side, tone]) => (
                  <div key={key} className={`rounded-md border ${tone} bg-background/40 p-2`} data-testid={`today-sheet-${key}`} data-kind={side.kind}>
                    <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</div>
                    <p className="mt-0.5 text-sm font-medium leading-snug">{side.lines[0]}</p>
                    {side.lines.slice(1).map((l) => <p key={l} className="text-xs leading-snug text-muted-foreground">{l}</p>)}
                  </div>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground" data-testid="today-sheet-order">{sheet.order}</p>
              </QuickDetails>
            </div>

            {/* The position bar and the "long gamma at spot" line are gone (V26): the tiles, the morning sheet and the
                plain read already say where the levels are and which side the price is on. */}
            {onOpenDesk && (
              <p className="text-xs text-muted-foreground">
                <button type="button" onClick={onOpenDesk} className="inline-flex min-h-[44px] items-center text-amber-300 underline-offset-2 hover:underline sm:min-h-0" data-testid="today-open-desk">full ladder on the Trade Desk</button>
              </p>
            )}

            {/* One line of the record in view, with its counts; every level's tally and each touch one tap away. */}
            <p className="text-xs text-muted-foreground" data-testid="today-record-summary">{recordSummaryLine(rec.data?.current ?? null, rec.data?.earlier ?? null, rec.isLoading, rec.isError)}</p>
            <QuickDetails id="today-record" label="The full record of these levels" startClosed>
            <OptionLevelRecordLine />
            </QuickDetails>

            {/* How the levels are counted and when they were read: one tap away (seen live 2026-11-30: these three
                notes were 163 of the card's 1,009 words, between the levels and what to watch). */}
            <details className="text-xs text-muted-foreground" data-testid="today-about">
              <summary className="inline-flex min-h-[44px] cursor-pointer items-center underline underline-offset-2 lg:min-h-[28px]">How these levels are counted, and when they were read</summary>
              <div className="mt-1 space-y-1.5">
                <p data-testid="today-sheet-rule">{sheet.rule}</p>
                {plan.path.length > 0 && (
                  <div data-testid="today-path-steps">
                    <div className="font-semibold uppercase tracking-wider">What to watch, step by step</div>
                    <ol className="mt-1 list-decimal space-y-1 pl-5 leading-snug">
                      {plan.path.map((line, i) => <li key={i}>{line}</li>)}
                    </ol>
                  </div>
                )}
                {!showCompare && (
                <WithVolumeCompare served={{ ceiling: m.landmarks.wallAbove ?? null, floor: m.landmarks.magnetBelow ?? null, turningPoint: m.landmarks.flip ?? null }} withVolume={(m as any).withVolume} fallback={(m as any).weightFallback} intraday={(m as any).dataFacts?.intraday} volume={(m as any).dataFacts?.volume} testId="today-with-volume" />
                )}
                <OptionDataFacts facts={(m as any).dataFacts} testId="today-data-facts" />
                <LevelScopeNote panel="today" />
              </div>
            </details>
          </>
        )}

        {/* the same levels for the week's last expiry (index only) */}
        {priced && symbol === "$SPX" && (
          <QuickDetails id="today-week" label="This week's levels (the week's last expiry)" startClosed>
            {/* Closed sections are not mounted, so the week's map is not requested until it is opened. */}
            <TodayWeek symbol={symbol} active={active} />
          </QuickDetails>
        )}


        {/* The projected-path card ("three reads of the centre", ending "None of these lines is a forecast")
            is no longer on this card: it gave the reader nothing to act on. The Models and Heatseeker tabs
            own projection. */}
        {symbol === "$SPX" && onOpenMap && (
          <button type="button" onClick={onOpenMap} className="min-h-[44px] text-sm text-primary underline-offset-2 hover:underline lg:min-h-0" data-testid="today-open-map">
            See the full option map on Heatseeker
          </button>
        )}
      </CardContent>
    </Card>
  );
}
