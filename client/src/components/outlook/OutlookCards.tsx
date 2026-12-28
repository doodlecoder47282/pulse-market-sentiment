// client/src/components/outlook/OutlookCards.tsx
//
// The Outlook tab's cards (the stretch check is StretchCard.tsx), each a registered panel (client/src/workspace/registry.tsx; HMDI-3), so the tab's
// Customize stack can move, hide and collapse them and a Workspace board can hold them. Their faces, Details, Copy for
// AI text and card ids are the ones Outlook.tsx drew before the split, word for word; every number comes from
// outlookData.tsx, which computes it once.
import LevelSetChip from "@/components/levels/LevelSetChip";
import LevelHorizons from "@/components/LevelHorizons";
import { levelCalcWord, levelSetLabel } from "@shared/levelPlainName";
import { LONG_NOTE } from "@shared/longBarLevels";
import { REMOVAL_MEANS, REMOVAL_NOT_READ, SPAN_LABEL, leadText, removalFace, removalLine, type OutlookSpan } from "@shared/outlookLead";
import { Fragment, useRef, useState } from "react";
import { plainLevelName } from "@shared/plainLevelName";
import DataStateChip from "@/components/DataStateChip";
import CardDetails from "@/components/CardDetails";
import { AiContextButton, definitionLines } from "@/components/AiContext";
import { windowLines, WINDOW_RANGE_NOTE, mainExpiryRows, sharePct, shortDate } from "@shared/outlook";
import { CHART_CARD_TITLE, fullDatesIn, nextEvents, windowRowText } from "@shared/outlookCompact";
import { OUTLOOK_LEVEL_SETS, fitLine, levelsFaceLines, priceRowText, windowsFace, type LevelSetKey, type NearestFaceRow } from "@shared/outlookFace";
import { wordCount } from "@shared/aiContext";
import RangeChart from "@/components/RangeChart";
import { readAtText } from "@shared/signalsCompact";
import { fullDate } from "@shared/fullDate";
import { px, signed, pct, useOutlook, withOutlookData } from "./outlookData";

const SIDE_CLS: Record<string, string> = { above: "text-emerald-300", below: "text-rose-300", at: "text-amber-300" };
const CARD = "rounded-md border border-border/60 bg-card/40 p-4";
const TITLE = "text-[11px] font-mono font-bold uppercase tracking-widest text-foreground";
const CHIP = "rounded border px-1.5 py-0.5 text-[11px] leading-tight";
const CHIP_QUIET = `${CHIP} border-border/50 text-muted-foreground`;
const CHIP_WARN = `${CHIP} border-amber-500/40 text-amber-300`;

/** The card ids, which are also the registry keys: the default order is the order the tab always drew them in. */
export const OUTLOOK_CARDS = ["outlook-header", "outlook-chart", "outlook-stretch", "outlook-levels", "outlook-expiries", "outlook-windows"] as const;

// ── header: the index, its price, the chain's state and read time ──
function HeaderCard() {
  const d = useOutlook();
  const { spot, spx, audit, lastExpiry, lead, chainReadChip, chainReadText, chainChipText, quoteChip, settled, spotFrom, headerLines } = d;
  return (
    <div className={CARD} data-testid="outlook-header" data-card="outlook-header">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-base font-semibold tracking-tight" title={lastExpiry ? `now to ${fullDate(lastExpiry)}, the last expiry read` : undefined}>Outlook · SPX</h2>
        {/* One "Copy for AI" for the tab: every card's read and Details as text for the owner's own AI (AiContext.tsx).
            On the Outlook tab only: elsewhere the tab or board the card sits on has its own. */}
        {d.onTab && <AiContextButton testId="ai-context-copy-outlook" />}
      </div>
      {/* The read first, then its if-then path (O2): which two mapped levels the price sits between, and the next one past each. */}
      <p className="mt-3 text-[1.25rem] font-semibold leading-snug tracking-tight text-foreground sm:text-[1.5rem]" data-testid="outlook-lead">{lead.read}</p>
      {lead.paths.length > 0 && (
        <ul className="mt-2.5 grid gap-2 sm:grid-cols-2" data-testid="outlook-paths">
          {lead.paths.map((x) => (
            <li key={x.dir} className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-[14px] leading-snug ${x.dir === "up" ? "border-emerald-400/25 bg-emerald-400/[0.05]" : "border-rose-400/25 bg-rose-400/[0.05]"}`} data-testid={`outlook-path-${x.dir}`}>
              <span className={SIDE_CLS[x.dir === "up" ? "above" : "below"]} aria-hidden="true">{x.dir === "up" ? "▲" : "▼"}</span>
              <span className="min-w-0 tabular-nums"><span className="text-muted-foreground">{x.when}:</span> <span className="font-semibold text-foreground">{x.then}</span></span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <DataStateChip state={d.auditState} reason={audit.data?.staleReason ?? null} asOf={audit.data?.chainAsOfMs ?? audit.data?.asOf ?? null} stale={audit.data?.chainStale ?? null} lastSession={audit.data?.chainLastSession ?? null} source="option chain" testId="outlook-chain-state" />
        <span className={CHIP_QUIET} data-testid="outlook-not-forecast">not a forecast</span>
        {chainReadChip && <span className="text-[11px] text-muted-foreground" data-testid="outlook-read-at" title="when the option chain was read">{chainReadChip}</span>}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-sm" data-testid="outlook-spot" data-answer-tab={d.onTab ? "outlook" : undefined} data-ready={settled ? "1" : "0"}>
        {spot != null ? <span>SPX {px(spot)}</span> : <span className={CHIP_WARN} title="No SPX price in either read, so no distances or ranges are shown.">SPX price not read</span>}
        {quoteChip && <span className={`${CHIP_WARN} font-sans`} data-testid="outlook-quote-state" title={spx?.quoteReason ?? "the quote is not current"}>{quoteChip}</span>}
      </div>
      <CardDetails id="outlook-header" lines={headerLines} className="mt-2" ai={{
        title: "Outlook header", order: 10,
        read: spot != null ? `${leadText(lead)} SPX ${px(spot)}${lastExpiry ? `; the page runs from now to ${fullDate(lastExpiry)}, the last expiry read` : ""}` : "No SPX price in either read",
        readAt: chainReadText ? `${chainReadText} (when the option chain was read)` : null,
        states: [chainChipText, "not a forecast", quoteChip ? `${quoteChip}: ${fullDatesIn(spx?.quoteReason ?? "the quote is not current")}` : null].filter((x): x is string => !!x),
        figures: spot != null ? [{ label: "SPX", value: px(spot), tag: spotFrom }] : [],
      }} />
    </div>
  );
}

// ── the picture: a price chart with the priced range ahead and a line out to each nearest level (R-O2) ──
const SET_DOT: Record<LevelSetKey, string> = { options: "#a78bfa", bars: "#94a3b8", oi: "#facc15", collar: "#22d3ee" };
function ChartCard() {
  const { chart, range, nearest, spot, cal, calWarnings, nextChip, chartEventsChip, eventsChip, shownSentence, sentence, chartEmpty, axisLine, notDrawn, eventsLine, pivotLine, chainReadText, events, today,
    candles, candlesNote, nearestRecordLines, nearestSetLines, droppedLine, rangeLegend, onTab } = useOutlook();
  const priceOf = (r: NearestFaceRow) => chart?.levels.find((l) => px(l.price) === r.price)?.price ?? null;
  const [span, setSpan] = useState<OutlookSpan>("all");
  // A row of the list and its line on the picture light each other (R-O6): pointing or tapping, either way round.
  const [lit, setLit] = useState<number | null>(null);
  // The mouse already lit the row by being over it, so its click keeps it lit; only a finger, which has no "over", lets go
  // of a row by tapping it again.
  const touched = useRef(false);
  const nearRow = (r: NearestFaceRow) => (
    <li key={`n|${r.set}|${r.name}|${r.price}`} onPointerEnter={(e) => { if (e.pointerType === "mouse") setLit(priceOf(r)); }} onPointerLeave={(e) => { if (e.pointerType === "mouse") setLit(null); }} onPointerDown={(e) => { touched.current = e.pointerType !== "mouse"; }} onClick={() => { const at = priceOf(r); setLit((v) => (touched.current && v === at ? null : at)); }} data-lit={lit != null && lit === priceOf(r) ? "1" : "0"}
      className={`flex cursor-pointer items-baseline justify-between gap-3 rounded-lg border bg-background/40 px-3 py-2 text-sm transition-colors ${lit != null && lit === priceOf(r) ? "border-foreground/50 bg-foreground/[0.06]" : "border-white/5"}`}>
      <span className="flex min-w-0 items-baseline gap-2 break-words"><span className="h-1.5 w-1.5 shrink-0 -translate-y-0.5 rounded-full" style={{ background: SET_DOT[r.set] }} aria-hidden="true" />
        <span className="min-w-0">{r.name}{r.more ? <span className="text-muted-foreground"> {r.more}</span> : null}</span></span>
      <span className={`font-mono font-semibold tabular-nums ${SIDE_CLS[r.side]}`}>{r.price}</span>
    </li>
  );
  const detailLines = chart ? [rangeLegend, ...nearestSetLines, ...nearestRecordLines, droppedLine, candlesNote].filter((x): x is string => !!x) : [];
  return (
    <div className={CARD} data-testid="outlook-chart-card" data-card="outlook-chart">
      <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={TITLE}>{CHART_CARD_TITLE}</span>
        {nextChip ? <span className={CHIP_QUIET} data-testid="outlook-next-events">{nextChip}</span>
          : chartEventsChip && <span className={cal.isError || calWarnings.length ? CHIP_WARN : CHIP_QUIET} data-testid="outlook-chart-events-state">{chartEventsChip}</span>}
      </div>
      {!chart || !range || !nearest ? (
        <p className="text-xs text-muted-foreground" data-testid="outlook-chart-empty">{chartEmpty}</p>
      ) : (
        <>
          {/* The read itself leads the tab (the header card); a board that holds this card alone still says it here. */}
          {!onTab && shownSentence && <p className="mb-3 text-sm leading-relaxed text-foreground" data-testid="outlook-sentence" title={sentence ?? undefined}>{shownSentence}</p>}
          <div className="mb-2 flex w-fit overflow-hidden rounded-lg border border-border/50" role="group" aria-label="How far ahead the picture runs" data-testid="outlook-span" data-word-budget="data">
            {(Object.keys(SPAN_LABEL) as OutlookSpan[]).map((k) => (
              <button key={k} type="button" aria-pressed={span === k} onClick={() => { setSpan(k); setLit(null); }} data-testid={`outlook-span-${k}`}
                className={`min-h-[44px] whitespace-nowrap px-3 text-[12px] font-semibold lg:min-h-[30px] ${span === k ? "bg-foreground/15 text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{SPAN_LABEL[k]}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-4">
            <div className="min-w-0 flex-[999_1_600px]">
              <RangeChart chart={range[span].wide} narrow={range[span].narrow} px={px} testId="outlook-chart" picked={lit} onPick={setLit}
                ariaLabel={`SPX ${px(spot!)}: ${candles.length} daily candles, the range option prices imply to each expiry through ${shortDate(chart.to)}, ${chart.levels.length} lines for ${chart.levels.length + chart.levelsNotDrawn} mapped levels and ${chart.events.length} scheduled events`} />
            </div>
            {/* The same levels as a list, each with its set (R-O1): the picture tags the price, the list says where it is from. */}
            <ol className="flex min-w-0 flex-[1_1_260px] flex-col gap-1.5" data-testid="outlook-nearest" data-card="outlook-nearest" aria-label="The lines drawn on the picture, highest first">
              <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{nearest.title}</span>
                {nearest.sets.map((x) => (
                  <span key={x.set} className={`${CHIP_QUIET} inline-flex items-center gap-1`} data-testid={`outlook-set-${x.set}`} title={OUTLOOK_LEVEL_SETS[x.set].basis}>
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: SET_DOT[x.set] }} aria-hidden="true" />{x.name}
                  </span>
                ))}
                {nearest.droppedChip && <span className={CHIP_WARN} data-testid="outlook-set-dropped" title="No record and no stated basis">{nearest.droppedChip}</span>}
                {nearest.asOf && <span className="text-[11px] text-muted-foreground" data-testid="outlook-set-time" title="when the oldest of these sets was read">{nearest.asOf}</span>}
              </li>
              {nearest.above.map(nearRow)}
              <li className="flex items-baseline justify-between gap-3 rounded-lg border border-foreground/30 bg-background/60 px-3 py-2 text-sm">
                <span className="font-semibold">Price now{nearest.nowNotes.map((t) => <span key={t} className="font-normal text-amber-300"> · {t}</span>)}</span>
                <span className="font-mono font-semibold tabular-nums">{px(spot!)}</span>
              </li>
              {nearest.below.map(nearRow)}
            </ol>
          </div>
        </>
      )}
      <CardDetails id="outlook-chart" lines={detailLines} className="mt-2" aiExtra={[
        ...(chart ? ["Legend: blue band, the range option prices imply (one standard deviation; not a forecast); yellow ticks on the time axis, option expiry: taller, more open interest (grey: open interest not read); violet lines, scheduled event.", axisLine!] : []),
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
              <span><span className="mr-1 inline-block h-2 w-1 bg-yellow-400/80 align-middle" />option expiry: taller, more open interest; grey, open interest not read</span>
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
  );
}

// ── every level, ranked: the whole list behind the tap (the picture's list already gives the near ones) ──
// min-w-0: a grid item is otherwise as wide as its widest content, and the expiry table pushed both cards past a
// phone's edge (the implied-move column was cut off at 390 px).
function LevelsCard() {
  const { board, spx, fromBoard, collar, col, boardReadChip, levels, levelsEmpty, levelNotes, levelRow, levelFooter, now, spot, setOf, longLevels, longNotRead } = useOutlook();
  const LEVELS_TITLE = "Every mapped level, highest first";
  const nAbove = levels.filter((l) => l.side === "above").length, nAt = levels.filter((l) => l.side === "at").length, nBelow = levels.filter((l) => l.side === "below").length;
  const detailsLabel = `Details · ${levels.length} ${levels.length === 1 ? "level" : "levels"}`;
  // What the face already says (its title, chips and the Details label), so the one line added fits the card's budget in every state (R-O3).
  const faceWords = [LEVELS_TITLE, board.isError ? "board not read" : null, spx && spx.levelsState !== "ok" ? `levels ${spx.levelsState}` : null, fromBoard.optionsNote ? "option-map levels left out" : null,
    collar.isError ? "collar not read" : null, col.note ? "collar not on file" : null, board.data?.sessionOpen === false && board.data.forSession ? `for the ${fullDate(board.data.forSession)} session` : null, boardReadChip, detailsLabel].filter(Boolean).join(" ");
  const faceLine = fitLine(levelsFaceLines(levels.length), wordCount(faceWords));
  const priceRow = spot != null && levels.length ? priceRowText(spot, nAbove, nAt, nBelow) : null;
  const aiRows = levels.flatMap((l, i) => (priceRow && l.side === "below" && levels[i - 1]?.side !== "below" ? [`-- ${priceRow} --`, levelRow(l)] : [levelRow(l)]));
  return (
    <div className={`${CARD} min-w-0`} data-testid="outlook-levels" data-card="outlook-levels">
      <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={TITLE}>{LEVELS_TITLE}</span>
        {board.isError && <span className={CHIP_WARN} title="The level board could not be read (the request failed); its levels are missing from this list.">board not read</span>}
        {spx && spx.levelsState !== "ok" && <span className={CHIP_WARN} title={spx.levelsReason ?? undefined}>{`levels ${spx.levelsState}`}</span>}
        {fromBoard.optionsNote && <span className={CHIP_WARN} data-testid="outlook-options-note" title={fullDatesIn(fromBoard.optionsNote)}>option-map levels left out</span>}
        {collar.isError && <span className={CHIP_WARN} title="The collar could not be read (the request failed).">collar not read</span>}
        {col.note && <span className={CHIP_QUIET} data-testid="outlook-collar-chip" title={`JPM collar: ${fullDatesIn(col.note)}`}>collar not on file</span>}
        {board.data?.sessionOpen === false && board.data.forSession && <span className={CHIP_QUIET}>{`for the ${fullDate(board.data.forSession)} session`}</span>}
        {boardReadChip && <span className="text-[11px] text-muted-foreground" title="when the level board was composed">{boardReadChip}</span>}
      </div>
      {levels.length === 0 && <p className="text-xs text-muted-foreground" data-testid="outlook-levels-empty">{levelsEmpty}</p>}
      {faceLine && <p className="mb-2 text-sm leading-relaxed text-foreground" data-testid="outlook-levels-line">{faceLine}</p>}
      <CardDetails id="outlook-levels" label={`Details · ${levels.length} ${levels.length === 1 ? "level" : "levels"}`} lines={levelNotes} aiExtra={[...aiRows, ...(priceRow && nBelow === 0 ? [`-- ${priceRow} --`] : []), levelFooter, ...(longNotRead ? [longNotRead] : []), ...(longLevels ?? []).map((g) => `${g.title}: ${g.reason ? `not read, ${g.reason}` : g.levels.map((l) => `${l.name} ${px(l.price)}`).join(", ")}.`)]} ai={{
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
              const set = setOf(l.source);
              return (
                <Fragment key={`${l.source}|${plainLevelName(l.label)}|${l.price}`}>
                  {/* Where the price sits in the list (R-O3): one marked row between the levels above and the levels below. */}
                  {firstBelow && priceRow && <li className="my-1.5 rounded-md border border-foreground/30 bg-background/60 px-2 py-1.5 text-xs font-semibold text-foreground" data-testid="outlook-levels-price-row">{priceRow}</li>}
                  <li className="grid grid-cols-[62px_minmax(0,1fr)_auto] items-baseline gap-2 text-xs">
                    <span className={`font-mono font-semibold tabular-nums ${SIDE_CLS[l.side]}`}>{px(l.price)}</span>
                    <span className="min-w-0 break-words"><span className="text-foreground">{plainLevelName(l.label)}</span> <span className="text-muted-foreground">· {set ? `set: ${set} · ` : ""}{l.source}</span></span>
                    <span className="whitespace-nowrap font-mono tabular-nums text-muted-foreground">{l.side === "at" ? "at the price" : `${signed(l.distPts)} (${pct(l.distPct)})`}</span>
                  </li>
                </Fragment>
              );
            })}
            {nBelow === 0 && priceRow && <li className="my-1.5 rounded-md border border-foreground/30 bg-background/60 px-2 py-1.5 text-xs font-semibold text-foreground" data-testid="outlook-levels-price-row">{priceRow}</li>}
          </ul>
        )}
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{levelFooter}</p>
        {/* The longer past (R-O7): the prior quarter and the prior year, under their own names, with how far each is. */}
        <section className="mt-3 border-t border-border/40 pt-3" data-testid="outlook-long-levels" aria-label="Levels from the prior quarter and the prior year">
          <h4 className="text-[12px] font-semibold text-foreground">The longer past</h4>
          {longNotRead && <p className="mt-1 text-xs" data-testid="outlook-long-not-read">{longNotRead}</p>}
          <div className="mt-1.5 grid gap-3 xl:grid-cols-2">
            {(longLevels ?? []).map((g) => (
              <div key={g.period} data-testid={`outlook-long-${g.period}`}>
                <p className="text-[11px] text-muted-foreground">{g.title}</p>
                {g.reason ? <p className="mt-0.5 text-xs">Not read: {g.reason}.</p> : (
                  <ul className="mt-1 space-y-1">
                    {g.levels.map((l) => (
                      <li key={l.name} className="grid grid-cols-[62px_minmax(0,1fr)_auto] items-baseline gap-2 text-xs">
                        <span className="font-mono font-semibold tabular-nums text-foreground">{px(l.price)}</span><span className="min-w-0 text-foreground">{l.name}</span>
                        <span className="whitespace-nowrap font-mono tabular-nums text-muted-foreground">{spot != null ? `${signed(l.price - spot)} (${pct((l.price - spot) / spot)})` : ""}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
          <p className="mt-1.5 text-[11px]">{LONG_NOTE}</p>
        </section>
        {/* Option levels by horizon, and for one expiry the reader picks: the Chart tab's own control, on the index. */}
        <section className="mt-3 border-t border-border/40 pt-3" data-testid="outlook-option-levels" aria-label="Option levels by horizon">
          <h4 className="mb-2 text-[12px] font-semibold text-foreground">Option levels, by how far ahead they count</h4>
          <LevelHorizons ticker="$SPX" />
        </section>
      </CardDetails>
    </div>
  );
}

// ── expiries: the whole table behind the tap; it scrolls sideways inside its own box on a phone ──
function ExpiriesCard() {
  const { ahead, noOi, oi, oiChip, dteChip, coverageChip, chainReadChip, chainReadText, expiriesEmpty, expiryNotes, expiryRowText, shareNote, maxShare, dteRead, audit, removals } = useOutlook();
  const [allRows, setAllRows] = useState(false);
  const shownRows = allRows ? ahead : mainExpiryRows(ahead);
  const hiddenRows = ahead.length - shownRows.length;
  // What each coming expiry removes (O5), inside what the card's own title, chips and label leave of its budget.
  const usedWords = wordCount(["Option expiries ahead", noOi ? "no open interest read" : null, oiChip, dteChip, coverageChip, ahead.length ? chainReadChip : null, ahead.length && !noOi ? levelSetLabel("expiryMap") : null, `Details · ${ahead.length} expiries`].filter(Boolean).join(" "));
  const gone = ahead.length ? removalFace(removals, usedWords) : [];
  return (
    <div className={`${CARD} min-w-0`} data-testid="outlook-expiries" data-card="outlook-expiries">
      <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={TITLE}>Option expiries ahead</span>
        {noOi && <span className={CHIP_WARN} title="This read of the chain carries no open interest (Schwab reports none at some hours), so shares and max pain are not shown.">no open interest read</span>}
        {oiChip && <span className={CHIP_WARN} data-testid="outlook-oi-chip" title={oi?.note ? fullDatesIn(oi.note) : undefined}>{oiChip}</span>}
        {dteChip && <span className={CHIP_WARN} data-testid="outlook-dte-chip" title="the longer read failed">{dteChip}</span>}
        {ahead.length > 0 && coverageChip && <span className={CHIP_WARN} data-testid="outlook-coverage-chip" title="The strike range read is not complete, so max pain can sit at the edge of what was read.">{coverageChip}</span>}
        {ahead.length > 0 && chainReadChip && <span className="text-[11px] text-muted-foreground">{chainReadChip}</span>}
        {ahead.length > 0 && !noOi && <LevelSetChip set="expiryMap" takenAtMs={audit.data?.chainAsOfMs ?? null} nameOnly testId="outlook-expiries-set-chip" />}
      </div>
      {ahead.length === 0 && <p className="text-xs text-muted-foreground" data-testid="outlook-expiries-empty">{expiriesEmpty}</p>}
      {gone.length > 0 && <div className="mb-2 space-y-1 text-sm leading-relaxed text-foreground" data-testid="outlook-expiry-removes">{gone.map((l) => <p key={l}>{l}</p>)}</div>}
      <CardDetails id="outlook-expiries" label={`Details · ${ahead.length} ${ahead.length === 1 ? "expiry" : "expiries"}`} lines={[]} aiExtra={ahead.length ? [...expiryNotes.filter((x): x is string => !!x), ...ahead.map(expiryRowText), ...(removals ? [...removals.map(removalLine), REMOVAL_MEANS] : [REMOVAL_NOT_READ]), shareNote] : []} ai={{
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
                    <th className="pr-2 font-normal">expiry</th><th className="pr-2 font-normal">days</th><th className="pr-2 font-normal">share of open interest (contracts)</th><th className="pr-2 font-normal">{levelCalcWord("max-pain-expiry")}</th><th className="font-normal">implied move</th>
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
            {/* In plain words, one line for each expiry the table shows. */}
            <div className="mt-3 border-t border-border/40 pt-2" data-testid="outlook-expiry-removals">
              <h4 className="text-[12px] font-semibold text-foreground">What each expiry removes</h4>
              {removals ? (
                <>
                  <ul className="mt-1 space-y-1 text-xs">{removals.filter((r) => shownRows.some((e) => e.expiry === r.iso)).map((r) => <li key={r.iso}>{removalLine(r)}</li>)}</ul>
                  <p className="mt-1 text-[11px]">{REMOVAL_MEANS}</p>
                </>
              ) : <p className="mt-1 text-xs">{REMOVAL_NOT_READ}</p>}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{shareNote}</p>
          </>
        )}
      </CardDetails>
    </div>
  );
}

// ── dated summaries: one row per window; each window's lines and the range note behind the tap ──
function WindowsCard() {
  const { shownWindows, windows, cal, calWarnings, eventsChip, calNotes, windowDetail, chainReadText, weekRecordView, weekRecordHeader } = useOutlook();
  if (!(shownWindows.length > 0 || cal.isLoading || cal.isError || calWarnings.length > 0)) return null;
  // The face, within the card's budget in every state: its one line says the ranges are implied volatility only (R-O5).
  const face = windowsFace(shownWindows, eventsChip);
  // The week-by-week record (R-O4), behind Details (R-X3): counts with n, or "not read" with the reason.
  const recordLines = [`Record, week by week: ${weekRecordHeader}`, ...(weekRecordView?.lines ?? []), ...(weekRecordView ? [weekRecordView.rule] : [])];
  return (
    <div className={CARD} data-testid="outlook-windows" data-card="outlook-windows">
      <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={TITLE}>{face.title}</span>
        {eventsChip && <span className={cal.isError || calWarnings.length ? CHIP_WARN : CHIP_QUIET} data-testid="outlook-events-state" title={cal.isError ? "The event calendar could not be read (the request failed), so no events are shown. This is not a calendar with nothing on it." : calWarnings.map(fullDatesIn).join(" ") || undefined}>{eventsChip}</span>}
      </div>
      {face.line && <p className="mb-2 text-sm leading-relaxed text-foreground" data-testid="outlook-windows-line">{face.line}</p>}
      {shownWindows.length > 0 && (
        // From 1920 px each window is a tile, side by side across the card, in date order.
        <ul className="space-y-1.5 wide:grid wide:grid-cols-[repeat(auto-fit,minmax(20rem,1fr))] wide:gap-3 wide:space-y-0" data-testid="outlook-window-rows">
          {shownWindows.slice(0, face.rows.length).map((w, k) => {
            const r = face.rows[k];
            return (
              <li key={w.from} className="flex flex-wrap items-baseline gap-x-2 text-xs wide:rounded-md wide:border wide:border-border/40 wide:px-3 wide:py-2.5" title={w.range ? `Implied range by ${shortDate(w.range.expiry)}` : undefined}>
                <span className="font-mono font-semibold text-foreground">{r.span}</span>
                <span className="font-mono tabular-nums text-foreground">· {r.range ?? <span className="font-sans text-muted-foreground">no implied range</span>}{r.by && <span className="font-sans text-muted-foreground"> {r.by}</span>}</span>
                {r.event && <span className="text-muted-foreground">· {r.event}{r.more > 0 ? ` +${r.more} more` : ""}</span>}
              </li>
            );
          })}
        </ul>
      )}
      <CardDetails id="outlook-windows" lines={calNotes} className="mt-2" aiExtra={[...shownWindows.map(windowDetail), ...(windows.some((w) => w.range) ? [WINDOW_RANGE_NOTE] : []), ...recordLines]} ai={{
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
        <div className="rounded-md border border-border/40 p-2" data-testid="outlook-week-record">
          <div className="mb-1 text-[11px] font-mono font-bold uppercase tracking-widest text-foreground">Record, week by week</div>
          <p className="text-xs text-foreground" data-testid="outlook-week-record-header">{weekRecordHeader}</p>
          {(weekRecordView?.lines ?? []).map((ln) => <p key={ln} className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{ln}</p>)}
          {weekRecordView && <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{weekRecordView.rule}</p>}
        </div>
      </CardDetails>
    </div>
  );
}

// Each card brings its own reads when it is drawn off the Outlook tab (another tab's stack, a Workspace board).
export const OutlookHeaderCard = withOutlookData(HeaderCard);
export const OutlookChartCard = withOutlookData(ChartCard);
export const OutlookLevelsCard = withOutlookData(LevelsCard);
export const OutlookExpiriesCard = withOutlookData(ExpiriesCard);
export const OutlookWindowsCard = withOutlookData(WindowsCard);
