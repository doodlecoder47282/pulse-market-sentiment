// client/src/components/DeskBoard.tsx
//
// The level board at the top of the Trade Desk (server/deskBoard.ts, shared/levelBoard.ts): the bull and bear
// case for the index, then SPX, SPY, QQQ, VIX and the index futures with the nearest level on each side.
// Every ticker shows its own state; a ticker Schwab did not answer for says so. Descriptive: no odds.
import { plainLevelName, plainLevelNameTight } from "@shared/plainLevelName";
import { levelLabelParts } from "@shared/levelGlossary";
import DefineLevel from "@/components/DefineLevel";
import { etTimeLabel } from "@shared/etTime";
import { Fragment, useState, useMemo } from "react";
import { useAiCard } from "@/components/AiContext";
import { useDeskBoardRead } from "@/components/tradedesk/deskData";
import { deskAiCard } from "@/lib/deskStack";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import UnavailablePanel from "@/components/UnavailablePanel";
import PlainRead from "@/components/PlainRead";
import { Layers } from "lucide-react";
import { boardAnswer, boardNotes, boardScopeLine, type BoardLevel, type DeskCase, type RelRead, type VixRead } from "@shared/levelBoard";

interface Ticker {
  symbol: string; label: string; kind: string; price: number | null; changePct: number | null; changeBasis?: "session" | "last_session" | "since_close" | "unknown";
  quoteState: "ok" | "stale" | "age_unknown" | "unavailable"; quoteReason: string | null;
  levels: BoardLevel[]; levelsState: "ok" | "partial" | "unavailable"; levelsReason: string | null; priorSession: string | null;
  at: BoardLevel[]; above: BoardLevel | null; below: BoardLevel | null;
}
interface Board {
  asOf: number; forSession: string; sessionOpen: boolean; tickers: Ticker[]; tech: RelRead; vix: VixRead;
  cases: { symbol: string; price: number | null; bull: DeskCase; bear: DeskCase; optionsState: "ok" | "stale" | "unavailable"; optionsReason: string | null; optionsAsOfMs: number | null };
  note: string;
}

const px = (n: number | null | undefined) => (n == null ? "n/a" : n >= 1000 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2));
const pct = (n: number | null | undefined) => (n == null ? "" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`);
const clock = (ms: number | null | undefined) => (ms == null ? null : etTimeLabel(ms));
const dist = (lv: BoardLevel | null, price: number | null) => (lv && price ? `${lv.price > price ? "+" : "-"}${px(Math.abs(lv.price - price))}` : "");

/** A board label with each level name the glossary knows made tappable (shared/levelGlossary.ts). The board joins
 *  levels that sit together into one label; it is split so each name opens its own definition. A name with no
 *  definition is plain text, as before. Used only in the opened detail, never inside the row's own button. */
function LevelNames({ label, price, className = "" }: { label: string; price: number; className?: string }) {
  const parts = levelLabelParts(label);
  // Two tappable names in one label can land on consecutive wrapped lines; a 24 px line keeps their tap boxes apart.
  const roomy = parts.filter((p) => p.name).length > 1;
  return (
    <span className={`text-muted-foreground ${roomy ? "leading-6" : ""} ${className}`}>
      {parts.map((p, i) => (
        <Fragment key={i}>{i > 0 ? " + " : ""}<DefineLevel dense label={p.lead} value={p.tail.trim() || px(price)} />{p.tail}</Fragment>
      ))}
    </span>
  );
}

function CaseBox({ c, tone }: { c: DeskCase; tone: "bull" | "bear" }) {
  const cls = tone === "bull" ? "border-emerald-500/30 bg-emerald-500/5" : "border-rose-500/30 bg-rose-500/5";
  return (
    <div className={`rounded-md border p-3 text-[13px] leading-snug ${cls}`} data-testid={`desk-case-${tone}`}>
      <p className="break-words text-foreground">{plainLevelName(c.text)}</p>
    </div>
  );
}

export default function DeskBoard() {
  const [open, setOpen] = useState<string | null>(null);
  // The board's one read (tradedesk/deskData.tsx), shared with the chart-levels card: one request, one poll.
  const q = useDeskBoardRead<Board>();
  // Copy for AI: the board's own sentences and each ticker's row, as shown.
  const ai = q.data;
  const aiSpx = ai?.tickers.find((t) => t.symbol === ai.cases.symbol);
  useAiCard(useMemo(() => deskAiCard("desk-board", q.isLoading ? "loading" : q.isError || !ai ? "unavailable" : "ok", ai && aiSpx ? plainLevelNameTight(boardAnswer(aiSpx.label, aiSpx.price, aiSpx)) : ai ? "no index row in this read" : null, {
    at: ai ? clock(ai.asOf) : null,
    states: [ai ? `levels for ${ai.forSession}` : null, ai && !ai.sessionOpen ? "market closed, last prices" : null, ai && ai.cases.optionsState !== "ok" ? `option landmarks ${ai.cases.optionsState}` : null],
    details: ai ? [
      plainLevelName(ai.cases.bull.text), plainLevelName(ai.cases.bear.text), plainLevelName(ai.tech.text), plainLevelName(ai.vix.text), plainLevelName(ai.note),
      ...ai.tickers.map((t) => `${plainLevelName(t.label)} ${px(t.price)} (${pct(t.changePct) || "change not read"}${t.quoteState !== "ok" ? `, quote ${t.quoteState === "age_unknown" ? "age unknown" : t.quoteState}` : ""}): next level up ${t.above ? `${px(t.above.price)} ${plainLevelName(t.above.label)}` : "none mapped"}; next level down ${t.below ? `${px(t.below.price)} ${plainLevelName(t.below.label)}` : "none mapped"}`),
      boardScopeLine(ai.cases.optionsState),
    ] : [],
  }),
    // Built once per reply, not on every draw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ai, q.isLoading, q.isError]));
  if (q.isLoading) return <Card data-testid="desk-board"><CardContent className="p-4 text-sm text-muted-foreground">Reading the level board…</CardContent></Card>;
  if (q.isError || !q.data) return <UnavailablePanel title="Level board" error={q.error} testId="desk-board-unavailable" />;
  const b = q.data;
  const spx = b.tickers.find((t) => t.symbol === b.cases.symbol);
  // The tech and VIX sentences say themselves what their change is a change of; this only marks the session as closed.
  const prefix = b.sessionOpen ? "" : "Market closed. ";
  const notes = boardNotes(b.tickers);
  return (
    <Card className="border-cyan-500/20" data-testid="desk-board">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          <Layers className="h-4 w-4 text-cyan-400" />
          Level board
          <span className="text-[11px] font-normal text-muted-foreground" data-testid="desk-board-session">levels for {b.forSession}{b.sessionOpen ? "" : " · market closed, last prices"} · read {clock(b.asOf)}{b.cases.optionsAsOfMs != null ? ` · option chain ${clock(b.cases.optionsAsOfMs)}` : ""}</span>
        </CardTitle>
      </CardHeader>
      {/* From 1920 px the rows sit at the left and the notes beside them, so a ticker's levels stay near its name. */}
      <CardContent className="space-y-3 wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-6 wide:gap-y-3 wide:space-y-0 wide:[&>*]:col-span-2 wide:[&>*]:min-w-0 wide:[&>p]:col-span-1 wide:[&>p]:col-start-2">
        {spx && <PlainRead testId="desk-board-plain" read={{ answer: plainLevelNameTight(boardAnswer(spx.label, spx.price, spx)), detail: `${prefix}${plainLevelName(b.tech.text)} ${plainLevelName(b.vix.text)} ${plainLevelName(b.note)}` }} />}
        <div className="grid gap-2 md:grid-cols-2 3xl:max-w-[88rem] 4xl:max-w-none">
          <CaseBox c={b.cases.bull} tone="bull" />
          <CaseBox c={b.cases.bear} tone="bear" />
        </div>
        {b.cases.optionsState !== "ok" && (
          <p className="break-words text-[11px] text-muted-foreground" data-testid="desk-board-options-state">
            {b.cases.optionsState === "unavailable"
              ? `Option landmarks not read${b.cases.optionsReason ? ` (${b.cases.optionsReason})` : ""}. The cases use chart levels only.`
              : `Option landmarks are from the last chain read${b.cases.optionsReason ? ` (${b.cases.optionsReason})` : ""} and are included.`}
          </p>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted-foreground wide:!col-span-1 wide:col-start-2">
          <span className="3xl:max-w-[66ch]" data-testid="desk-board-tech">{prefix}{plainLevelName(b.tech.text)}</span>
          <span className="3xl:max-w-[66ch]" data-testid="desk-board-vix">{prefix}{plainLevelName(b.vix.text)}</span>
        </div>
        {/* One line per ticker: price, the nearest level each way. Names, every level and the ticker's own
            caveat open on tap; a caveat shared by several tickers is said once under the list. */}
        {/* From 1920 px the rows start in the row under the cases: the third with the plain read above, else the second. */}
        <ul className={`divide-y divide-border/40 rounded-md border border-border/60 wide:!col-span-1 wide:col-start-1 wide:row-span-4 ${spx ? "wide:row-start-3" : "wide:row-start-2"}`} data-testid="desk-board-rows">
          <li className="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-3 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground sm:grid" aria-hidden="true">
            <span>Ticker</span><span>Next level up</span><span>Next level down</span><span className="w-16" />
          </li>
          {b.tickers.map((t) => {
            const name = plainLevelName(t.label);
            const isOpen = open === t.symbol;
            const noted = notes.some((n) => n.tickers.includes(t.label));
            const dead = t.quoteState === "unavailable" || t.levelsState === "unavailable";
            return (
              <li key={t.symbol} data-testid={`desk-board-ticker-${name}`}>
                <button type="button" className="grid min-h-[44px] w-full grid-cols-2 items-baseline gap-x-3 gap-y-0.5 px-3 py-2 text-left sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto]" data-ws-fold="" aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : t.symbol)}>
                  <span className="col-span-2 min-w-0 sm:col-span-1">
                    <span className="font-mono text-sm font-semibold text-foreground">{name}</span>{" "}
                    <span className="font-mono text-sm">{px(t.price)}</span>{" "}
                    <span className={`font-mono text-[12px] ${t.changePct == null ? "" : t.changePct >= 0 ? "text-emerald-400" : "text-rose-400"}`}>{pct(t.changePct)}</span>
                    {t.changePct != null && t.changeBasis && t.changeBasis !== "session" && (
                      <span className="ml-1 text-[11px] text-muted-foreground">{t.changeBasis === "last_session" ? "last session" : t.changeBasis === "since_close" ? "since the last close" : "day basis unclear"}</span>
                    )}
                    {t.quoteState !== "ok" && <span className="ml-1 text-[11px] text-amber-400">{t.quoteState === "age_unknown" ? "age unknown" : t.quoteState}</span>}
                    {!dead && t.at.length > 0 && <span className="ml-1 text-[11px] text-amber-300">at {px(t.at[0].price)}</span>}
                    {noted && <span className="ml-1 text-[11px] text-amber-400" title="see the note under the list">note</span>}
                    <span className="ml-1 text-[11px] text-muted-foreground sm:hidden">· {isOpen ? "less" : "open"}</span>
                  </span>
                  {dead ? (
                    <span className="col-span-2 min-w-0 break-words text-[11px] text-muted-foreground">{t.quoteState === "unavailable" ? `${t.quoteReason ?? "no price read"}${t.levelsReason ? ` · ${t.levelsReason}` : ""}` : `No levels: ${t.levelsReason}`}</span>
                  ) : (
                    <>
                      <span className="min-w-0 font-mono text-[13px]"><span className="font-sans text-[11px] text-muted-foreground sm:hidden">up </span>{t.above ? <><span className="font-semibold text-emerald-300">{px(t.above.price)}</span> <span className="text-[11px] text-muted-foreground">{dist(t.above, t.price)}</span></> : <span className="font-sans text-[11px] text-muted-foreground">none mapped</span>}</span>
                      <span className="min-w-0 font-mono text-[13px]"><span className="font-sans text-[11px] text-muted-foreground sm:hidden">down </span>{t.below ? <><span className="font-semibold text-rose-300">{px(t.below.price)}</span> <span className="text-[11px] text-muted-foreground">{dist(t.below, t.price)}</span></> : <span className="font-sans text-[11px] text-muted-foreground">none mapped</span>}</span>
                    </>
                  )}
                  <span className="hidden w-16 text-right text-[11px] text-muted-foreground sm:block">{isOpen ? "less" : "open"}</span>
                </button>
                {isOpen && (
                  <div className="space-y-1 border-t border-border/40 px-3 py-2 text-[12px]" data-testid={`desk-board-detail-${name}`}>
                    {!dead && (
                      <div className="space-y-1">
                        {/* 4 px between rows: two tappable names one above the other have 24 px tap boxes on 22 px rows, 2 px shared. */}
                        {t.at.map((l) => <div key={l.key} className="text-amber-300">at {px(l.price)} <LevelNames label={l.label} price={l.price} /></div>)}
                        {t.above && <div><span className="text-muted-foreground">up</span> <span className="font-mono">{px(t.above.price)}</span> <LevelNames label={t.above.label} price={t.above.price} /></div>}
                        {t.below && <div><span className="text-muted-foreground">down</span> <span className="font-mono">{px(t.below.price)}</span> <LevelNames label={t.below.label} price={t.below.price} /></div>}
                      </div>
                    )}
                    {!dead && t.quoteReason && <p className="break-words text-[11px] text-amber-400">{t.quoteReason}</p>}
                    {!dead && t.levelsState === "partial" && <p className="break-words text-[11px] text-amber-400">{t.levelsReason}</p>}
                    {t.levels.length > 0 && (
                      <ul className="space-y-1 border-t border-border/40 pt-2 font-mono" data-testid={`desk-board-levels-${name}`}>
                        {t.levels.map((l) => (
                          <li key={l.key} className="flex justify-between gap-2">
                            <span>{px(l.price)}</span>
                            <LevelNames label={l.label} price={l.price} className="min-w-0 break-words text-right font-sans" />
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="break-words text-[11px] text-muted-foreground" data-testid="desk-board-scope">{boardScopeLine(b.cases.optionsState)}</p>
        {notes.length > 0 && (
          <details className="text-[11px] text-muted-foreground" data-testid="desk-board-notes">
            <summary className="cursor-pointer py-1 text-amber-400">{notes.length === 1 ? "1 note" : `${notes.length} notes`} on these prices and levels ({Array.from(new Set(notes.flatMap((n) => n.tickers))).map(plainLevelName).join(", ")})</summary>
            <ul className="mt-1 space-y-1">
              {notes.map((n) => <li key={n.text} className="break-words"><span className="font-semibold text-foreground">{n.tickers.map(plainLevelName).join(", ")}:</span> {n.text}</li>)}
            </ul>
          </details>
        )}
      </CardContent>
    </Card>
  );
}
