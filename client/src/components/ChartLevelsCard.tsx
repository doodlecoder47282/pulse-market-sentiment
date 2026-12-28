/**
 * ChartLevelsCard.tsx: the reader's own chart levels checked against the
 * day's 0DTE map (shared/levelConfluence.ts).
 *
 * The reader types the levels they drew on their charts; each one is tagged
 * landmark / chain / weak / chart only from the map the Trade Desk already
 * holds (the one read in tradedesk/deskData.tsx, shared with OdteMapCard: no second fetch, one poll). Levels
 * are kept per symbol in localStorage (a per-viewer convenience; a blocked
 * store just means they are retyped). Descriptive only: a tag says what open
 * interest sits near a price, never what to do at it.
 */
import { preopenIsLastSession } from "@shared/todayPlan";
import { useEffect, useMemo, useState } from "react";
import { useAiCard } from "@/components/AiContext";
import { useDeskBoardRead, useOdteMapRead } from "@/components/tradedesk/deskData";
import { deskAiCard } from "@/lib/deskStack";
import { etTimeLabel } from "@shared/etTime";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import DataStateChip from "@/components/DataStateChip";
import { Layers, X } from "lucide-react";
import type { OdteMap } from "@shared/odteMap";
import { checkLevels, parseLevels, defaultTolerancePts, type ConfluenceTag, type LevelCheck , boardChartLevels, BOARD_LEVEL_REACH , boardSource, type BoardSourceInput } from "@shared/levelConfluence";

type MapResp = OdteMap & { forwardAsOf: string; source: string };

const TAG: Record<ConfluenceTag, { text: string; cls: string; title: string }> = {
  landmark: { text: "landmark", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300", title: "within tolerance of a level the map named (pin, wall, magnet, pocket, flip)" },
  chain: { text: "OI confluence", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300", title: "within tolerance of a mapped strike carrying at least 3% of the map's gross exposure" },
  weak: { text: "weak", cls: "border-amber-500/40 bg-amber-500/10 text-amber-300", title: "within tolerance of a mapped strike under 3% of the map's exposure" },
  chart_only: { text: "chart only", cls: "border-border/60 bg-muted/20 text-muted-foreground", title: "no mapped strike within tolerance: the map shows nothing here (strikes outside its band or under its share floor are not on it)" },
  unavailable: { text: "unavailable", cls: "border-rose-500/40 bg-rose-500/10 text-rose-300", title: "no map to check against" },
};

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const storageKey = (symbol: string) => `batcave.chartLevels.${symbol}`;

function loadLevels(symbol: string): number[] {
  try {
    const raw = localStorage.getItem(storageKey(symbol));
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.map(Number).filter((n) => Number.isFinite(n) && n >= 10) : [];
  } catch { return []; }
}
function saveLevels(symbol: string, levels: number[]): void {
  try { localStorage.setItem(storageKey(symbol), JSON.stringify(levels)); } catch { /* per-viewer convenience only */ }
}

export default function ChartLevelsCard({ symbol = "$SPX" }: { symbol?: string }) {
  const [levels, setLevels] = useState<number[]>(() => loadLevels(symbol));
  const [draft, setDraft] = useState("");
  useEffect(() => { setLevels(loadLevels(symbol)); }, [symbol]);
  useEffect(() => { saveLevels(symbol, levels); }, [symbol, levels]);

  const q = useOdteMapRead<MapResp>(symbol);
  const m = q.data;
  // The board's own bar levels for the same index. The level board's own read (tradedesk/deskData.tsx: same key and
  // timing), so the two share one request and one poll; mounted without the board, this card reads it itself.
  const board = useDeskBoardRead<BoardSourceInput["board"]>();
  // The list merged without option landmarks, and the state of the read it came from.
  const src = useMemo(() => boardSource({ failed: board.isError, board: board.data, symbol }), [board.isError, board.data, symbol]);
  const auto = useMemo(() => boardChartLevels(src.levels, m?.spot ?? null), [src, m?.spot]);
  const autoChecks: LevelCheck[] = useMemo(
    () => checkLevels(m ? { spot: m.spot, strikes: m.strikes, landmarks: m.landmarks, range: m.range } : { spot: null, strikes: [] }, auto.levels.map((l) => l.price).filter((p) => !levels.includes(p))),
    [m, auto, levels],
  );
  const autoLabel = (price: number) => auto.levels.find((l) => l.price === price)?.label ?? "";
  const checks: LevelCheck[] = useMemo(
    () => checkLevels(m ? { spot: m.spot, strikes: m.strikes, landmarks: m.landmarks, range: m.range } : { spot: null, strikes: [] }, levels),
    [m, levels],
  );
  const tol = m?.spot ? defaultTolerancePts(m.spot) : null;
  const mapState = q.isError ? "unavailable" : !m ? "loading" : m.dataState === "no_gex" ? "no_data" : m.dataState === "stale" ? "stale" : m.dataState === "stale_session" || preopenIsLastSession(m.session?.state, m.chainAsOfMs ?? null, Date.now()) ? "last_session" : "ok";

  const add = () => {
    const parsed = parseLevels(draft);
    if (!parsed.length) return;
    setLevels((prev) => Array.from(new Set([...prev, ...parsed])).sort((a, b) => b - a));
    setDraft("");
  };
  const remove = (level: number) => setLevels((prev) => prev.filter((l) => l !== level));
  // Copy for AI: the rows as the card shows them (the level, its tag and its note), nothing worked out again.
  const aiRow = (c: LevelCheck, label = "") => `${fmt(c.level)}${label ? ` ${label}` : ""}: ${TAG[c.tag].text}. ${c.note}${c.insideStraddle === false ? " · outside the straddle range" : ""}`;
  useAiCard(useMemo(() => deskAiCard("desk-chart-levels", q.isError && !m ? "unavailable" : !m ? "loading" : "ok", `${autoChecks.length} board level${autoChecks.length === 1 ? "" : "s"} and ${checks.length} of your own checked against the 0DTE map${tol != null ? `, within ${tol} points` : ""}`, {
    at: m ? etTimeLabel(m.chainAsOfMs ?? m.asOf) : null, states: [mapState !== "ok" ? `0DTE map ${mapState.replace("_", " ")}` : null],
    details: [src.notice, ...autoChecks.map((c) => `Board level ${aiRow(c, autoLabel(c.level))}`), ...checks.map((c) => `Your level ${aiRow(c)}`), "A tag is a fact about mapped open interest near a price, not a forecast."],
  }),
    // Built once per reply, not on every draw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, q.isError, autoChecks, checks, src, auto, tol, mapState]));

  return (
    <Card data-testid="chart-levels-card">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="h-4 w-4 text-amber-400" />
            <CardTitle className="text-sm font-semibold tracking-tight">Chart levels against the chain</CardTitle>
            <span className="font-mono text-[11px] text-muted-foreground">{symbol.replace(/^\$/, "")} · against the 0DTE map{tol != null ? ` · ±${tol} pts` : ""}</span>
          </div>
          <DataStateChip state={mapState} reason={m?.reason ?? null} asOf={m?.chainAsOfMs ?? m?.asOf ?? null} stale={m?.chainStale ?? null} source="0DTE map" testId="chart-levels-state" />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-[11px] text-muted-foreground">
          The board's own price levels (from price bars, not from the option map) are checked against the option chain automatically. Levels you add from your own charts are checked the same way. A tag is a fact about mapped open interest near a price, not a forecast.
        </p>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-[11px] text-muted-foreground">
            add your own levels (comma or space separated)
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="prices from your chart" inputMode="decimal"
              className="min-h-[40px] w-full rounded-md border border-border/60 bg-background px-2 font-mono text-sm" data-testid="chart-levels-input" />
          </label>
          <button type="submit" disabled={!parseLevels(draft).length}
            className="min-h-[40px] rounded-md border border-amber-500/40 bg-amber-500/10 px-3 text-xs font-semibold text-amber-300 disabled:opacity-50" data-testid="chart-levels-add">
            check against chain
          </button>
        </form>
        <div data-testid="chart-levels-auto">
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">From the level board, checked automatically</div>
          {src.notice && (
            <div className={`mb-1 text-[11px] leading-relaxed ${src.state === "ok" ? "text-muted-foreground" : "text-amber-300"}`} data-testid="chart-levels-board-state">{src.notice}</div>
          )}
          {src.levels.length === 0 ? null : autoChecks.length === 0 ? (
            <div className="min-h-[32px] text-[11px] text-muted-foreground" data-testid="chart-levels-auto-empty">
              {!m && q.isError ? "The 0DTE map could not be read (the request failed), so the board's levels are not checked against it."
                : !m ? "Reading the 0DTE map."
                : m.spot == null ? "The map carries no price in this read, so the board's levels are not checked against it."
                : auto.levels.length === 0 ? `None of the board's ${src.levels.length} bar level${src.levels.length === 1 ? "" : "s"} sits within ${(BOARD_LEVEL_REACH * 100).toFixed(0)}% of the price; further out the map carries no strikes to check them against.`
                : "Every board level near the price is already in your own list below."}
            </div>
          ) : (
            <ul className="space-y-1.5" data-testid="chart-levels-auto-list">
              {autoChecks.map((c) => {
                const t = TAG[c.tag];
                return (
                  // Phone: the level and its tag on one line, the note under them at full width (it was a 67 px column between the two). From 640 px, one line.
                  <li key={c.level} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 rounded-md bg-muted/10 px-2 py-1.5 sm:grid-cols-[64px_minmax(0,1fr)_auto]" data-testid={`chart-level-auto-${c.level}`}>
                    <span className="order-1 font-mono text-sm font-semibold tabular-nums">{fmt(c.level)}</span>
                    <span className="order-3 col-span-2 min-w-0 whitespace-normal break-words text-[11px] text-muted-foreground sm:order-2 sm:col-span-1 3xl:max-w-[66ch]">
                      <span className="mr-1 text-foreground">{autoLabel(c.level)}</span>
                      {c.side !== "unknown" && <span className="mr-1 font-mono uppercase">{c.side === "at" ? "ATM" : c.side}</span>}
                      {c.note}{c.insideStraddle === false ? " · outside the straddle range" : ""}
                    </span>
                    <span className={`order-2 whitespace-nowrap rounded border px-1.5 py-px font-mono text-[11px] sm:order-3 ${t.cls}`} title={t.title}>{t.text}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {autoChecks.length > 0 && auto.beyond > 0 && (
            <div className="mt-1 text-[11px] text-muted-foreground 3xl:max-w-[66ch]">{auto.beyond} more board level{auto.beyond === 1 ? "" : "s"} sit further than {(BOARD_LEVEL_REACH * 100).toFixed(0)}% from the price, beyond the strikes the map carries, and are not checked.</div>
          )}
        </div>
        {levels.length === 0 ? (
          <div className="min-h-[32px] text-[11px] text-muted-foreground" data-testid="chart-levels-empty">You have added none of your own. The board's levels above need nothing from you.</div>
        ) : (
          <ul className="space-y-1.5" data-testid="chart-levels-list">
            {checks.map((c) => {
              const t = TAG[c.tag];
              return (
                // Phone: level, tag and the remove button on one line, the note under them at full width. From 640 px, one line.
                <li key={c.level} className="grid grid-cols-[minmax(0,1fr)_auto_44px] items-center gap-x-2 gap-y-1 rounded-md bg-muted/10 px-2 py-1.5 sm:grid-cols-[64px_minmax(0,1fr)_auto_28px]" data-testid={`chart-level-${c.level}`}>
                  <span className="order-1 font-mono text-sm font-semibold tabular-nums">{fmt(c.level)}</span>
                  <span className="order-4 col-span-3 min-w-0 whitespace-normal break-words text-[11px] text-muted-foreground sm:order-2 sm:col-span-1" data-testid={`chart-level-note-${c.level}`}>
                    {c.side !== "unknown" && <span className="mr-1 font-mono uppercase">{c.side === "at" ? "ATM" : c.side}</span>}
                    {c.note}{c.insideStraddle === false ? " · outside the straddle range" : ""}
                  </span>
                  <span className={`order-2 whitespace-nowrap rounded border px-1.5 py-px font-mono text-[10px] sm:order-3 ${t.cls}`} title={t.title} data-testid={`chart-level-tag-${c.level}`}>{t.text}</span>
                  <button type="button" onClick={() => remove(c.level)} aria-label={`remove ${fmt(c.level)}`} className="order-3 flex h-11 w-11 items-center justify-center rounded text-muted-foreground hover:text-rose-300 sm:order-4 sm:h-7 sm:w-7">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
