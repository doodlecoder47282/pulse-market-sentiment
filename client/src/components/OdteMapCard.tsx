// client/src/components/OdteMapCard.tsx
//
// The 0DTE map on the Trade Desk: gap, straddle range, the strikes that
// matter in $ per 1% or per point, the long-gamma band, ladders, zones
// (personal edition only, decided by the server) and the settle ledger's
// running counts. The text block is the same plan as a paste-able note.
// Composition is shared/odteMap.ts, served by /api/odte/map.

import LevelSetChip from "@/components/levels/LevelSetChip";
import { plainLevelName } from "@shared/plainLevelName";
import { etTimeLabel } from "@shared/etTime";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useAiCard } from "@/components/AiContext";
import { useOdteMapRead } from "@/components/tradedesk/deskData";
import { deskAiCard } from "@/lib/deskStack";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import UnavailablePanel from "@/components/UnavailablePanel";
import { Map as MapIcon, Copy, Check, AlertTriangle, ChevronRight } from "lucide-react";
import { parseUnavailableError } from "@shared/unavailable";
import { renderOdteMapText, fmtMoney, type OdteMap, type MapStrike } from "@shared/odteMap";
import type { SettleTally } from "@shared/odteSettle";
import GammaBasisStamp from "@/components/GammaBasisStamp";
import LevelScopeNote from "@/components/LevelScopeNote";

type MapResp = OdteMap & { ledger: { kept: boolean; why: string }; forwardAsOf: string; source: string };
interface LedgerResp {
  symbol: string;
  tally: SettleTally;
  recent: Array<{ dateEt: string; settle: number; lesson: string; pin: number | null; range: [number | null, number | null] | null }>;
  edition: string;
  note: string;
}

const lvl = (n: number | null | undefined) => (n == null ? "n/a" : Math.round(n).toLocaleString("en-US"));
const LABEL_CLS: Record<string, string> = {
  pin: "bg-emerald-500/20 text-emerald-300",
  "wall above": "bg-emerald-500/15 text-emerald-300",
  "magnet below": "bg-emerald-500/15 text-emerald-300",
  shelf: "bg-emerald-500/10 text-emerald-200/80",
  "pocket above": "bg-rose-500/20 text-rose-300",
  "pocket below": "bg-rose-500/20 text-rose-300",
  pocket: "bg-rose-500/10 text-rose-200/80",
};

export default function OdteMapCard({ symbol = "$SPX" }: { symbol?: string }) {
  const [units, setUnits] = useState<"pct" | "pt">("pct");
  const [copied, setCopied] = useState<"no" | "yes" | "unavailable">("no");
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);
  // The map's one read (tradedesk/deskData.tsx), shared with Into the close and the chart-levels card: one poll.
  const q = useOdteMapRead<MapResp>(symbol);
  const ledger = useQuery<LedgerResp>({
    queryKey: ["/api/odte/map/ledger", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/odte/map/ledger?symbol=${encodeURIComponent(symbol)}`)).json(),
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
    retry: false,
  });
  const m = q.data;
  const text = useMemo(() => (m ? renderOdteMapText(m, units) : ""), [m, units]);
  const shown = useMemo(() => {
    if (!m) return [] as MapStrike[];
    const keep = new Set<number>(m.strikes.filter((r) => r.label).map((r) => r.strike));
    for (const r of [...m.strikes].sort((a, b) => b.share - a.share)) { if (keep.size >= 14) break; keep.add(r.strike); }
    return m.strikes.filter((r) => keep.has(r.strike));
  }, [m]);
  // Copy for AI: the plan as the card's own text block (shared/odteMap.ts renderOdteMapText), line for line.
  useAiCard(useMemo(() => deskAiCard("desk-odte-map", q.isError && !m ? "unavailable" : !m ? "loading" : "ok", m ? `${m.symbol.replace(/^\$/, "")} ${m.expiry}, spot ${lvl(m.spot)}, ${m.session.state}` : null, {
    at: m ? etTimeLabel(m.chainAsOfMs ?? m.asOf) : null,
    states: [m && m.dataState !== "ok" ? plainLevelName(m.reason) : null, m && q.isError ? "the refresh failed; showing the last map" : null],
    details: text ? text.split("\n") : [],
  }),
    // Built once per reply, not on every draw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, text, q.isError]));
  const maxAbs = useMemo(() => shown.reduce((a, r) => Math.max(a, Math.abs(units === "pct" ? r.gexPct : r.gexPt)), 0), [shown, units]);

  async function copy() {
    if (copyTimer.current) clearTimeout(copyTimer.current);
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      // No clipboard (the iOS app over plain http): say so; the text block below is selectable.
      setCopied("unavailable");
    }
    copyTimer.current = setTimeout(() => setCopied("no"), 2500);
  }
  const stale = !!m && q.isError;
  const priced = !!m && m.dataState !== "no_gex";
  const frac = (t: { yes: number; of: number }) => (t.of > 0 ? `${t.yes}/${t.of}` : "n/a");
  const bandLine = (b: MapResp["band"]) => {
    if (b.low == null && b.high == null) return "";
    if (b.atSpot === "long") return ` · long-gamma band ${b.low == null ? "<-5%" : lvl(b.low)}–${b.high == null ? ">+5%" : lvl(b.high)}`;
    return ` · gamma turns positive ${[b.low != null ? `below ${lvl(b.low)}` : null, b.high != null ? `above ${lvl(b.high)}` : null].filter(Boolean).join(" and ")}`;
  };

  return (
    <Card data-testid="odte-map-card">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <MapIcon className="h-4 w-4 text-amber-400" />
            <CardTitle className="text-sm font-semibold tracking-tight">0DTE map</CardTitle>
            {m && <span className="font-mono text-[11px] text-muted-foreground">{m.symbol.replace(/^\$/, "")} · {m.expiry} · spot {lvl(m.spot)} · {m.session.state}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {(["pct", "pt"] as const).map((u) => (
              <button key={u} onClick={() => setUnits(u)} data-testid={`odte-map-units-${u}`}
                className={`min-h-[44px] rounded border px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider sm:min-h-0 ${units === u ? "border-amber-500/40 bg-amber-500/20 text-amber-300" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                title={u === "pct" ? "$ change in dealer delta notional per 1% move" : "$ per 1 index point = per 1% / (S / 100)"}>
                {u === "pct" ? "$ / 1%" : "$ / pt"}
              </button>
            ))}
            <button onClick={copy} disabled={!m || stale} className="ml-1 flex min-h-[44px] items-center gap-1 rounded border border-border/60 px-2 py-0.5 text-[11px] sm:min-h-0 text-muted-foreground hover:text-foreground disabled:opacity-50" data-testid="odte-map-copy" title="copy the plan as text">
              {copied === "yes" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copied === "yes" ? "copied" : copied === "unavailable" ? "no clipboard: select the text below" : "copy"}
            </button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {q.isLoading && <div className="min-h-[220px] text-[11px] text-muted-foreground">composing the map…</div>}
        {q.isError && !m && (
          <div className="min-h-[220px]">
            <UnavailablePanel title="0DTE map" error={q.error} testId="odte-map-unavailable" compact />
          </div>
        )}
        {q.isError && m && (
          <UnavailablePanel title="0DTE map" error={q.error} testId="odte-map-unavailable" compact />
        )}
        {stale && m && (
          <div className="text-[11px] text-amber-300" data-testid="odte-map-stale">
            showing the last map, chain from {etTimeLabel(m.chainAsOfMs ?? m.asOf)}; the refresh failed
          </div>
        )}
        {m && (
          <>
            <GammaBasisStamp oiBasis={m.oiBasis ?? null} weighting={m.weighting ?? null} testId="odte-map-gamma-basis" />
            <div data-testid="odte-map-set"><LevelSetChip set="session" takenAtMs={m.chainAsOfMs ?? null} replyAtMs={Date.parse(m.asOf) || null} state={m.dataState === "stale" || stale ? "stale" : m.dataState === "stale_session" ? "last_session" : "ok"} expiry={m.expiry} testId="odte-map-set-chip" /></div>
            <LevelScopeNote panel="odteMap" />
            {m.dataState !== "ok" && (
              <div className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-[11px] text-amber-300" data-testid="odte-map-state">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {plainLevelName(m.reason)}
              </div>
            )}
            <div className="grid grid-cols-1 gap-x-4 gap-y-1 font-mono text-[11px] sm:grid-cols-3">
              <div><span className="text-muted-foreground">gap </span>{m.gap.points != null ? `${m.gap.read} ${m.gap.points >= 0 ? "+" : ""}${m.gap.points.toFixed(1)} (open ${lvl(m.gap.open)} vs ${lvl(m.gap.priorClose)})` : "open or prior close not available"}</div>
              <div><span className="text-muted-foreground">priced move (at-the-money call plus put) </span>{m.range.straddle != null ? `${m.range.straddle.toFixed(1)} → ${lvl(m.range.low)}–${lvl(m.range.high)}` : "n/a"}{m.range.sigma != null ? <span className="text-muted-foreground"> · one typical move to the close {lvl(m.range.sigmaLow)}–{lvl(m.range.sigmaHigh)}</span> : null}</div>
              <div><span className="text-muted-foreground">at this price </span><span className={m.band.atSpot === "long" ? "text-emerald-300" : m.band.atSpot === "short" ? "text-rose-300" : ""}>{m.band.atSpot === "long" ? "calmer side (hedging leans against moves)" : m.band.atSpot === "short" ? "bigger-swing side (hedging leans with moves)" : "side not determined"}</span>{bandLine(m.band)}{m.landmarks.flip != null ? ` · turning point ${lvl(m.landmarks.flip)}` : ""}</div>
            </div>

            {priced && shown.length > 0 && (
              <div className="space-y-0.5" data-testid="odte-map-strikes">
                {shown.map((r) => {
                  const v = units === "pct" ? r.gexPct : r.gexPt;
                  const w = maxAbs > 0 ? Math.max(2, (Math.abs(v) / maxAbs) * 100) : 0;
                  return (
                    <div key={r.strike} className="grid grid-cols-[52px_1fr_64px_90px] items-center gap-1.5 font-mono text-[11px]" data-testid={`odte-map-row-${r.strike}`}>
                      {/* The strike at the price: a dot and full weight (the contract chip's at-price mark), never the put colour. */}
                      <span className={`inline-flex items-center gap-1 tabular-nums ${r.side === "at" ? "font-semibold text-foreground" : ""}`} data-at-price={r.side === "at" ? "1" : undefined} title={r.side === "at" ? "at the price" : undefined}>{r.side === "at" && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-foreground/75" aria-hidden="true" />}{lvl(r.strike)}</span>
                      <div className="h-2.5 rounded-sm bg-muted/30">
                        <div className={`h-full rounded-sm ${v >= 0 ? "bg-emerald-500/60" : "bg-rose-500/60"}`} style={{ width: `${w}%` }} />
                      </div>
                      <span className={`text-right tabular-nums ${v >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{fmtMoney(v)}</span>
                      <span>{r.label ? <span className={`rounded px-1 py-px text-[11px] ${LABEL_CLS[r.label] ?? ""}`}>{r.label}</span> : null}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {priced && (m.ladders.above.length > 0 || m.ladders.below.length > 0) && (
              <div className="grid grid-cols-1 gap-2 text-[11px] md:grid-cols-2" data-testid="odte-map-ladders">
                {(["above", "below"] as const).map((side) => (
                  <div key={side}><span className="text-muted-foreground">{side}: </span>{m.ladders[side].map((x, i) => {
                    const g = units === "pct" ? x.gexPct : x.gexPt;
                    return <span key={i}><span className="font-mono">{lvl(x.level)}</span> <span className="text-muted-foreground">{plainLevelName(x.what)}{g != null ? ` ${fmtMoney(g)}` : ""}</span>{i < m.ladders[side].length - 1 ? " → " : ""}</span>;
                  })}</div>
                ))}
              </div>
            )}

            {m.zones && m.zones.length > 0 && (
              <div className="space-y-1 rounded-md border border-border/40 bg-muted/20 p-2 text-[11px]" data-testid="odte-map-zones">
                {m.zones.map((z) => (
                  <div key={z.kind} className="flex flex-wrap items-baseline gap-x-2">
                    <span className={`font-mono font-semibold ${z.kind === "dip" ? "text-emerald-300" : z.kind === "fade" ? "text-rose-300" : "text-amber-300"}`}>{z.kind === "no-trade" ? "no-trade pocket" : `${z.kind} zone`}</span>
                    <span className="font-mono">{lvl(z.low)}–{lvl(z.high)}{z.invalidation != null ? ` · premise fails under ${lvl(z.invalidation)}` : ""}</span>
                    <span className="text-muted-foreground">{z.basis}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Straight alpha (R-X3): the settle record, the units and the zones' note are one tap away, word for word; how many
                days the record holds stays on the closed line. */}
            <details className="text-[11px]" data-testid="odte-map-record">
              <summary className="flex min-h-[44px] cursor-pointer select-none list-none items-center gap-1.5 text-muted-foreground lg:min-h-0"><ChevronRight className="h-3 w-3" /> settle record{ledger.data ? ` · ${ledger.data.tally.days} ${ledger.data.tally.days === 1 ? "day" : "days"}` : ledger.isError ? " · not read" : ""}, units and notes</summary>
              <div className="mt-1 space-y-2">
                {priced && shown.length > 0 && <div className="text-muted-foreground 3xl:max-w-[66ch]">{units === "pct" ? "$ per 1% move" : "$ per index point"}, dealer-signed, OI + ¼ today's volume · {m.strikes.length} strikes within 2% in the data, labelled and largest shown</div>}
                <div className="text-muted-foreground" data-testid="odte-map-zones-note">{m.zonesNote}</div>
              {ledger.isError && (
                <div className="text-[11px] text-muted-foreground" data-testid="odte-map-ledger-unavailable">settle ledger not available: {parseUnavailableError(ledger.error)?.reason ?? "request failed"}</div>
              )}
              {ledger.data && (
                <div className="rounded-md border border-border/40 p-2 text-[11px]" data-testid="odte-map-ledger">
                  {/* The record is for the measure in use; days on the earlier measure are counted apart, never added in. */}
                  {(ledger.data as any).earlierMeasure && (
                    <div className="mb-1 text-muted-foreground" data-testid="odte-map-ledger-earlier">
                      This record counts days since the levels moved to open interest alone (2026-11-30). {(ledger.data as any).earlierMeasure.days} earlier days used {(ledger.data as any).earlierMeasure.measure} and are kept apart.
                    </div>
                  )}
                  {ledger.data.tally.days === 0 ? (
                    <div><span className="font-semibold uppercase tracking-wider text-muted-foreground">settle ledger</span> <span className="text-muted-foreground">{ledger.data.edition === "demo" ? ledger.data.note : "no settled days yet; the first settle is recorded after 16:06 ET on a session day with a morning map"}</span></div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-semibold uppercase tracking-wider text-muted-foreground">settle ledger</span>
                        <span>settle inside straddle range <span className="font-mono">{frac(ledger.data.tally.settleInStraddle)}</span></span>
                        <span>session inside <span className="font-mono">{frac(ledger.data.tally.sessionInStraddle)}</span></span>
                        <span>band held <span className="font-mono">{frac(ledger.data.tally.bandHeld)}</span></span>
                        <span>median |settle − pin| <span className="font-mono">{ledger.data.tally.medianAbsPinDistance != null ? `${ledger.data.tally.medianAbsPinDistance.toFixed(0)} pts` : "n/a"}</span></span>
                        {ledger.data.tally.dipTouchedAndHeld.of > 0 && <span>dip zone touched and held <span className="font-mono">{frac(ledger.data.tally.dipTouchedAndHeld)}</span></span>}
                        {ledger.data.tally.fadeTouchedAndHeld.of > 0 && <span>fade zone touched and held <span className="font-mono">{frac(ledger.data.tally.fadeTouchedAndHeld)}</span></span>}
                      </div>
                      <div className="mt-1 text-muted-foreground">{plainLevelName(ledger.data.tally.note)}. {plainLevelName(ledger.data.note)}.</div>
                    </>
                  )}
                  {ledger.data.recent.length > 0 && (
                    <ul className="mt-1 space-y-0.5">
                      {ledger.data.recent.slice(0, 5).map((r) => <li key={r.dateEt} className="text-muted-foreground"><span className="font-mono text-foreground">{r.dateEt}</span> · {r.lesson}</li>)}
                    </ul>
                  )}
                </div>
              )}
              </div>
            </details>
            <details className="text-[11px]">
              <summary className="flex min-h-[44px] cursor-pointer select-none list-none items-center gap-1.5 text-muted-foreground lg:min-h-0"><ChevronRight className="h-3 w-3" /> plan as text</summary>
              <pre className="hscroll-contain mt-1 whitespace-pre rounded-md bg-muted/30 p-2 font-mono text-[11px] leading-snug" data-testid="odte-map-text">{text}</pre>
            </details>
            <details className="text-[11px]">
              <summary className="flex min-h-[44px] cursor-pointer select-none list-none items-center gap-1.5 text-muted-foreground lg:min-h-0"><ChevronRight className="h-3 w-3" /> method</summary>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">{m.method.map((x, i) => <li key={i}>{x}</li>)}</ul>
              <div className="mt-1 text-muted-foreground">ledger: {m.ledger.why} · source {m.source}</div>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
}
