// client/src/components/outlook/outlookData.tsx
//
// The Outlook tab's reads and every number its cards show, in one place (HMDI-3: Outlook split into registered cards,
// docs/HMDI_FRAMEWORK.md section 4). Moved from Outlook.tsx as it was: the same four requests under the same
// react-query keys (the Chain Audit panel and the level board share them), the same shared/outlook.ts and
// shared/outlookCompact.ts computations, the same moved text. Nothing is computed twice:
//   - On the Outlook tab, <OutlookDataProvider> computes once and every card reads it (useOutlook).
//   - A card on another tab's stack or on a Workspace board has no provider: it brings its own (withOutlookData),
//     whose requests share the keys above, so a second card there does not read again.
import { levelCalcWord } from "@shared/levelPlainName";
import { createContext, useContext, useMemo, type ComponentType, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { dataStateChipView } from "@/components/DataStateChip";
import { plainLevelName } from "@shared/plainLevelName";
import {
  rankLevels, shortLevelName, OUTLOOK_AT_PCT, outlookWindows, windowLines, windowHasContent, outlookChart, outlookSentence, collarLevels, boardOutlookLevels, outlookLevelInputs, sharePct, shortDate,
  type ExpiryRow, type OutlookEvent, type BoardLine, type CollarIn,
} from "@shared/outlook";
import { OUTLOOK_LEVEL_SETS, levelRecordLine, levelSetOf, nearestFace, outlookRangeInput, setLines, basedLevels, PRICED_RANGE_WORDS, type RecordSource } from "@shared/outlookFace";
import { buildRangeChart, pillGap, type RangeCandle } from "@shared/rangeChart";
import { NO_WEEKS, type OutlookRecordView } from "@shared/outlookWindowRecord";
import type { LevelRecord } from "@shared/levelRecord";
import { dailyBarEtDate } from "@shared/macroCalendar";
import { wordCount } from "@shared/aiContext";
import { longPeriods } from "@shared/longBarLevels";
import { expiryRemovals, outlookLead, spanEnd, type OutlookSpan } from "@shared/outlookLead";
import { RANGE_BOX } from "@/components/RangeChart";
import {
  dteReadChip, eventsStateChip, fullDatesIn, nextEventsChip, oiStateChip, strikeCoverageChip, visibleOutlookSentence,
} from "@shared/outlookCompact";
import { readAtChip, readAtText } from "@shared/signalsCompact";
import { fullDate } from "@shared/fullDate";
import { etDate } from "@shared/exchangeCalendar";

interface AuditResp {
  spot?: number; asOf?: number; stale?: boolean; staleReason?: string;
  chainAsOfMs?: number; chainStale?: boolean; chainLastSession?: boolean;
  audit?: {
    expiries?: ExpiryRow[]; dteRead?: number;
    oiState?: { source?: string; sessionDate?: string | null; note?: string | null } | null;
    chainCoverage?: { belowPct: number; abovePct: number; complete: boolean } | null;
  };
}
interface BoardResp {
  asOf?: number; forSession?: string; sessionOpen?: boolean;
  tickers?: Array<{ symbol: string; price: number | null; quoteState: string; quoteReason: string | null; levels?: BoardLine[]; levelsState?: string; levelsReason?: string | null }>;
  cases?: { symbol: string; levelsWithoutOptions?: BoardLine[]; optionsState?: string; optionsReason?: string | null; optionsExpiry?: string | null } | null;
}
interface CalResp { events?: Array<{ date: string; type: string; label: string }>; warnings?: string[] }
interface CollarResp { current?: CollarIn }
interface BarsResp { candles?: Array<{ datetime: number; open: number; high: number; low: number; close: number }>; dataState?: string; reason?: string | null }
interface BarRecordResp { state?: string; reason?: string | null; record?: LevelRecord | null }
interface OptionRecordResp { state?: string; reason?: string | null; current?: { record?: LevelRecord | null } | null }

export const SYMBOL = "$SPX";
export const px = (n: number) => Math.round(n).toLocaleString("en-US");
export const signed = (n: number) => `${n >= 0 ? "+" : "-"}${px(Math.abs(n))}`;
export const pct = (f: number) => `${(f * 100).toFixed(f !== 0 && Math.abs(f) < 0.1 ? 1 : 0)}%`;
// The quote's state on the level board, as a chip: each state its own words (stale, age unknown, not read).
const QUOTE_CHIP: Record<string, string> = { stale: "quote stale", age_unknown: "quote age unknown", unavailable: "board quote not read" };

function useOutlookCompute(active: boolean) {
  // The same keys and requests the Chain Audit panel and the level board use, so an open tab shares their reads.
  const audit = useQuery<AuditResp>({
    queryKey: ["/api/chain-audit", SYMBOL],
    queryFn: async () => (await apiRequest("GET", `/api/chain-audit?symbol=${encodeURIComponent(SYMBOL)}&dte=60`)).json(),
    enabled: active, refetchInterval: active ? 60_000 : false, staleTime: 50_000, retry: false,
  });
  const board = useQuery<BoardResp>({
    queryKey: ["/api/desk/board"],
    queryFn: async () => (await apiRequest("GET", "/api/desk/board")).json(),
    enabled: active, refetchInterval: active ? 30_000 : false, staleTime: 15_000, retry: false,
  });
  const cal = useQuery<CalResp>({
    queryKey: ["/api/vol-calendar"],
    queryFn: async () => (await apiRequest("GET", "/api/vol-calendar")).json(),
    enabled: active, staleTime: 60 * 60_000, retry: false,
  });
  const collar = useQuery<CollarResp>({
    queryKey: ["/api/jpm-collar"],
    queryFn: async () => (await apiRequest("GET", "/api/jpm-collar")).json(),
    enabled: active, staleTime: 10 * 60_000, retry: false,
  });

  // Schwab's finished daily bars for the index, two years in one read: the newest are the picture's candles, and the
  // whole of it holds the prior quarter and the prior year (R-O7).
  const bars = useQuery<BarsResp>({
    queryKey: ["/api/market/price-history", SYMBOL, "year-2-daily"],
    queryFn: async () => (await apiRequest("GET", `/api/market/price-history/${encodeURIComponent(SYMBOL)}?periodType=year&period=2&frequencyType=daily&frequency=1`)).json(),
    enabled: active, staleTime: 10 * 60_000, retry: false,
  });
  // The stored level records (the Models chart and the Trade Desk read the same two): what the index did at each kind of level.
  const barRecord = useQuery<BarRecordResp>({
    queryKey: ["/api/desk/level-record"],
    queryFn: async () => (await apiRequest("GET", "/api/desk/level-record")).json(),
    enabled: active, staleTime: 30 * 60_000, retry: false,
  });
  const optionRecord = useQuery<OptionRecordResp>({
    queryKey: ["/api/odte/level-record"],
    queryFn: async () => (await apiRequest("GET", "/api/odte/level-record")).json(),
    enabled: active, staleTime: 30 * 60_000, retry: false,
  });
  // This tab's own week-by-week record (server/outlookWindowRecord.ts).
  const weekRecord = useQuery<OutlookRecordView>({
    queryKey: ["/api/outlook/window-record"],
    queryFn: async () => (await apiRequest("GET", "/api/outlook/window-record")).json(),
    enabled: active, staleTime: 10 * 60_000, retry: false,
  });

  const now = Date.now();
  const today = etDate(now);
  const spx = board.data?.tickers?.find((t) => t.symbol === SYMBOL);
  // The price the distances are measured from: the board's quote, else the chain's own underlying price.
  const spot = spx?.price ?? audit.data?.spot ?? null;
  const spotFrom = spx?.price != null ? "the level board's quote" : audit.data?.spot != null ? "the option chain's underlying price" : null;
  const expiries = audit.data?.audit?.expiries ?? [];
  const events: OutlookEvent[] = useMemo(() => (cal.data?.events ?? []).map((e) => ({ date: e.date, label: e.label, type: e.type })), [cal.data]);
  const col = useMemo(() => collarLevels(collar.data?.current), [collar.data]);

  // Bar levels from the board's list merged without option landmarks; option-map levels only while the board says its map is current.
  const cases = board.data?.cases && board.data.cases.symbol === SYMBOL ? board.data.cases : null;
  const fromBoard = useMemo(
    () => (spx ? boardOutlookLevels({ all: spx.levels, withoutOptions: cases?.levelsWithoutOptions ?? null, optionsState: cases?.optionsState ?? null, optionsReason: cases?.optionsReason ?? null, optionsExpiry: cases?.optionsExpiry ?? null }) : { levels: [], optionsNote: null }),
    [spx, cases],
  );
  const levels = useMemo(() => rankLevels(outlookLevelInputs(fromBoard.levels, expiries, today, col.levels), spot), [fromBoard, expiries, col, spot, today]);
  const windows = useMemo(() => outlookWindows(today, expiries, events, spot), [today, expiries, events, spot]);
  const chart = useMemo(() => outlookChart(today, spot, expiries, levels, events), [today, spot, expiries, levels, events]);
  // ── the picture (R-O2): daily candles, the priced range ahead, a line out to each nearest level ──
  const allBars = useMemo(() => (bars.data?.candles ?? []).map((c) => ({ date: dailyBarEtDate(c.datetime, etDate), open: c.open, high: c.high, low: c.low, close: c.close })), [bars.data]);
  const candles: RangeCandle[] = useMemo(() => allBars.slice(-63).map((c) => ({ iso: c.date, o: c.open, h: c.high, l: c.low, c: c.close })), [allBars]);
  // The prior quarter's and prior year's levels: null while the bars are being read, each period's own reason when it has none.
  const longLevels = useMemo(() => (bars.data ? longPeriods(allBars, today) : null), [bars.data, allBars, today]);
  const longNotRead = bars.isError ? "Prior quarter and prior year: not read, the request for daily bars failed." : !bars.data ? "Reading two years of daily bars." : null;
  const candlesNote = bars.isError ? "Daily candles not read: the request failed." : !bars.data ? null : candles.length ? null : `Daily candles not read: ${bars.data.reason ?? "Schwab returned no daily bars"}.`;
  const range = useMemo(() => {
    if (!chart || spot == null) return null;
    const input = outlookRangeInput(chart, spot, candles, today, (l) => l.untilIso ?? null);
    // One picture for each span the reader can pick (R-O6): the same levels and prices, a nearer or a farther last date.
    const of = (span: OutlookSpan) => {
      const end = spanEnd(span, today, chart.expiries) ?? input.endIso, cut = { ...input, endIso: end, bands: input.bands.map((b) => ({ ...b, pts: b.pts.filter((q) => !end || q.iso <= end) })) };
      const wide = buildRangeChart({ ...cut, labelGap: pillGap(RANGE_BOX.wide) }), narrow = buildRangeChart({ ...cut, narrow: true, labelGap: pillGap(RANGE_BOX.narrow, true) });
      return wide && narrow ? { wide, narrow } : null;
    };
    const all = of("all");
    return all ? { week: of("week") ?? all, month: of("month") ?? all, all } : null;
  }, [chart, spot, candles, today]);
  // ── the nearest levels (R-O1): each one's set, when the set was taken, and its record with n ──
  const setTimes = { boardMs: board.data?.asOf ?? null, chainMs: audit.data?.chainAsOfMs ?? audit.data?.asOf ?? null };
  const nearest = chart && spot != null ? nearestFace({ levels: chart.levels, spot, times: setTimes, nowMs: now }) : null;
  const barSource: RecordSource = { record: barRecord.data?.state === "ok" ? barRecord.data.record ?? null : null, why: barRecord.isError ? "the request failed" : !barRecord.data ? "still reading" : barRecord.data.reason ?? null };
  const optionSource: RecordSource = { record: optionRecord.data?.state === "ok" ? optionRecord.data.current?.record ?? null : null, why: optionRecord.isError ? "the request failed" : !optionRecord.data ? "still reading" : optionRecord.data.reason ?? null };
  const nearestRecordLines = chart ? basedLevels(chart.levels).kept.map((l) => levelRecordLine({ name: plainLevelName(l.short), set: levelSetOf(l.source)!, key: l.key }, barSource, optionSource)) : [];
  const nearestSetLines = nearest ? setLines(nearest.sets.map((x) => x.set), setTimes, now, board.data?.sessionOpen === false ? board.data.forSession ?? null : null) : [];
  const droppedLine = nearest && nearest.dropped > 0 ? `${nearest.dropped} ${nearest.dropped === 1 ? "level is" : "levels are"} left off: no record and no stated basis.` : null;
  const rangeLegend = `Blue band: ${PRICED_RANGE_WORDS}; its dated marks give the two prices on that date. Candles: Schwab's daily bars. Each coloured line runs from now to the date its level belongs to and ends in a tag with its price.`;
  const weekRecordView: OutlookRecordView | null = weekRecord.data ?? null;
  const weekRecordHeader = weekRecord.isError ? "not read: the record request failed" : !weekRecordView ? "reading the record" : weekRecordView.header ?? NO_WEEKS;
  const setOf = (source: string) => { const k = levelSetOf(source); return k ? OUTLOOK_LEVEL_SETS[k].name : null; };

  const ahead = expiries.filter((e) => e.expiry >= today);
  const maxShare = ahead.reduce((m, e) => Math.max(m, e.oiShare ?? 0), 0);
  const noOi = ahead.length > 0 && ahead.every((e) => e.oiShare == null);

  const auditState = audit.isError ? "unavailable" : !audit.data ? "loading" : audit.data.stale || audit.data.chainStale ? "stale" : "ok";
  const oi = audit.data?.audit?.oiState ?? null;
  const dteRead = audit.data?.audit?.dteRead ?? null;
  // Labels pushed apart so one does not print on another (about one line of text in a 300 px plot).
  const sentence = useMemo(() => (chart ? outlookSentence(chart.levels, plainLevelName) : null), [chart]);
  // The sentence as the card draws it: the visible names, without the at-the-price clause (the "Price now" row says
  // it). The full sentence above is the card's AI read (review of #353: real names pushed the card past 40 words).
  const shownSentence = useMemo(() => (chart ? visibleOutlookSentence(chart.levels) : null), [chart]);
  // The page's one-line answer, and whether the reads behind it have settled (data or a failed request).
  const settled = (!!audit.data || audit.isError) && (!!board.data || board.isError);

  // ── read times and state chips (shared/outlookCompact.ts, shared/signalsCompact.ts) ──
  const chainAt = audit.data?.chainAsOfMs ?? audit.data?.asOf ?? null;
  const chainReadChip = readAtChip(chainAt, now);
  const chainReadText = readAtText(chainAt, now);
  const boardReadChip = readAtChip(board.data?.asOf ?? null, now);
  const chainChipText = dataStateChipView({ state: auditState, reason: audit.data?.staleReason ?? null, asOf: chainAt, stale: audit.data?.chainStale ?? null, lastSession: audit.data?.chainLastSession ?? null, source: "option chain" }, now).text;
  const quoteChip = spx && spx.quoteState !== "ok" ? QUOTE_CHIP[spx.quoteState] ?? `quote ${spx.quoteState}` : null;
  const calWarnings = cal.data?.warnings ?? [];
  const eventsChip = eventsStateChip({ loading: cal.isLoading, failed: cal.isError, events: events.filter((e) => e.date >= today).length, warnings: calWarnings.length });
  const nextChip = cal.isError ? null : nextEventsChip(events, today);
  // The picture's own chip: the next events, or the calendar's state when there are none to name (not read, reading,
  // none listed, none listed with the calendar read in part), the same state the windows card and the AI text say.
  const chartEventsChip = nextChip ? null : eventsChip;
  const oiChip = oiStateChip(oi);
  const dteChip = dteReadChip(dteRead);
  const coverageChip = strikeCoverageChip(audit.data?.audit?.chainCoverage ?? null);
  const lastExpiry = ahead.length ? ahead[ahead.length - 1].expiry : null;
  const shownWindows = windows.filter(windowHasContent);

  // ── what the tab leads with (O2) and what each expiry removes (O5): shared/outlookLead.ts ──
  const headerWords = wordCount(["Outlook · SPX", chainChipText, "not a forecast", chainReadChip, spot != null ? "SPX" : "SPX price not read", quoteChip, "Details Copy for AI"].filter(Boolean).join(" "));
  const leadNotRead = chart ? null : audit.isError ? "No read: the option chain request failed." : !audit.data ? "Reading the option chain." : spot == null ? "No read: no SPX price." : "No read: no expiry ahead in the chain.";
  // A list that failed, is stale or left out, or is still being read: then "no level" is not said, for it is not known.
  const levelsFailed = board.isError || collar.isError || bars.isError || (!!board.data && (!spx || spx.levelsState !== "ok" || !!fromBoard.optionsNote));
  // A prior quarter or year with a hole in its bars: a level of it may be nearer than one that was read, so "next" says "of those read".
  const longHole = (longLevels ?? []).some((g) => g.reason != null);
  const levelsMissing = levelsFailed ? "not read" as const : !board.data || !collar.data || !bars.data ? "reading" as const : null;
  const lead = outlookLead(chart?.levels ?? [], headerWords, leadNotRead, spot == null ? [] : [
    ...levels.map((l) => ({ side: l.side, price: l.price, distPts: l.distPts, short: shortLevelName(l.label) })),
    ...(longLevels ?? []).flatMap((g) => g.levels).map((l) => ({ side: Math.abs(l.price - spot) <= spot * OUTLOOK_AT_PCT ? "at" as const : l.price > spot ? "above" as const : "below" as const, price: l.price, distPts: l.price - spot, short: l.name.charAt(0).toLowerCase() + l.name.slice(1) })),
  ], levelsMissing, longHole ? "not read" : null);
  const removals = expiryRemovals(expiries, today, now);

  // ── the moved text, word for word (each card's Details and its AI context) ──
  const headerLines = [
    "Mapped levels, option expiries, the range option prices imply and scheduled events, from now to the last expiry read. Not a forecast.",
    spot != null ? `SPX ${px(spot)} from ${spotFrom}${spx && spx.quoteState !== "ok" ? `; ${fullDatesIn(spx.quoteReason ?? "the quote is not current")}` : ""}.` : "No SPX price in either read, so no distances or ranges are shown.",
    audit.data?.staleReason ? `Option chain: ${fullDatesIn(audit.data.staleReason)}` : null,
  ];
  const chartEmpty = audit.isError ? "The option chain could not be read (the request failed), so there is no time axis to draw." : !audit.data ? "Reading the option chain." : spot == null ? "No price to draw around." : "The chain that was read has no expiry ahead of today.";
  const notDrawn = chart && chart.levelsNotDrawn > 0 ? `The picture and the list beside it show the nearest two lines each way; levels within a few points of each other share one line. All ${chart.levels.length + chart.levelsNotDrawn} are in the list below.` : null;
  const eventsLine = chart && chart.events.length > 0 ? `Events: ${chart.events.map((e) => `${e.label} ${shortDate(e.date)}`).join(" · ")}` : null;
  // The pivot's bracketed definition is off the card's rows and sentence (review of #353): it is said here.
  const pivotLine = chart && chart.levels.some((l) => /\(average of high, low and close\)/.test(plainLevelName(l.short))) ? "Names: yesterday's pivot (average of high, low and close)." : null;
  const axisLine = chart ? `time: today to ${shortDate(chart.to)} · price axis: ${px(chart.lo)} to ${px(chart.hi)}` : null;
  const levelNotes = [
    board.isError ? "The level board could not be read (the request failed); its levels are missing from this list." : null,
    spx && spx.levelsState !== "ok" && spx.levelsReason ? `The board marks its levels ${spx.levelsState}: ${fullDatesIn(spx.levelsReason)}` : null,
    board.data?.sessionOpen === false && board.data.forSession ? `The board's levels are for the ${fullDate(board.data.forSession)} session.` : null,
    fromBoard.optionsNote ? fullDatesIn(fromBoard.optionsNote) : null,
    col.note ? `JPM collar: ${fullDatesIn(col.note)}` : null,
    collar.isError ? "The collar could not be read (the request failed)." : null,
  ];
  const levelsEmpty = spot == null ? "No price to measure from." : !board.data && !board.isError ? "Reading the level board." : "No mapped level in this read.";
  const levelRow = (l: (typeof levels)[number]) => `${px(l.price)} ${plainLevelName(l.label)} · ${l.source} · ${l.side === "at" ? "at the price" : `${signed(l.distPts)} (${pct(l.distPct)})`}`;
  const levelFooter = `Distances are from SPX ${spot != null ? px(spot) : "n/a"}. A level is a mapped price, not a target.`;
  const expiriesEmpty = audit.isError ? "The option chain could not be read (the request failed). This is not a list of no expiries." : !audit.data ? "Reading the option chain." : "The chain that was read has no expiry ahead of today.";
  const expiryNotes = [
    noOi ? "This read of the chain carries no open interest (Schwab reports none at some hours), so shares and max pain are not shown." : null,
    oi?.note ? `Open interest: ${fullDatesIn(oi.note)}` : null,
    dteRead != null && dteRead < 60 ? `Only the next ${dteRead} days of expiries could be read this time (the longer read failed), so the page ends there and each share is of that shorter chain.` : null,
  ];
  const shareNote = `Share: of the ${px(ahead.reduce((n, e) => n + e.oi, 0))} open contracts in the ${ahead.length} expiries read (next ${dteRead ?? 60} days), not of all SPX options. Max pain: the strike where that expiry's options pay holders least, from the strikes read${audit.data?.audit?.chainCoverage && !audit.data.audit.chainCoverage.complete ? " (the strike range read is not complete, so it can sit at the edge of what was read)" : ""}; not a target. Implied move: one standard deviation from at-the-money implied volatility; priced in, not a forecast.`;
  const expiryRowText = (e: ExpiryRow) => `${fullDate(e.expiry)} (${e.dte} days): share of open interest ${e.oiShare == null ? "n/a" : `${sharePct(e.oiShare)} (${px(e.oi)} contracts)`}${maxShare > 0 && e.oiShare === maxShare ? ", largest" : ""}; ${levelCalcWord("max-pain-expiry")} ${e.maxPain != null && e.oi > 0 ? px(e.maxPain) : "n/a"}; implied move ${e.sigmaPts != null ? `±${px(e.sigmaPts)}` : "n/a"}`;
  const calNotes = [
    cal.isLoading ? "Reading the event calendar." : null,
    cal.isError ? "The event calendar could not be read (the request failed), so no events are shown. This is not a calendar with nothing on it." : null,
    ...calWarnings.map(fullDatesIn),
  ];
  const windowDetail = (w: (typeof windows)[number]) => `${w.title}: ${windowLines(w).map((ln) => `${ln.label}: ${ln.text}`).join("; ")}`;

  return {
    audit, board, cal, collar, now, today, spx, spot, spotFrom, events, col, fromBoard, levels, windows, chart, ahead, maxShare, noOi,
    auditState, oi, dteRead, sentence, shownSentence, settled, chainAt, chainReadChip, chainReadText, boardReadChip, chainChipText, quoteChip,
    calWarnings, eventsChip, nextChip, chartEventsChip, oiChip, dteChip, coverageChip, lastExpiry, shownWindows,
    headerLines, chartEmpty, notDrawn, eventsLine, pivotLine, axisLine, levelNotes, levelsEmpty, levelRow, levelFooter, expiriesEmpty, expiryNotes,
    shareNote, expiryRowText, calNotes, windowDetail,
    candles, candlesNote, longLevels, longNotRead, lead, removals, range, nearest, nearestRecordLines, nearestSetLines, droppedLine, rangeLegend, weekRecordView, weekRecordHeader, setOf, setTimes,
  };
}

export type OutlookData = ReturnType<typeof useOutlookCompute> & {
  /** True on the Outlook tab itself (the tab's own provider); false for a card on another tab or a Workspace board. */
  onTab: boolean;
};

const Ctx = createContext<OutlookData | null>(null);

/** The Outlook reads, computed once for every card under it. */
export function OutlookDataProvider({ active, onTab = false, children }: { active: boolean; onTab?: boolean; children: ReactNode }) {
  const d = useOutlookCompute(active);
  return <Ctx.Provider value={{ ...d, onTab }}>{children}</Ctx.Provider>;
}

/** The Outlook reads of the nearest provider (a card is always drawn under one: withOutlookData). */
export function useOutlook(): OutlookData {
  const d = useContext(Ctx);
  if (!d) throw new Error("useOutlook outside an OutlookDataProvider");
  return d;
}

/** A card that brings its own provider when it is drawn outside the Outlook tab (another stack, a Workspace board). */
export function withOutlookData<P extends object>(Card: ComponentType<P>): ComponentType<P> {
  const Wrapped = (props: P) => {
    const d = useContext(Ctx);
    return d ? <Card {...props} /> : <OutlookDataProvider active><Card {...props} /></OutlookDataProvider>;
  };
  Wrapped.displayName = `withOutlookData(${Card.displayName ?? Card.name ?? "Card"})`;
  return Wrapped;
}
