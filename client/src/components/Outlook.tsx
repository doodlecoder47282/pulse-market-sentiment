// Outlook.tsx
// One page for "what sits between here and the next few weeks", built from numbers the terminal already has
// (shared/outlook.ts): every mapped level with its name and distance from the price, each option expiry with
// its share of open interest and max pain, the range option prices imply to each expiry, and the scheduled
// events, on one time axis. It reads four existing endpoints and asks for nothing from the user. Nothing on
// it is a forecast, and the page says so where a reader could take it for one.
//
// Straight alpha (owner, 2026-12-08: "users want a clean effortless screen with straight alpha"): each card shows
// its read, its key numbers and levels, the read time and honest state chips; the rest (the subtitle, the legend,
// the full level list, the expiry table, each window's lines and every note) is in the card's one closed Details,
// word for word, and in the tab's "Copy for AI" text (CardDetails, AiContext; compact forms in shared/outlookCompact.ts).
import { plainLevelName } from "@shared/plainLevelName";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import DataStateChip, { dataStateChipView } from "@/components/DataStateChip";
import CardDetails from "@/components/CardDetails";
import { AiContextButton, AiContextProvider, definitionLines } from "@/components/AiContext";
import {
  rankLevels, outlookWindows, windowLines, windowHasContent, WINDOW_RANGE_NOTE, mainExpiryRows, outlookChart, outlookSentence, collarLevels, boardOutlookLevels, sharePct, shortDate,
  type ExpiryRow, type OutlookEvent, type OutlookLevelIn, type CollarIn, type BoardLine,
} from "@shared/outlook";
import {
  CHART_CARD_TITLE, NEAREST_TITLE, dteReadChip, eventsStateChip, fullDatesIn, nearestRow, nextEvents, nextEventsChip, oiStateChip, priceNowNote, strikeCoverageChip, visibleOutlookSentence, windowRow, windowRowText,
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
  cases?: { symbol: string; levelsWithoutOptions?: BoardLine[]; optionsState?: string; optionsReason?: string | null } | null;
}
interface CalResp { events?: Array<{ date: string; type: string; label: string }>; warnings?: string[] }
interface CollarResp { current?: CollarIn }

const SYMBOL = "$SPX";
const px = (n: number) => Math.round(n).toLocaleString("en-US");
const signed = (n: number) => `${n >= 0 ? "+" : "-"}${px(Math.abs(n))}`;
const pct = (f: number) => `${(f * 100).toFixed(f !== 0 && Math.abs(f) < 0.1 ? 1 : 0)}%`;
const SIDE_CLS: Record<string, string> = { above: "text-emerald-300", below: "text-rose-300", at: "text-amber-300" };
const CARD = "rounded-md border border-border/60 bg-card/40 p-4";
const TITLE = "text-[11px] font-mono font-bold uppercase tracking-widest text-foreground";
const CHIP = "rounded border px-1.5 py-0.5 text-[11px] leading-tight";
const CHIP_QUIET = `${CHIP} border-border/50 text-muted-foreground`;
const CHIP_WARN = `${CHIP} border-amber-500/40 text-amber-300`;
// The quote's state on the level board, as a chip: each state its own words (stale, age unknown, not read).
const QUOTE_CHIP: Record<string, string> = { stale: "quote stale", age_unknown: "quote age unknown", unavailable: "board quote not read" };

// Cards that can be missing from the screen while the reads are out: the copied text says so instead of leaving them out.
const OUTLOOK_AI_EXPECTED = [
  { id: "outlook-header", title: "Outlook header", why: "not drawn on this screen yet" },
  { id: "outlook-chart", title: "Price and time", why: "not drawn on this screen yet" },
  { id: "outlook-levels", title: "Every mapped level, highest first", why: "not drawn on this screen yet" },
  { id: "outlook-expiries", title: "Option expiries ahead", why: "not drawn on this screen yet" },
  { id: "outlook-windows", title: "Windows ahead", why: "not drawn on this screen yet (no window with an event or an expiry, and the event calendar not settled)" },
];

export default function Outlook({ active = true }: { active?: boolean }) {
  return (
    <AiContextProvider tab="Outlook" expected={OUTLOOK_AI_EXPECTED}>
      <OutlookCards active={active} />
    </AiContextProvider>
  );
}

function OutlookCards({ active }: { active: boolean }) {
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
    () => (spx ? boardOutlookLevels({ all: spx.levels, withoutOptions: cases?.levelsWithoutOptions ?? null, optionsState: cases?.optionsState ?? null, optionsReason: cases?.optionsReason ?? null }) : { levels: [], optionsNote: null }),
    [spx, cases],
  );
  const levels = useMemo(() => {
    const ins: OutlookLevelIn[] = [...fromBoard.levels];
    for (const e of expiries.filter((x) => x.expiry >= today && x.maxPain != null && x.oi > 0).slice(0, 3)) ins.push({ price: e.maxPain!, label: `max pain, ${shortDate(e.expiry)} expiry`, source: "open interest" });
    ins.push(...col.levels);
    return rankLevels(ins, spot);
  }, [fromBoard, expiries, col, spot, today]);
  const windows = useMemo(() => outlookWindows(today, expiries, events, spot), [today, expiries, events, spot]);
  const chart = useMemo(() => outlookChart(today, spot, expiries, levels, events), [today, spot, expiries, levels, events]);
  const ahead = expiries.filter((e) => e.expiry >= today);
  const maxShare = ahead.reduce((m, e) => Math.max(m, e.oiShare ?? 0), 0);
  const [allRows, setAllRows] = useState(false);
  const shownRows = allRows ? ahead : mainExpiryRows(ahead);
  const hiddenRows = ahead.length - shownRows.length;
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
  const expiryRowText = (e: ExpiryRow) => `${fullDate(e.expiry)} (${e.dte} days): share of open interest ${e.oiShare == null ? "n/a" : `${sharePct(e.oiShare)} (${px(e.oi)} contracts)`}${maxShare > 0 && e.oiShare === maxShare ? ", largest" : ""}; max pain ${e.maxPain != null && e.oi > 0 ? px(e.maxPain) : "n/a"}; implied move ${e.sigmaPts != null ? `±${px(e.sigmaPts)}` : "n/a"}`;
  const calNotes = [
    cal.isLoading ? "Reading the event calendar." : null,
    cal.isError ? "The event calendar could not be read (the request failed), so no events are shown. This is not a calendar with nothing on it." : null,
    ...calWarnings.map(fullDatesIn),
  ];
  const windowDetail = (w: (typeof windows)[number]) => `${w.title}: ${windowLines(w).map((ln) => `${ln.label}: ${ln.text}`).join("; ")}`;

  const nearRow = (l: NonNullable<typeof chart>["levels"][number]) => (
    <li key={`n|${l.source}|${plainLevelName(l.label)}|${l.price}`} title={plainLevelName(l.label)} className="flex items-baseline justify-between gap-3 rounded bg-background/40 px-3 py-2 text-sm">
      <span className="min-w-0 break-words">{nearestRow(l).name}{l.also > 0 ? <span className="text-muted-foreground"> {nearestRow(l).more}</span> : null}</span>
      <span className={`font-mono font-semibold tabular-nums ${SIDE_CLS[l.side]}`}>{px(l.price)}</span>
    </li>
  );

  return (
    <div className="space-y-4" data-testid="outlook">
      {/* ── header: the index, its price, the chain's state and read time ── */}
      <div className={CARD} data-testid="outlook-header" data-card="outlook-header">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="text-base font-semibold tracking-tight" title={lastExpiry ? `now to ${fullDate(lastExpiry)}, the last expiry read` : undefined}>Outlook · SPX{ahead.length ? ` · now to ${shortDate(ahead[ahead.length - 1].expiry)}` : ""}</h2>
          {/* One "Copy for AI" for the tab: every card's read and Details as text for the owner's own AI (AiContext.tsx). */}
          <AiContextButton testId="ai-context-copy-outlook" />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <DataStateChip state={auditState} reason={audit.data?.staleReason ?? null} asOf={audit.data?.chainAsOfMs ?? audit.data?.asOf ?? null} stale={audit.data?.chainStale ?? null} lastSession={audit.data?.chainLastSession ?? null} source="option chain" testId="outlook-chain-state" />
          <span className={CHIP_QUIET} data-testid="outlook-not-forecast">not a forecast</span>
          {chainReadChip && <span className="text-[11px] text-muted-foreground" data-testid="outlook-read-at" title="when the option chain was read">{chainReadChip}</span>}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-sm" data-testid="outlook-spot" data-answer-tab="outlook" data-ready={settled ? "1" : "0"}>
          {spot != null ? <span>SPX {px(spot)}</span> : <span className={CHIP_WARN} title="No SPX price in either read, so no distances or ranges are shown.">SPX price not read</span>}
          {quoteChip && <span className={`${CHIP_WARN} font-sans`} data-testid="outlook-quote-state" title={spx?.quoteReason ?? "the quote is not current"}>{quoteChip}</span>}
        </div>
        <CardDetails id="outlook-header" lines={headerLines} className="mt-2" ai={{
          title: "Outlook header", order: 10,
          read: spot != null ? `SPX ${px(spot)}${lastExpiry ? `; the page runs from now to ${fullDate(lastExpiry)}, the last expiry read` : ""}` : "No SPX price in either read",
          readAt: chainReadText ? `${chainReadText} (when the option chain was read)` : null,
          states: [chainChipText, "not a forecast", quoteChip ? `${quoteChip}: ${fullDatesIn(spx?.quoteReason ?? "the quote is not current")}` : null].filter((x): x is string => !!x),
          figures: spot != null ? [{ label: "SPX", value: px(spot), tag: spotFrom }] : [],
        }} />
      </div>

      {/* ── the picture ── */}
      <div className={CARD} data-testid="outlook-chart-card" data-card="outlook-chart">
        <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={TITLE}>{CHART_CARD_TITLE}</span>
          {nextChip ? <span className={CHIP_QUIET} data-testid="outlook-next-events">{nextChip}</span>
            : chartEventsChip && <span className={cal.isError || calWarnings.length ? CHIP_WARN : CHIP_QUIET} data-testid="outlook-chart-events-state">{chartEventsChip}</span>}
        </div>
        {!chart ? (
          <p className="text-xs text-muted-foreground" data-testid="outlook-chart-empty">{chartEmpty}</p>
        ) : (
          <>
            {shownSentence && <p className="mb-3 text-sm leading-relaxed text-foreground" data-testid="outlook-sentence" title={sentence ?? undefined}>{shownSentence}</p>}
            <div className="flex flex-wrap gap-4">
            <div className="relative h-[300px] min-w-0 flex-[999_1_420px] overflow-hidden rounded border border-border/40 bg-background/40 sm:h-[340px]" data-testid="outlook-chart" data-word-budget="data" role="img"
              aria-label={`SPX ${px(spot!)} with the range option prices imply to each expiry through ${shortDate(chart.to)}, ${chart.levels.length} lines for ${chart.levels.length + chart.levelsNotDrawn} mapped levels and ${chart.events.length} scheduled events`}>
              <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
                {/* the implied range: from the price today, widening to each expiry */}
                {chart.cone.length > 0 && (
                  <polygon
                    points={[`0,${chart.ySpot * 880}`, ...chart.cone.map((p) => `${p.x * 1000},${p.yHi * 880}`), ...[...chart.cone].reverse().map((p) => `${p.x * 1000},${p.yLo * 880}`)].join(" ")}
                    fill="rgba(56,189,248,0.10)" stroke="rgba(56,189,248,0.45)" strokeWidth="2" vectorEffect="non-scaling-stroke"
                  />
                )}
                {chart.levels.map((l) => (
                  <line key={`${l.source}|${plainLevelName(l.label)}|${l.price}`} x1="0" x2="1000" y1={l.y * 880} y2={l.y * 880} stroke={l.side === "above" ? "rgba(52,211,153,0.55)" : l.side === "below" ? "rgba(251,113,133,0.55)" : "rgba(251,191,36,0.7)"} strokeWidth="1" strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />
                ))}
                <line x1="0" x2="1000" y1={chart.ySpot * 880} y2={chart.ySpot * 880} stroke="rgba(255,255,255,0.75)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                {chart.events.map((e) => (
                  <line key={`${e.date}|${e.label}`} x1={e.x * 1000} x2={e.x * 1000} y1="0" y2="880" stroke="rgba(167,139,250,0.35)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                ))}
                {/* each expiry's share of open interest, as a bar along the bottom */}
                {chart.expiries.map((e) => {
                  const h = e.share != null && maxShare > 0 ? Math.max(6, (e.share / maxShare) * 110) : 6;
                  return <rect key={e.expiry} x={Math.min(992, e.x * 1000 - 4)} width="8" y={1000 - h} height={h} fill={e.share != null ? "rgba(250,204,21,0.75)" : "rgba(148,163,184,0.5)"} />;
                })}
              </svg>
              {/* labels in ordinary text, so they stay readable at every width */}
              <span className="absolute left-1 -translate-y-1/2 rounded bg-background/80 px-1 font-mono text-[11px] text-foreground" style={{ top: `${chart.ySpot * 88}%` }}>now {px(spot!)}</span>
            </div>
              {/* The names sit beside the picture, not on it (master list V2): the picture carries the price alone.
                  The list is the card's key levels, measured on its own words as Signals' Today card parts are. */}
              <ol className="flex min-w-0 flex-[1_1_260px] flex-col gap-1.5" data-testid="outlook-nearest" data-card="outlook-nearest" aria-label="The lines drawn on the picture, highest first">
                <li className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{NEAREST_TITLE}</li>
                {chart.levels.filter((l) => l.side === "above").map(nearRow)}
                <li className="flex items-baseline justify-between gap-3 rounded border border-foreground/30 bg-background/60 px-3 py-2 text-sm">
                  <span className="font-semibold">Price now{priceNowNote(chart.levels.filter((l) => l.side === "at")).map((t) => <span key={t} className="font-normal text-amber-300"> · {t}</span>)}</span>
                  <span className="font-mono font-semibold tabular-nums">{px(spot!)}</span>
                </li>
                {chart.levels.filter((l) => l.side === "below").map(nearRow)}
              </ol>
            </div>
          </>
        )}
        <CardDetails id="outlook-chart" lines={[]} className="mt-2" aiExtra={[
          ...(chart ? ["Legend: blue band, the range option prices imply (one standard deviation; not a forecast); yellow bars, expiry: taller, more open interest; violet lines, scheduled event.", axisLine!] : []),
          ...(notDrawn ? [notDrawn] : []), ...(eventsLine ? [eventsLine] : []), ...(pivotLine ? [pivotLine] : []),
          ...(chart ? definitionLines(chart.levels.map((l) => l.short)) : []),
        ]} ai={{
          title: "Price and time", order: 20,
          read: chart ? sentence ?? "No mapped level is drawn either way of the price." : chartEmpty,
          readAt: chainReadText,
          states: [nextChip ? null : eventsChip].filter((x): x is string => !!x),
          figures: chart ? [
            ...chart.levels.map((l) => ({ label: `${plainLevelName(l.label)}${l.also > 0 ? ` (and ${l.also} more within a few points)` : ""}`, value: l.side === "at" ? `${px(l.price)}, at the price` : `${px(l.price)} (${signed(l.distPts)} points)`, tag: l.source })),
            { label: "Price now", value: px(spot!) },
            ...chart.cone.slice(-1).map((c) => ({ label: `Implied range to ${fullDate(c.expiry)} (one standard deviation, from option prices)`, value: `${px(spot! - c.sigmaPts)} to ${px(spot! + c.sigmaPts)} (±${px(c.sigmaPts)})`, tag: "priced, not a forecast" })),
            ...(nextChip ? [{ label: "Next scheduled events", value: nextEvents(events, today).map((e) => `${e.label} ${fullDate(e.date)}`).join("; ") }] : []),
          ] : [],
        }}>
          {chart && (
            <>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                <span><span className="mr-1 inline-block h-2 w-3 rounded-sm bg-sky-400/40 align-middle" />range option prices imply (one standard deviation; not a forecast)</span>
                <span><span className="mr-1 inline-block h-2 w-1 bg-yellow-400/80 align-middle" />expiry: taller, more open interest</span>
                <span><span className="mr-1 inline-block h-3 w-px bg-violet-400/70 align-middle" />scheduled event</span>
                <span>{axisLine}</span>
              </div>
              {notDrawn && <p className="text-[11px] text-muted-foreground" data-testid="outlook-not-drawn">{notDrawn}</p>}
              {eventsLine && <p className="text-[11px] text-muted-foreground">{eventsLine}</p>}
              {pivotLine && <p className="text-[11px] text-muted-foreground">{pivotLine}</p>}
            </>
          )}
        </CardDetails>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* ── every level, ranked: the whole list behind the tap (the picture's list already gives the near ones) ── */}
        {/* min-w-0: a grid item is otherwise as wide as its widest content, and the expiry table pushed both cards
            past a phone's edge (the implied-move column was cut off at 390 px). */}
        <div className={`${CARD} min-w-0`} data-testid="outlook-levels" data-card="outlook-levels">
          <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={TITLE}>Every mapped level, highest first</span>
            {board.isError && <span className={CHIP_WARN} title="The level board could not be read (the request failed); its levels are missing from this list.">board not read</span>}
            {spx && spx.levelsState !== "ok" && <span className={CHIP_WARN} title={spx.levelsReason ?? undefined}>{`levels ${spx.levelsState}`}</span>}
            {fromBoard.optionsNote && <span className={CHIP_WARN} data-testid="outlook-options-note" title={fullDatesIn(fromBoard.optionsNote)}>option-map levels left out</span>}
            {collar.isError && <span className={CHIP_WARN} title="The collar could not be read (the request failed).">collar not read</span>}
            {col.note && <span className={CHIP_QUIET} data-testid="outlook-collar-chip" title={`JPM collar: ${fullDatesIn(col.note)}`}>collar not on file</span>}
            {board.data?.sessionOpen === false && board.data.forSession && <span className={CHIP_QUIET}>{`for the ${fullDate(board.data.forSession)} session`}</span>}
            {boardReadChip && <span className="text-[11px] text-muted-foreground" title="when the level board was composed">{boardReadChip}</span>}
          </div>
          {levels.length === 0 && <p className="text-xs text-muted-foreground" data-testid="outlook-levels-empty">{levelsEmpty}</p>}
          <CardDetails id="outlook-levels" label={`Details · ${levels.length} ${levels.length === 1 ? "level" : "levels"}`} lines={levelNotes} aiExtra={[...levels.map(levelRow), levelFooter]} ai={{
            title: "Every mapped level, highest first", order: 30,
            read: levels.length ? `${levels.length} mapped ${levels.length === 1 ? "level" : "levels"}, ${levels.filter((l) => l.side === "above").length} above the price, ${levels.filter((l) => l.side === "at").length} at it, ${levels.filter((l) => l.side === "below").length} below` : levelsEmpty,
            readAt: readAtText(board.data?.asOf ?? null, now) ? `${readAtText(board.data?.asOf ?? null, now)} (when the level board was composed)` : null,
            states: [board.isError ? "board not read" : null, spx && spx.levelsState !== "ok" ? `levels ${spx.levelsState}` : null, fromBoard.optionsNote ? "option-map levels left out" : null, collar.isError ? "collar not read" : null, col.note ? "collar not on file" : null,
              board.data?.sessionOpen === false && board.data.forSession ? `for the ${fullDate(board.data.forSession)} session` : null].filter((x): x is string => !!x),
          }}>
            {levels.length > 0 && (
              <ul className="space-y-1">
                {levels.map((l, i) => {
                  const firstBelow = l.side === "below" && levels[i - 1]?.side !== "below";
                  return (
                    <li key={`${l.source}|${plainLevelName(l.label)}|${l.price}`} className={`grid grid-cols-[62px_minmax(0,1fr)_auto] items-baseline gap-2 text-xs ${firstBelow ? "mt-2 border-t border-border/40 pt-2" : ""}`}>
                      <span className={`font-mono font-semibold tabular-nums ${SIDE_CLS[l.side]}`}>{px(l.price)}</span>
                      <span className="min-w-0 break-words"><span className="text-foreground">{plainLevelName(l.label)}</span> <span className="text-muted-foreground">· {l.source}</span></span>
                      <span className="whitespace-nowrap font-mono tabular-nums text-muted-foreground">{l.side === "at" ? "at the price" : `${signed(l.distPts)} (${pct(l.distPct)})`}</span>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{levelFooter}</p>
          </CardDetails>
        </div>

        {/* ── expiries: the whole table behind the tap; it scrolls sideways inside its own box on a phone ── */}
        <div className={`${CARD} min-w-0`} data-testid="outlook-expiries" data-card="outlook-expiries">
          <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={TITLE}>Option expiries ahead</span>
            {noOi && <span className={CHIP_WARN} title="This read of the chain carries no open interest (Schwab reports none at some hours), so shares and max pain are not shown.">no open interest read</span>}
            {oiChip && <span className={CHIP_WARN} data-testid="outlook-oi-chip" title={oi?.note ? fullDatesIn(oi.note) : undefined}>{oiChip}</span>}
            {dteChip && <span className={CHIP_WARN} data-testid="outlook-dte-chip" title="the longer read failed">{dteChip}</span>}
            {ahead.length > 0 && coverageChip && <span className={CHIP_WARN} data-testid="outlook-coverage-chip" title="The strike range read is not complete, so max pain can sit at the edge of what was read.">{coverageChip}</span>}
            {ahead.length > 0 && chainReadChip && <span className="text-[11px] text-muted-foreground">{chainReadChip}</span>}
          </div>
          {ahead.length === 0 && <p className="text-xs text-muted-foreground" data-testid="outlook-expiries-empty">{expiriesEmpty}</p>}
          <CardDetails id="outlook-expiries" label={`Details · ${ahead.length} ${ahead.length === 1 ? "expiry" : "expiries"}`} lines={[]} aiExtra={ahead.length ? [...expiryNotes.filter((x): x is string => !!x), ...ahead.map(expiryRowText), shareNote] : []} ai={{
            title: "Option expiries ahead", order: 40,
            read: ahead.length ? `${ahead.length} expiries read, ${fullDate(ahead[0].expiry)} to ${fullDate(ahead[ahead.length - 1].expiry)}${maxShare > 0 ? `; the largest by open interest is ${ahead.filter((e) => e.oiShare === maxShare).map((e) => `${fullDate(e.expiry)} (${sharePct(maxShare)} of the ${px(ahead.reduce((n, x) => n + x.oi, 0))} open contracts read)`).join(", ")}` : ""}` : expiriesEmpty,
            readAt: chainReadText,
            states: [noOi ? "no open interest read" : null, oiChip, dteChip, coverageChip].filter((x): x is string => !!x),
          }}>
            {ahead.length > 0 && (
              <>
                {noOi && <p className="text-[11px] text-amber-300">This read of the chain carries no open interest (Schwab reports none at some hours), so shares and max pain are not shown.</p>}
                {oi?.note && <p className="text-[11px] text-amber-300" data-testid="outlook-oi-note">Open interest: {fullDatesIn(oi.note)}</p>}
                {dteRead != null && dteRead < 60 && <p className="text-[11px] text-amber-300" data-testid="outlook-dte-note">Only the next {dteRead} days of expiries could be read this time (the longer read failed), so the page ends there and each share is of that shorter chain.</p>}
                <div className="hscroll-contain hscroll-hint" data-testid="outlook-expiries-scroll">
                  <table className="w-full min-w-[420px] text-xs">
                    <thead>
                      <tr className="text-left text-[11px] text-muted-foreground">
                        <th className="pr-2 font-normal">expiry</th><th className="pr-2 font-normal">days</th><th className="pr-2 font-normal">share of open interest (contracts)</th><th className="pr-2 font-normal">max pain</th><th className="font-normal">implied move</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shownRows.map((e) => (
                        <tr key={e.expiry} className="border-t border-border/30">
                          <td className="whitespace-nowrap py-1 pr-2 font-mono">{shortDate(e.expiry)}</td>
                          <td className="pr-2 font-mono tabular-nums text-muted-foreground">{e.dte}</td>
                          <td className="pr-2">
                            {e.oiShare == null ? <span className="text-muted-foreground">n/a</span> : (
                              <span className="flex items-center gap-2">
                                <span className="inline-block h-2 rounded-sm bg-yellow-400/70" style={{ width: `${Math.max(2, (e.oiShare / (maxShare || 1)) * 70)}px` }} />
                                <span className="whitespace-nowrap font-mono tabular-nums" title={`${px(e.oi)} open contracts`}>{sharePct(e.oiShare)} <span className="text-muted-foreground">({px(e.oi)})</span></span>
                                {maxShare > 0 && e.oiShare === maxShare && <span className="text-[11px] text-yellow-300">largest</span>}
                              </span>
                            )}
                          </td>
                          <td className="pr-2 font-mono tabular-nums">{e.maxPain != null && e.oi > 0 ? px(e.maxPain) : <span className="text-muted-foreground">n/a</span>}</td>
                          <td className="whitespace-nowrap font-mono tabular-nums">{e.sigmaPts != null ? `±${px(e.sigmaPts)}` : <span className="text-muted-foreground">n/a</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {hiddenRows > 0 && (
                  <button type="button" onClick={() => setAllRows(true)} className="mt-2 min-h-[44px] rounded border border-border/60 px-2 text-[11px] text-muted-foreground hover:text-foreground" data-testid="outlook-expiries-all">
                    Show all {ahead.length} expiries ({hiddenRows} more, each 1% or less of the open interest read)
                  </button>
                )}
                <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{shareNote}</p>
              </>
            )}
          </CardDetails>
        </div>
      </div>

      {/* ── dated summaries: one row per window; each window's lines and the range note behind the tap ── */}
      {(shownWindows.length > 0 || cal.isLoading || cal.isError || calWarnings.length > 0) && (
        <div className={CARD} data-testid="outlook-windows" data-card="outlook-windows">
          <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={TITLE}>Windows ahead</span>
            {eventsChip && <span className={cal.isError || calWarnings.length ? CHIP_WARN : CHIP_QUIET} data-testid="outlook-events-state" title={cal.isError ? "The event calendar could not be read (the request failed), so no events are shown. This is not a calendar with nothing on it." : calWarnings.map(fullDatesIn).join(" ") || undefined}>{eventsChip}</span>}
          </div>
          {shownWindows.length > 0 && (
            <ul className="space-y-1.5" data-testid="outlook-window-rows">
              {shownWindows.map((w) => {
                const r = windowRow(w);
                return (
                  <li key={w.from} className="flex flex-wrap items-baseline gap-x-2 text-xs" title={w.range ? `Implied range by ${shortDate(w.range.expiry)}` : undefined}>
                    <span className="font-mono font-semibold text-foreground">{r.span}</span>
                    <span className="font-mono tabular-nums text-foreground">· {r.range ?? <span className="font-sans text-muted-foreground">no implied range</span>}{r.by && <span className="font-sans text-muted-foreground"> {r.by}</span>}</span>
                    {r.event && <span className="text-muted-foreground">· {r.event}{r.more > 0 ? ` +${r.more} more` : ""}</span>}
                  </li>
                );
              })}
            </ul>
          )}
          <CardDetails id="outlook-windows" lines={calNotes} className="mt-2" aiExtra={[...shownWindows.map(windowDetail), ...(windows.some((w) => w.range) ? [WINDOW_RANGE_NOTE] : [])]} ai={{
            title: "Windows ahead", order: 50,
            read: shownWindows.length ? shownWindows.map(windowRowText).join("; ") : "No window with an event or an expiry in this read.",
            readAt: chainReadText ? `${chainReadText} (the option chain the ranges come from)` : null,
            states: eventsChip ? [eventsChip] : [],
            figures: shownWindows.map((w) => ({ label: `${fullDate(w.from)} to ${fullDate(w.to)}`, value: w.range ? `${px(w.range.lo)} to ${px(w.range.hi)} (±${px(w.range.sigmaPts)}) by ${fullDate(w.range.expiry)}` : "no implied range", tag: w.events.length ? w.events.map((e) => `${e.label} ${fullDate(e.date)}`).join("; ") : "no event listed" })),
          }}>
            {shownWindows.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {shownWindows.map((w) => (
                  <div key={w.from} className="rounded-md border border-border/40 p-2">
                    <div className="mb-1 text-[11px] font-mono font-bold uppercase tracking-widest text-foreground">{w.title}</div>
                    <dl className="space-y-1 text-xs">
                      {windowLines(w).map((ln) => (
                        <div key={ln.label}>
                          <dt className="inline text-muted-foreground">{ln.label}: </dt>
                          <dd className="inline text-foreground">{ln.text}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>
            )}
            {windows.some((w) => w.range) && <p className="text-[11px] text-muted-foreground">{WINDOW_RANGE_NOTE}</p>}
          </CardDetails>
        </div>
      )}
    </div>
  );
}
