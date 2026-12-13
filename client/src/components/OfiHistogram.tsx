// OfiHistogram.tsx
// 1-min signed tick volume bars + session-cumulative line. Tick rule on SPY
// 1-minute closes (whole bar volume signed by close-to-close change); not
// Lee-Ready and not order-book OFI. File/endpoint names are historical.
// Compact sub-panel for Chart + Trade Desk (SPX feed).
//
// Rules:
//  - emerald bar = buy-side (signedVolume > 0)
//  - rose bar    = sell-side (signedVolume < 0)
//  - cyan line   = session-cumulative signed tick volume (right axis)
//  - badges show 15m/5m slope + acceleration regime
// Data states (server/ofiPayload.ts): "unavailable" (bars could not be
// fetched, or every bar arrived without volume) and request failures render
// an explicit chip with the reason, never "no prints" or an empty chart.
// "partial" draws bars without volume as gaps (null), not zero-height bars,
// and the trend/acceleration badges are withheld while any bar in the 15-bar
// slope window is missing volume (the 15m sum would be incomplete).
// Fewer than 5 bars: a one-line "warming up" note, not silence.
// Straight alpha (owner, 2026-12-08): the card shows the read (trend or why it is withheld), the state chip, the read
// time and the chart; the method note, the cumulative line's gap note and the field manual are in its one closed
// Details, word for word, and in the "Copy for AI" text of the tab it sits on (Regime, Chart, Trade Desk).

import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { SIGNED_TICK_VOLUME_NOTE } from "@shared/flowLabels";
import {
  Bar, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell,
} from "recharts";
import { TrendingUp, TrendingDown, Activity } from "lucide-react";
import DataStateChip, { dataStateChipView } from "@/components/DataStateChip";
import CardDetails from "@/components/CardDetails";
import { edgeInfoLines } from "@/components/EdgeInfo";
import { readAtChip, readAtText } from "@shared/signalsCompact";
import { ofiLineChip } from "@shared/regimeCompact";
import { ageFromAsOf, effectiveDataState } from "@shared/dataState";
import type { ReactNode } from "react";

type OfiBar = {
  ts: number;
  /** null = the minute candle had no volume (a gap, not zero flow). */
  signedVolume: number | null;
  /** null from the first bar without volume onward (unknown, not zero). */
  cumulative: number | null;
  volumeMissing?: boolean;
};

type OfiResponse = {
  bars: OfiBar[];
  cumulativeNow: number | null;
  cumulativeNote?: string | null;
  slope15m: number;
  slope5m: number;
  trend: "BULLISH" | "BEARISH" | "NEUTRAL";
  acceleration: "ACCELERATING" | "DECELERATING" | "FLAT";
  dataState?: "ok" | "partial" | "unavailable";
  dataStateReason?: string | null;
  volumeMissingBars?: number;
  totalBars?: number;
  trendWindowMissingBars?: number;
  trendComplete?: boolean;
  asOfMs?: number | null;
  /** Regular session open at capture; when false the tape is the settled last-session copy. */
  sessionOpen?: boolean;
  lastSession?: boolean;
  capturedAt: number;
  /** Signing method (server/ofiPayload.ts ofiMethodLabel); label follows it. */
  method?: "tick-rule-1m" | "lee-ready-l1" | "hybrid-l1";
  methodLabel?: string;
  methodNote?: string;
};

// Last minute bar older than 5 minutes = stale (server/ofiPayload.ts OFI_MAX_AGE_MS).
const OFI_MAX_AGE_MS = 5 * 60_000;
const MIN_BARS = 5;

function fmtVol(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(1) + "M";
  if (a >= 1e3) return (v / 1e3).toFixed(0) + "K";
  return v.toFixed(0);
}

function fmtTime(ts: number): string {
  return new Date(ts).toLocaleTimeString("en-US", {
    hour: "numeric", minute: "2-digit", timeZone: "America/New_York",
  });
}

const TITLE = "Signed tick volume · 1m (SPY proxy)";

// As a card of its own (the Regime widget stack: glass card rim) or as a panel inside another tab's section (Chart,
// Trade Desk: the quiet fill it always had, so the section's other loose blocks keep their plates; index.css).
const CARD = "bc-glass-card rounded-xl border border-card-border p-2.5";
const PANEL = "rounded-md border border-border/60 bg-card/40 p-2.5";

function StatusLine({ chip, note, state, readAt, glass }: { chip: ReactNode; note: string; state: string; readAt?: string | null; glass: boolean }) {
  return (
    <div className={glass ? CARD : PANEL} data-testid="ofi-histogram" data-card="order-flow">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`${glass ? "bc-rg-head " : ""}text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground`} title={SIGNED_TICK_VOLUME_NOTE}>
          {TITLE}
        </span>
        {chip}
        <span className="ml-auto font-mono text-[11px] text-muted-foreground">{note}</span>
      </div>
      <CardDetails id="order-flow" className="mt-1.5" lines={[SIGNED_TICK_VOLUME_NOTE, ...edgeInfoLines("order-flow")]} ai={{
        title: "Signed tick volume (order flow)", order: 50, read: `${TITLE}: ${note}`, readAt: readAt ?? null, states: [state],
      }} />
    </div>
  );
}

export default function OfiHistogram({ compact = false, glass = false }: { compact?: boolean; /** A card of its own (the Regime widget stack). */ glass?: boolean } = {}) {
  const { data, isLoading, isError, error } = useQuery<OfiResponse>({
    queryKey: ["/api/ofi"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/ofi");
      return r.json();
    },
    refetchInterval: 30_000,
    staleTime: 25_000,
  });

  if (isLoading) return null;
  if (isError || !data) {
    const msg = (error as any)?.message ?? "no response";
    return <StatusLine chip={<DataStateChip state="failed" reason={msg} />} note="request failed; nothing shown in place of flow" state="request failed" glass={glass} />;
  }

  const state = data.dataState ?? "unavailable";
  if (state === "unavailable") {
    return (
      <StatusLine
        chip={<DataStateChip state="unavailable" reason={data.dataStateReason} asOf={data.asOfMs ?? null} source="Schwab" />}
        note={data.dataStateReason ?? "signed volume unavailable"}
        state="unavailable"
        glass={glass}
        readAt={readAtText(data.asOfMs ?? null)}
      />
    );
  }
  if (data.bars.length < MIN_BARS) {
    return (
      <StatusLine
        chip={<DataStateChip state={state} reason={data.dataStateReason} asOf={data.asOfMs ?? null} maxAgeMs={OFI_MAX_AGE_MS} source="Schwab" />}
        note={`warming up: ${data.bars.length} of ${MIN_BARS} minute bars`}
        state={`warming up (${state})`}
        glass={glass}
        readAt={readAtText(data.asOfMs ?? null)}
      />
    );
  }

  // Observed zero: every bar has real volume and nets to zero signed flow.
  // That is a reading, not a dead feed, and is labelled as such.
  const observedZero = data.bars.every(b => !b.volumeMissing && b.signedVolume === 0) && data.cumulativeNow === 0;
  // A stale tape (last bar past the max age IN THE SESSION) never carries a trend
  // badge; after the close the tape is the last-session copy: not stale, and the
  // trend of a finished session is shown as that, not as a current trend.
  const closed = data.lastSession === true;
  const tapeStale = !closed && effectiveDataState(state, ageFromAsOf(data.asOfMs ?? null, Date.now()), OFI_MAX_AGE_MS) === "stale";
  const trendComplete = data.trendComplete === true && !observedZero && !tapeStale && !closed;
  const missingInWindow = data.trendWindowMissingBars ?? 0;
  const trendColor =
    data.trend === "BULLISH" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
    : data.trend === "BEARISH" ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
    : "border-border/40 text-muted-foreground";

  // "ACCELERATING" compares the 5m sum with a third of the 15m sum, so with a
  // NEUTRAL trend (15m sum near zero) it fires on noise. Only show it when the
  // trend has a sign and the 15m sum clears a small absolute floor (shares).
  const ACCEL_FLOOR_SHARES = 10_000;
  const accelShown: "ACCELERATING" | "DECELERATING" | "steady" =
    data.trend !== "NEUTRAL" && Math.abs(data.slope15m) > ACCEL_FLOOR_SHARES ? data.acceleration === "FLAT" ? "steady" : data.acceleration : "steady";
  const accelColor =
    accelShown === "ACCELERATING" ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-300"
    : accelShown === "DECELERATING" ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
    : "border-border/40 text-muted-foreground";

  const TrendIcon = data.trend === "BULLISH" ? TrendingUp
    : data.trend === "BEARISH" ? TrendingDown
    : Activity;

  // Recharts data
  const chartData = data.bars.map(b => ({
    time: fmtTime(b.ts),
    signed: b.signedVolume,
    cum: b.cumulative,
  }));

  const height = compact ? 100 : 140;

  // ── read time, chips and the moved text ──
  const now = Date.now();
  const readChip = readAtChip(data.asOfMs ?? null, now);
  const readText = readAtText(data.asOfMs ?? null, now);
  const lineChip = ofiLineChip(data.cumulativeNote);
  const chipText = dataStateChipView({ state: observedZero ? "observed_zero" : state, reason: data.dataStateReason, maxAgeMs: closed ? null : OFI_MAX_AGE_MS, lastSession: closed }, now).text;
  const readLine = trendComplete
    ? `${data.trend} · ${accelShown} · 15m ${fmtVol(data.slope15m)} · 5m ${fmtVol(data.slope5m)}`
    : closed
      ? `last session's tape: closed ${data.trend.toLowerCase()} (15m ${fmtVol(data.slope15m)})`
      : tapeStale
        ? "trend withheld: tape stale"
        : observedZero
          ? "no trend: signed volume nets to 0"
          : missingInWindow > 0
            ? `trend withheld: ${missingInWindow} of last 15 bars missing volume`
            : `trend after 15 bars (${data.bars.length} so far)`;
  const details = [
    data.methodNote ?? SIGNED_TICK_VOLUME_NOTE,
    data.cumulativeNote ? `cyan line stops at the first bar without volume: ${data.cumulativeNote}` : null,
    data.dataStateReason ? `Data state: ${data.dataStateReason}` : null,
    ...edgeInfoLines("order-flow"),
  ];

  return (
    <div className={glass ? CARD : PANEL} data-testid="ofi-histogram" data-card="order-flow">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className={`${glass ? "bc-rg-head " : ""}text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground`} data-testid="ofi-method-label">
          {data.methodLabel ?? "Signed tick volume · 1m (SPY proxy)"}
        </span>
        <DataStateChip
          state={observedZero ? "observed_zero" : state}
          reason={data.dataStateReason}
          asOf={data.asOfMs ?? null}
          maxAgeMs={closed ? null : OFI_MAX_AGE_MS}
          lastSession={closed}
          source="Schwab"
        />
        {readChip && <span className="text-[11px] text-muted-foreground tabular-nums" data-testid="ofi-read-at">{readChip}</span>}
        {lineChip && <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300" data-testid="ofi-line-gap">{lineChip}</span>}
        {trendComplete ? (
          <>
            <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] font-mono uppercase tracking-wider ${trendColor}`}>
              <TrendIcon className="h-2.5 w-2.5" /> {data.trend}
            </span>
            <span className={`rounded-full border px-1.5 py-0.5 text-[11px] font-mono uppercase tracking-wider ${accelColor}`} data-testid="ofi-acceleration">
              {accelShown}
            </span>
            <span className="ml-auto font-mono text-[11px] tabular-nums text-muted-foreground">
              15m {fmtVol(data.slope15m)} · 5m {fmtVol(data.slope5m)}
            </span>
          </>
        ) : (
          <span className="ml-auto font-mono text-[11px] tabular-nums text-muted-foreground" data-testid="ofi-trend-withheld">
            {readLine}
          </span>
        )}
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={chartData} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
          <XAxis dataKey="time" hide />
          <YAxis yAxisId="bar" tick={{ fontSize: 10 }} tickFormatter={fmtVol} width={42} />
          <YAxis yAxisId="line" orientation="right" tick={{ fontSize: 10 }} tickFormatter={fmtVol} width={42} />
          <ReferenceLine yAxisId="bar" y={0} stroke="rgba(255,255,255,0.2)" />
          <Tooltip
            contentStyle={{ background: "rgba(15,15,20,0.95)", border: "1px solid #333", fontSize: 10 }}
            formatter={(value: any, name: string) => {
              if (name === "signed") return value == null ? ["no volume (gap)", "signed tick vol"] : [fmtVol(value), "signed tick vol"];
              if (name === "cum") return value == null ? ["unknown (after a bar without volume)", "cumulative"] : [fmtVol(value), "cumulative"];
              return [value, name];
            }}
          />
          <Bar yAxisId="bar" dataKey="signed" isAnimationActive={false}>
            {chartData.map((d, i) => (
              <Cell key={i} fill={d.signed == null ? "transparent" : d.signed >= 0 ? "rgba(16,185,129,0.7)" : "rgba(244,63,94,0.7)"} />
            ))}
          </Bar>
          <Line
            yAxisId="line"
            type="monotone"
            dataKey="cum"
            stroke="rgba(34,211,238,0.85)"
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
      <CardDetails id="order-flow" className="mt-1.5" lines={[details[0]]} aiExtra={details.slice(1).filter((x): x is string => !!x)} ai={{
        title: "Signed tick volume (order flow)", order: 50, read: readLine, readAt: readText,
        states: [chipText, lineChip].filter((x): x is string => !!x),
        figures: [
          ...(data.cumulativeNow != null ? [{ label: "session cumulative", value: fmtVol(data.cumulativeNow) }] : []),
          { label: "15-minute sum", value: fmtVol(data.slope15m) }, { label: "5-minute sum", value: fmtVol(data.slope5m) },
        ],
      }}>
        {data.cumulativeNote ? (
          <div className="font-mono text-[11px] text-amber-300/80" data-testid="ofi-cumulative-note">
            cyan line stops at the first bar without volume: {data.cumulativeNote}
          </div>
        ) : null}
        <ul className="space-y-1">
          {details.slice(2).filter((x): x is string => !!x).map((l, i) => <li key={i} className="break-words">{l}</li>)}
        </ul>
      </CardDetails>
    </div>
  );
}
