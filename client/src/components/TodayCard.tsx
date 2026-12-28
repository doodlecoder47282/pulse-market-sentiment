/**
 * TodayCard.tsx: the answer-first card at the top of Signals.
 *
 * What a reader opens the app for, above the fold on a phone: spot, the
 * three dealer levels the 0DTE map names (wall above / gamma flip / magnet
 * below), where spot sits between them, and the straddle range. Everything
 * comes from the map the Trade Desk already fetches (same react-query key,
 * no second request). States are kept apart: loading keeps the height,
 * unavailable says why, a map without gamma says so instead of showing
 * walls that do not exist. Descriptive only.
 *
 * The top follows board E, "Professional heat, with SNIPR" (owner approved
 * 2026-12-07; the CSS is the "Batcave pro heat" block in index.css): a heat
 * zone with the price line, a headline of a few words (shared/signalHeadline.ts)
 * and the level it is about on an amber bar; one plain sentence; then SNIPR
 * (shared/snipr.ts), which lists a level only when it is inside the move
 * options are priced for. The levels SNIPR leaves out stay on the card, in a
 * quieter list that leads to the full ladder. Everything below that is as it was.
 *
 * Board E's density (owner, 2026-12-12: "whatever presents itself cleaner"): one state chip in the heat zone
 * (the session is the header's pill; the session and the chain's expiry are in the Details), the level check in
 * view only when it failed or did not run (the fallback and with-volume chips stay), and the morning sheet and the
 * two links in the card's one Details.
 */
import { levelCalcName, levelCalcWord } from "@shared/levelPlainName";
import LevelSetChip from "@/components/levels/LevelSetChip";
import DefineLevel from "@/components/DefineLevel";
import { withVolumeGapMatters, unpricedNote } from "@shared/levelNotes";
import { WithVolumeCompare, OptionDataFacts } from "@/components/OiOnlyCompare";
import OptionLevelRecordLine from "@/components/OptionLevelRecordLine";
import { levelSheet } from "@shared/levelSheet";
import { etDate, sessionOpenMs } from "@shared/exchangeCalendar";
import { morningSheet, recordByKind, recordSummaryLine, MORNING_RECORD_MIN_TOUCHES, type MorningLevels, type TodaySoFar } from "@shared/morningSheet";
import CardDetails from "@/components/CardDetails";
import { cleanLines } from "@shared/aiContext";
import { etTimeLabel } from "@shared/etTime";
import { levelCheckChip, readAtText, morningHeadingChip, morningRowChip, recordSummaryChip, signedPoints, sniprShortLine } from "@shared/signalsCompact";
import { levelCheckLine } from "@shared/odteLevelCheck";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import DataStateChip, { dataStateChipView } from "@/components/DataStateChip";
import { useIsDemo } from "@/lib/useEdition";
import UnavailablePanel from "@/components/UnavailablePanel";
import { ArrowRight, Map as MapIcon } from "lucide-react";
import type { OdteMap } from "@shared/odteMap";
import LevelScopeNote from "@/components/LevelScopeNote";
import TodayWeek from "@/components/TodayWeek";
import { readToday } from "@shared/plainReads";
import { todayPlan, preopenIsLastSession } from "@shared/todayPlan";
import { signalHeadline, signalRead, levelText } from "@shared/signalHeadline";
import { snipr, sniprGauge, sniprMeasureNote, sniprMissingNote, sniprMoreTitle, SNIPR_NONE_NOTE, type SniprKind, type SniprLevel } from "@shared/snipr";

type MapResp = OdteMap & { forwardAsOf: string; source: string };

const SNIPR_KINDS: readonly SniprKind[] = ["ceiling", "turning point", "floor"];
/** "turning point" to "turning-point", for class names and test ids. */
const dashed = (k: string) => k.replace(/ /g, "-");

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
  const rec = useQuery<{ state: string; reason?: string | null; current: RecPart | null; earlier: RecPart | null }>({
    queryKey: ["/api/odte/level-record"],
    queryFn: async () => (await apiRequest("GET", "/api/odte/level-record")).json(),
    enabled: active && symbol === "$SPX",
    staleTime: 10 * 60_000,
    retry: false,
  });
  // The source the state chip names on screen ("Sample" in the demo edition), for the same words in the AI text.
  const isDemo = useIsDemo();
  const m = q.data;
  const sym = symbol.replace(/^\$/, "");

  if (q.isLoading) {
    return (
      <Card data-testid="today-card-loading" className="bc-surface">
        <CardContent className="min-h-[224px] p-3 text-[11px] text-muted-foreground sm:p-4">composing today's levels from the chain…
          <CardDetails id="today-card" lines={[]} ai={{ title: `Today · ${sym}`, order: 10, read: "not read yet: today's levels are being composed from the chain", states: ["loading"] }} />
        </CardContent>
      </Card>
    );
  }
  if (q.isError || !m) {
    return (
      <Card data-testid="today-card-unavailable" className="bc-surface">
        <CardContent className="min-h-[224px] p-3 sm:p-4">
          <div className="mb-2 flex items-center gap-2">
            <MapIcon className="h-4 w-4 text-amber-400" />
            <span className="text-sm font-semibold">Today · {sym}</span>
          </div>
          <UnavailablePanel title="today's levels" error={q.error} testId="today-card-unavailable-panel" compact />
          <CardDetails id="today-card" lines={[]} ai={{ title: `Today · ${sym}`, order: 10, read: "today's levels: unavailable", states: ["unavailable", String((q.error as any)?.message ?? "no map returned").slice(0, 200)] }} />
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

  // The headline and the level on the bar under it (shared/signalHeadline.ts). Nothing is read from a map
  // without priced gamma. A pin standing in for a missing ceiling or floor is not one, so it is left out here.
  const head = signalHeadline({
    price: priced ? spot : null,
    ceiling: aboveIsPin ? null : above, turningPoint: flip, floor: belowIsPin ? null : below,
  });

  // The one-line read under the headline (shared/signalHeadline.ts): the turning point, what swings tend to do
  // on the price's side of it, and what changes across it. The side is the map's read at the price. On option
  // data that is not current (the same test SNIPR uses) the line opens with whose map it is.
  const read = signalRead({
    price: spot, turningPoint: flip, side: m.band.atSpot === "long" ? "calmer" : m.band.atSpot === "short" ? "bigger" : null,
    stale: state === "ok" ? null : state === "stale" ? "held" : "last_session",
  });

  // SNIPR (shared/snipr.ts): a level is listed only when it is inside the move options price for the rest of
  // today AND the option data is current. That move is the map's range.straddle (the at-the-money call and put
  // together), the same number the plain read gives as "a move of about N points either way". With no such
  // number, or with the last session's or a held copy of the data, nothing is listed as SNIPR.
  const sn = snipr({
    price: spot,
    levels: [
      { kind: "ceiling", price: above, isPin: aboveIsPin },
      { kind: "turning point", price: flip },
      { kind: "floor", price: below, isPin: belowIsPin },
    ],
    move: m.range.straddle,
    current: state === "ok",
    staleKind: state === "stale" ? "held" : "last_session",
    // When the option quotes were last fetched well; the chain's own time when that was not recorded.
    asOfMs: (m as any).dataFacts?.fetchedAtMs ?? m.chainAsOfMs ?? null,
  });
  // A pin standing in for a missing ceiling or floor is not an end of the gauge: with either end unknown, no gauge.
  const gauge = sniprGauge(spot, belowIsPin ? null : below, aboveIsPin ? null : above);
  // Level numbers on the rows and the bar: whole for an index, cents under 1,000, as the distances beside them.
  const num = (n: number | null | undefined) => levelText(n, spot);
  // What SNIPR left out: read but outside the priced move (or not ranked, when no priced move was read), then
  // the levels the map did not find at all, which keep the note they always had ("none within 2%").
  const rest: SniprLevel[] = [...sn.outOfRange, ...sn.unranked];
  const readKinds: SniprKind[] = [...sn.shown, ...rest].map((l) => l.kind);
  const missing: SniprKind[] = SNIPR_KINDS.filter((k) => !readKinds.includes(k));
  // A ceiling or floor the map does not name: the row says which count found none and what became of this
  // morning's level of that kind (the frozen morning sheet below); the line under the rows names the measure
  // and why the Models tab can show its own at the same minute (shared/snipr.ts).
  const missingNote = (k: SniprKind): string => (k === "turning point" ? plan.notes.flip
    : sniprMissingNote(k, spot, morning.rows.find((r) => r.key === k) ?? null, state === "ok"));
  const measureNote = priced ? sniprMeasureNote(missing, m.band.atSpot === "long" ? "calmer" : m.band.atSpot === "short" ? "bigger" : null) : "";
  const ladderTitle = sniprMoreTitle(sn, [...m.ladders.above, ...m.ladders.below].map((r) => r.level));
  const slot = (k: SniprKind): "above" | "flip" | "below" => (k === "ceiling" ? "above" : k === "turning point" ? "flip" : "below");
  const shareOf = (k: SniprKind): string => (k === "ceiling" ? share(aboveOi) : k === "floor" ? share(belowOi) : "");
  // The three level numbers keep the test ids they have always had, wherever their row is drawn.
  const priceEl = (k: SniprKind) => (k === "ceiling"
    ? <span className="bc-poster bc-row-price" data-testid="today-wall-above">{num(above)}</span>
    : k === "turning point"
      ? <span className="bc-poster bc-row-price" data-testid="today-flip">{num(flip)}</span>
      : <span className="bc-poster bc-row-price" data-testid="today-magnet-below">{num(below)}</span>);
  // Straight alpha (owner, 2026-12-08): each row shows its name, its number and its distance as a signed number;
  // the sentence under it (the distance in words, what the level tends to do, its share of the map) is in the
  // card's Details, word for word. The name stays the tap target for the definition sheet.
  const rowNote = (l: SniprLevel) => `${l.name.charAt(0).toUpperCase() + l.name.slice(1)} ${num(l.price)}: ${l.note}${shareOf(l.kind) ? ` · ${shareOf(l.kind)}` : ""}.`;
  const levelRow = (l: SniprLevel, testId: string, inSnipr: boolean) => (
    <div className="bc-row" key={l.kind} data-testid={testId}>
      <div className="bc-row-text">
        <DefineLevel wrap label={l.name} value={num(l.price)}>
          <span className={`bc-poster bc-row-name${inSnipr ? ` bc-role-${dashed(l.kind)}` : ""}`}>{l.name}</span>
          <span className="bc-row-note font-mono tabular-nums" title={l.note}>{signedPoints(l.price, spot)}</span>
        </DefineLevel>
      </div>
      {priceEl(l.kind)}
    </div>
  );
  // A ceiling or floor the map does not name keeps its honest state in view ("none within 2%": the map was read
  // and has none); the longer note (this morning's level, the measure) is in the Details.
  const missingChip = (k: SniprKind): string => (k === "turning point" ? plan.notes.flip : SNIPR_NONE_NOTE.replace(/ on this expiry$/, ""));
  // The full ladder is in this card's Details: open it (the toggle, as a tap would) and bring the ladder into view.
  const openLadder = () => {
    const t = document.querySelector<HTMLButtonElement>('[data-testid="card-details-toggle-today-card"]');
    if (t && t.getAttribute("aria-expanded") !== "true") t.click();
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      const el = document.getElementById("today-ladder");
      if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
    }));
  };

  // The chips under the read: the second calculation, the blended-count fallback (or a with-volume reading that
  // moves a level), and contracts with no usable gamma. Each is a state of the levels, so each stays in view;
  // its full sentence is in the Details.
  const check = levelCheckChip(m.levelCheck);
  const compareChip = showCompare ? ((m as any).weightFallback ? "blended count" : "with-volume levels differ") : null;
  // In view: a level check that failed or did not run (owner, 2026-12-12); the compare chip as before.
  const checkInView = m.levelCheck?.state !== "match";
  const unpricedChip = unpriced && df ? `${Number(df.contractsUnpriced ?? 0).toLocaleString("en-US")} unpriced` : null;
  const limitChip = sn.limit ? `${/(\d+ in \d+)/.exec(sn.limit)?.[1] ?? "some"} outside · priced, not counted` : null;
  // A record the server keeps off by design (the sample edition) is said with the server's own reason, in the
  // Details and the AI text as on the chip, never as "not read just now" (review of #351).
  const recordOff = !rec.isError && rec.data?.state === "unavailable" && rec.data.reason ? rec.data.reason : null;
  const recordLine = recordOff ? `Record of these levels: ${recordOff}.` : recordSummaryLine(rec.data?.current ?? null, rec.data?.earlier ?? null, rec.isLoading, rec.isError);
  const recordChip = recordSummaryChip(rec.data?.current ?? null, rec.data?.earlier ?? null, rec.isLoading, rec.isError, MORNING_RECORD_MIN_TOUCHES, recordOff);
  const takenAt = mr?.levels?.takenAtMs != null ? etTimeLabel(mr.levels.takenAtMs) : null;
  const plain = readToday({
    spot, sessionState: m.session.state, dataState: m.dataState, atSpot: m.band.atSpot,
    straddle: m.range.straddle, low: m.range.low, high: m.range.high,
    above, below, aboveIsPin, belowIsPin, flip,
  });
  const chainAt = m.chainAsOfMs ?? (m as any).dataFacts?.fetchedAtMs ?? null;
  const stateChip = dataStateChipView({ state, reason: m.reason, asOf: m.chainAsOfMs ?? m.asOf, stale: m.chainStale, lastSession: (m as any).chainLastSession ?? null, source: isDemo ? "Sample" : "Schwab" }, Date.now()).text;

  // Everything this card moved off the screen, in the order its Details shows it; the same lines go to Copy for AI.
  const detailLines = cleanLines([
    `In plain words: ${plan.headline}`,
    plain.detail,
    `Session ${m.session.state} · ${m.expiry} chain.`,
    priced && `SNIPR: ${sn.line}`,
    priced && sn.limit,
    ...(priced ? [...sn.shown, ...rest].map(rowNote) : []),
    ...(priced ? missing.map((k) => `${plan.labels[slot(k)].charAt(0).toUpperCase() + plan.labels[slot(k)].slice(1)}: ${missingNote(k)}.`) : []),
    priced && measureNote,
    priced && levelCheckLine(m.levelCheck),
    priced && unpriced,
    symbol === "$SPX" && morning.heading,
    ...(symbol === "$SPX" ? morning.rows.map((r) => `${r.name.charAt(0).toUpperCase() + r.name.slice(1)} ${r.line} ${r.record}`) : []),
    ...(symbol === "$SPX" ? morning.notes : []),
    symbol === "$SPX" && recordLine,
  ]);
  // Text for the AI of what the Details draws as blocks (the ladder, the steps, the counting notes).
  const aiExtra = cleanLines([
    priced && `Above the price: ${sheet.above.lines.join(" ")}`,
    priced && `Below the price: ${sheet.below.lines.join(" ")}`,
    priced && sheet.order,
    priced && sheet.rule,
    priced && sn.detail,
    ...(priced ? plan.path.map((l, i) => `What to watch, step ${i + 1}: ${l}`) : []),
  ]);
  const ai = {
    title: `Today · ${sym} · ${m.expiry} chain`,
    order: 10,
    read: `${head.headline}${head.barLevel ? ` · ${head.barLevel.name} ${num(head.barLevel.price)}, ${head.barPhrase}` : ""}. ${read}`,
    readAt: readAtText(chainAt),
    states: cleanLines([`state chip: ${stateChip}`, `session: ${m.session.state}`, priced ? `level check: ${check.text}` : "no priced gamma", compareChip, unpricedChip, priced && `SNIPR: ${sniprShortLine(sn)}`, symbol === "$SPX" && morningHeadingChip(morning, takenAt), symbol === "$SPX" && recordChip]),
    figures: [
      { label: "Price", value: lvl(spot) },
      ...(m.gap.pct != null ? [{ label: "Gap", value: `${m.gap.pct >= 0 ? "+" : ""}${m.gap.pct.toFixed(2)}%` }] : []),
      { label: aboveIsPin ? `${levelCalcName("pin-near-price")} (in the ${levelCalcWord("net-calming-above")} slot)` : levelCalcName("net-calming-above"), value: above != null ? `${num(above)} (${signedPoints(above, spot)})` : missingChip("ceiling") },
      { label: levelCalcName("net-zero"), value: flip != null ? `${num(flip)} (${signedPoints(flip, spot)})` : missingChip("turning point") },
      { label: belowIsPin ? `${levelCalcName("pin-near-price")} (in the ${levelCalcWord("net-calming-below")} slot)` : levelCalcName("net-calming-below"), value: below != null ? `${num(below)} (${signedPoints(below, spot)})` : missingChip("floor") },
      { label: "Priced move by the close (straddle)", value: m.range.straddle != null ? `±${Math.round(m.range.straddle)}` : "not read", tag: "priced" },
      ...(symbol === "$SPX" ? morning.rows.map((r) => ({ label: `Morning ${r.name}`, value: morningRowChip(r) })) : []),
    ],
  };

  return (
    <Card data-testid="today-card" data-card="today-card" className="bc-surface">
      <CardContent className="min-h-[224px] space-y-3 p-3 sm:p-4">
        {/* Heat only here: the price line, the headline and the level it is about. The pools and the fade are
            decoration (index.css, "Batcave pro heat"); small text gets a solid pill or plate, never the pools. */}
        <div className="bc-heat -mx-3 -mt-3 sm:-mx-4 sm:-mt-4" data-testid="today-heat" data-card="today-hero">
          <div className="bc-heat-pool bc-heat-pool--a" aria-hidden="true" />
          <div className="bc-heat-pool bc-heat-pool--b" aria-hidden="true" />
          <div className="bc-heat-pool bc-heat-pool--c" aria-hidden="true" />
          <div className="bc-heat-fade" aria-hidden="true" />
          <div className="bc-head">
            <div className="bc-head-main">
              {/* Board E names the index "S&P 500"; any other symbol keeps its ticker. */}
              <span className="bc-poster bc-spot" data-testid="today-spot">{sym === "SPX" ? "S&P 500" : sym} {lvl(spot)}</span>
              {m.gap.pct != null && <span className={`bc-pill ${m.gap.pct >= 0 ? "bc-pill--up" : "bc-pill--down"}`}>gap {m.gap.pct >= 0 ? "+" : ""}{m.gap.pct.toFixed(2)}%</span>}
            </div>
            {/* One state chip (owner, 2026-12-12): the data's state, source and age. The session it overlapped is the
                header's pill; the session and the chain's expiry are a line in the Details. */}
            <span className="bc-plate">
              <DataStateChip state={state} reason={m.reason} asOf={m.chainAsOfMs ?? m.asOf} stale={m.chainStale} lastSession={(m as any).chainLastSession ?? null} source="Schwab" testId="today-state" />
            </span>
          </div>
          <h2 className="bc-poster bc-fire bc-headline" data-testid="signal-headline" data-state={head.state}>{head.headline}</h2>
          {head.barLevel && (
            <div className="bc-bar" data-testid="signal-bar">
              {/* As on board E: the number and the distance. The level's name is drawn only when the headline does not
                  already say it ("Between floor and ceiling" names two). */}
              <span className="bc-bar-level">
                <span className="bc-poster bc-bar-price">{num(head.barLevel.price)}</span>
                {!head.headline.toLowerCase().includes(head.barLevel.name) && <span className="bc-poster bc-bar-name">{head.barLevel.name}</span>}
              </span>
              <span className="bc-bar-phrase">{head.barPhrase}</span>
            </div>
          )}
        </div>

        {/* The one-line read: the turning point and what changes across it (shared/signalHeadline.ts). The plan's
            plain read and its if-then steps are in the Details, word for word. */}
        <div className="bc-sentence" hidden={plan.path.length === 0}>
          {plan.path.length > 0 && <p className="text-sm leading-snug" data-testid="today-sheet-why">{read}</p>}
        </div>

        {/* Which set the levels below belong to (owner review 2026-12-20, R-X1): the nearest expiry, the same map the
            Models daily view and the level book read (server/sharedLevels.ts). The set's name alone: the state chip in
            the header already gives the read's age, and this card's face is held to 60 words; the time with its full
            date is the chip's tap. */}
        {priced && (
          <div className="flex" data-testid="today-set">
            <LevelSetChip set="session" takenAtMs={m.chainAsOfMs ?? null} replyAtMs={Date.parse(m.asOf) || null} state={m.dataState === "stale_session" ? "last_session" : m.dataState === "stale" ? "stale" : "ok"} expiry={m.expiry} nameOnly testId="today-set-chip" />
          </div>
        )}
        {priced && (checkInView || compareChip || unpricedChip) && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]" data-testid="today-chips">
            {/* The levels compared with a second, separate calculation (shared/odteLevelCheck.ts): failed (amber) and
                not run stay in view as one short chip; a check that agreed is in the Details (owner, 2026-12-12). */}
            {checkInView && <span
              className={`rounded border px-1.5 py-0.5 ${check.tone === "warn" ? "border-amber-500/50 bg-amber-500/10 font-medium text-amber-200" : "border-border/50 text-muted-foreground"}`}
              data-testid="today-level-check"
              data-state={m.levelCheck?.state ?? "none"}
              title={levelCheckLine(m.levelCheck)}
            >
              {check.text}
            </span>}
            {/* A fallback to the blended count is a state of the levels themselves, so it stays in view; so does a
                with-volume reading that moves a level 10 points or more (2026-12-08). */}
            {compareChip && <span className="rounded border border-amber-500/40 px-1.5 py-0.5 text-amber-300" data-testid="today-with-volume-chip">{compareChip}</span>}
            {unpricedChip && <span className="rounded border border-amber-500/40 px-1.5 py-0.5 text-amber-300" data-testid="today-unpriced" title={unpriced ?? undefined}>{unpricedChip}</span>}
          </div>
        )}

        {!priced ? (
          <div className="min-h-[96px] rounded-md border border-dashed border-amber-500/30 bg-amber-500/5 p-3 text-[11px] text-amber-300" data-testid="today-no-gex">
            {m.reason ?? "the chain carries no priced gamma yet: no walls to show"}
          </div>
        ) : (
          <>
            {/* From 1920 px: SNIPR beside the levels it left out, both boxes one height (the shorter's rows and its ladder link
                centred in it), so no void stands under either. When it lists no level it is one line, so it takes the
                row and the levels go three across under it (review of #380: a dark void stood under a one-line box). */}
            <div className={`space-y-3 wide:grid wide:gap-3 wide:space-y-0 wide:[&>*]:min-w-0 ${sn.shown.length > 0 ? "wide:grid-cols-2 wide:items-stretch ultra:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : "wide:grid-cols-1 wide:items-start"}`} data-testid="today-levels" data-card="today-levels">
              {/* SNIPR: only what passes the gate. No level inside the priced move, no priced move read, or option
                  data that is not current, and the card holds the line alone (no rows, no role colours, no gauge):
                  the tag is never put on a level that did not pass. */}
              <section className="bc-card bc-snipr" data-testid="snipr-card" data-state={sn.state} aria-label="SNIPR">
                <div className="bc-snipr-head">
                  <span className="bc-poster bc-snipr-tag">SNIPR</span>
                  <p className="bc-snipr-line" data-testid="snipr-line" title={sn.line}>{sniprShortLine(sn)}</p>
                </div>
                {sn.limit && <p className="bc-snipr-limit" data-testid="snipr-limit" title={sn.limit}>{limitChip}</p>}
                {sn.shown.length > 0 && (
                  <div className="bc-snipr-body">
                    {gauge && (
                      <div className="bc-gauge" role="img" aria-label={gauge.label} data-testid="snipr-gauge">
                        <div className="bc-gauge-mark" style={{ bottom: `clamp(0px, calc(${gauge.pct}% - 2.5px), calc(100% - 5px))` }} />
                      </div>
                    )}
                    <div className="bc-rows">
                      {sn.shown.map((l) => levelRow(l, `snipr-row-${dashed(l.kind)}`, true))}
                    </div>
                  </div>
                )}
              </section>

              {/* What SNIPR left out stays on the card, quieter, and leads to the full ladder in the Details. */}
              {/* From 2560 px its rows go two across, so a level's figure stays near its name in a card half the page wide. */}
              <div className={`bc-card bc-rest ${sn.shown.length > 0 ? "wide:justify-center ultra:grid ultra:grid-cols-2 ultra:content-center ultra:gap-x-10 ultra:[&>.bc-row]:!border-t-0" : "wide:grid wide:grid-cols-3 wide:gap-x-10 wide:[&>.bc-row]:!border-t-0"}`} data-testid="snipr-rest">
                {rest.map((l) => levelRow(l, `snipr-rest-${dashed(l.kind)}`, false))}
                {missing.map((k) => (
                  <div className="bc-row" key={k} data-testid={`snipr-rest-${dashed(k)}`}>
                    <div className="bc-row-text">
                      <DefineLevel wrap label={plan.labels[slot(k)]} value={num(null)}>
                        <span className="bc-poster bc-row-name">{plan.labels[slot(k)]}</span>
                        <span className="bc-row-note" title={missingNote(k)}>{missingChip(k)}</span>
                      </DefineLevel>
                    </div>
                    {priceEl(k)}
                  </div>
                ))}
                <button type="button" className={`bc-open ${sn.shown.length > 0 ? "ultra:col-span-2" : "wide:col-span-3"}`} onClick={openLadder} data-testid="snipr-out-of-range">
                  <span className="bc-open-text">
                    <span className="bc-poster bc-open-title">{ladderTitle}</span>
                  </span>
                  <ArrowRight className="bc-open-arrow h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </>
        )}

        {/* The card's one Details (straight alpha): first the morning sheet and the two links (owner, 2026-12-12: board
            E's density; kept mounted, so their ids stay in the page, and shown only while open), then the plain read,
            the full SNIPR and level sentences, the morning sheet in full, the ladder, the full record, how the levels
            are counted and this week's levels. Apart from the kept blocks, nothing in it is mounted while closed, so
            the record and the week's map are not requested until it opens. */}
        <CardDetails id="today-card" lines={detailLines} ai={ai} aiExtra={aiExtra} kept={<>
            {/* The morning sheet: today's first levels, which do not move, each with what happened at it since, and
                one chip of the record with its counts (owner 2026-12-01: levels that stay put and mean something).
                The sentences, each level's record and how to read them are the Details' lines under it. */}
            {symbol === "$SPX" && priced && (
              <div className="space-y-1 rounded-md border border-amber-500/30 bg-background/40 p-2" data-testid="today-morning-sheet" data-state={morning.state} data-card="today-morning">
                <div className="text-xs font-semibold text-foreground/90" data-testid="today-morning-heading" title={morning.heading}>{morningHeadingChip(morning, takenAt)}</div>
                {morning.rows.length > 0 && (
                  <ul className="space-y-0.5">
                    {morning.rows.map((r) => (
                      <li key={r.key} className="text-sm leading-snug" data-testid={`today-morning-${r.key}`} data-status={r.status} title={`${r.line} ${r.record}`}>{morningRowChip(r)}</li>
                    ))}
                  </ul>
                )}
                {/* One chip of the record, today's measure with its counts; the full line is in the lines under it. */}
                <p className="text-xs text-muted-foreground" data-testid="today-record-summary" title={recordLine}>{recordChip}</p>
              </div>
            )}
            {/* Two links, as small chips: the full ladder on the Trade Desk, the full option map on Heatseeker. */}
            {((priced && onOpenDesk) || (symbol === "$SPX" && onOpenMap)) && (
              <div className="flex flex-wrap gap-2 text-xs">
                {priced && onOpenDesk && <button type="button" onClick={onOpenDesk} className="inline-flex min-h-[44px] items-center text-amber-300 underline-offset-2 hover:underline sm:min-h-0" data-testid="today-open-desk">Trade Desk ladder</button>}
                {symbol === "$SPX" && onOpenMap && <button type="button" onClick={onOpenMap} className="inline-flex min-h-[44px] items-center text-primary underline-offset-2 hover:underline sm:min-h-0" data-testid="today-open-map">Heatseeker map</button>}
              </div>
            )}
          </>}>
          {priced && (
            <>
              {/* The level sheet (shared/levelSheet.ts; owner 2026-12-01): what sits above the price and what sits
                  below it, in order. Descriptive: the order is distance, not a forecast. */}
              <div className="space-y-1.5" id="today-ladder" data-testid="today-level-sheet">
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
              </div>
              {symbol === "$SPX" && <OptionLevelRecordLine />}
              <div className="space-y-1.5 text-xs text-muted-foreground" data-testid="today-about">
                <p data-testid="today-sheet-rule">{sheet.rule}</p>
                <p data-testid="snipr-move-note">{sn.detail}</p>
                {plan.path.length > 0 && (
                  <div data-testid="today-path-steps">
                    <div className="font-semibold uppercase tracking-wider">What to watch, step by step</div>
                    <ol className="mt-1 list-decimal space-y-1 pl-5 leading-snug">
                      {plan.path.map((line, i) => <li key={i}>{line}</li>)}
                    </ol>
                  </div>
                )}
                <WithVolumeCompare served={{ ceiling: m.landmarks.wallAbove ?? null, floor: m.landmarks.magnetBelow ?? null, turningPoint: m.landmarks.flip ?? null }} withVolume={(m as any).withVolume} fallback={(m as any).weightFallback} intraday={(m as any).dataFacts?.intraday} volume={(m as any).dataFacts?.volume} testId="today-with-volume" />
                <OptionDataFacts facts={(m as any).dataFacts} testId="today-data-facts" />
                <LevelScopeNote panel="today" />
              </div>
            </>
          )}
          {/* the same levels for the week's last expiry (index only): mounted only with the Details open */}
          {priced && symbol === "$SPX" && (
            <div className="space-y-1" data-testid="today-week-block">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">This week's levels (the week's last expiry)</div>
              <TodayWeek symbol={symbol} active={active} />
            </div>
          )}
        </CardDetails>
      </CardContent>
    </Card>
  );
}
