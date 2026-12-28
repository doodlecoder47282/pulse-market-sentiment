/**
 * DepthSkewFlow.tsx — three synchronized real-time views of the 0DTE chain
 *   1. Depth    — call OI vs put OI per strike (bipolar horizontal DOM)
 *   2. Skew     — call IV and put IV curves across strikes (the smirk/smile)
 *   3. Flow     — live buy vs sell notional per strike, classified by tick rule
 *
 * Data sources:
 *   - /api/heatseeker    → strikes with OI / volume / IV (5s poll)
 *   - /api/odte-tracker  → per-contract rows with classification + notional (4s poll)
 *
 * All three panels share the same strike-axis band around spot (±20 strikes)
 * so a trader's eye can trace a single strike across depth → skew → flow.
 */

import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMemo, useRef, useState } from "react";
import { useHeldWhileHidden, useSeenOnce } from "@/hooks/useOnScreen";
import {
  BarChart,
  Bar,
  Cell,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { Layers, TrendingUpIcon, Waves } from "lucide-react";

import EdgeInfo from "@/components/EdgeInfo";
import AsOfNote from "@/components/AsOfNote";
import CardDetails from "@/components/CardDetails";
import { useAiCard } from "@/components/AiContext";
import { edgeInfoLines } from "@/components/EdgeInfo";
import { dsfAiCard, dsfDetailLines, dsfFacts, flowByStrike, fmtDollars, fmtK, fmtPct } from "@/lib/heatAiCards";
import { etTimeLabel } from "@shared/etTime";
import { livePoll, pacedInterval } from "@/lib/pollInterval";
// ─── Types (mirror server payloads) ─────────────────────────────────────────
interface HeatseekerStrike {
  strike: number;
  distancePct: number;
  netGex: number;
  netDex: number;
  netVanna: number;
  netCharm: number;
  callOI: number;
  putOI: number;
  totalOI: number;
  callVol: number;
  putVol: number;
  totalVol: number;
  callIV: number | null;
  putIV: number | null;
}

interface HeatseekerPayload {
  symbol: string;
  spot: number;
  expiry: string;
  dte: number;
  asOf: number;
  strikes: HeatseekerStrike[];
}

interface TrackerContract {
  key: string;
  strike: number;
  side: "call" | "put";
  notional: number;
  volume: number;
  classification: "buy" | "sell" | "neutral";
  last: number | null;
}

interface TrackerSnapshot {
  spot: number;
  asOf: number;
  contracts: TrackerContract[];
}

type Mode = "depth" | "skew" | "flow";

// Formatters, the figures and the "Copy for AI" card: lib/heatAiCards.ts (shared with the card's unit test).

// ─── Main component ─────────────────────────────────────────────────────────
export default function DepthSkewFlow({ symbol, expiry, parentPolls = false }: {
  symbol?: string;
  expiry?: string | null;
  /** The parent's own query on this same key polls it (Heatseeker): read its answers instead of polling again. */
  parentPolls?: boolean;
} = {}) {
  const [mode, setMode] = useState<Mode>("depth");

  // Follow the parent's ticker/expiry when given (same query key shape as
  // Heatseeker.tsx so the chain is fetched once); default stays the legacy call.
  const heat = useQuery<HeatseekerPayload>({
    queryKey: symbol ? ["/api/heatseeker", symbol, expiry ?? "nearest"] : ["/api/heatseeker"],
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (symbol) qs.set("symbol", symbol);
      if (symbol && expiry) qs.set("expiry", expiry);
      const r = await apiRequest("GET", `/api/heatseeker${qs.toString() ? `?${qs.toString()}` : ""}`);
      return r.json();
    },
    // Inside Heatseeker the tab's own query on this same key already polls every 5 s in the session (parentPolls);
    // a second timer here fetched the map again between its polls, so the tab drew every map twice as often. Then it
    // reads that query's answers. Otherwise (the Regime widget, or a key the tab does not poll) it polls itself.
    refetchInterval: symbol && parentPolls ? false : livePoll(5_000),
    staleTime: 4_000,
  });

  const tracker = useQuery<TrackerSnapshot>({
    queryKey: ["/api/odte-tracker"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/odte-tracker");
      return r.json();
    },
    refetchInterval: livePoll(4_000),
    staleTime: 3_000,
    enabled: mode === "flow",
  });

  // Off screen (useSeenOnce) the card keeps drawing the replies it last showed; on screen, the newest.
  const [cardRef, seen, onScreen] = useSeenOnce<HTMLDivElement>();
  const heatData = useHeldWhileHidden(heat.data, onScreen);
  const trackerData = useHeldWhileHidden(tracker.data, onScreen);

  const spot = heatData?.spot ?? null;
  const strikes = heatData?.strikes ?? [];
  // "0DTE" only when the payload says so; otherwise print the real DTE.
  const dteLabel = heatData?.dte == null ? "" : heatData.dte === 0 ? "0DTE" : `${heatData.dte}DTE`;

  // ─── Depth data: bipolar OI per strike (calls positive, puts negative) ──
  // Open interest is set once a day, so on most polls the bars are what they were: the last array is kept then, and
  // the chart is not drawn again (recharts keys each bar by its position and value, so a redraw with new arrays
  // rebuilt every bar). Only what the chart draws is here: strike, call OI and put OI.
  const depthPrev = useRef<Array<{ strike: number; callOI: number; putOINeg: number; putOI: number }> | null>(null);
  const depthData = useMemo(() => {
    const next = strikes.map((s) => ({
      strike: s.strike,
      callOI: s.callOI,
      putOINeg: -s.putOI,
      putOI: s.putOI,
    }));
    const prev = depthPrev.current;
    if (prev && prev.length === next.length && prev.every((d, i) => d.strike === next[i].strike && d.callOI === next[i].callOI && d.putOI === next[i].putOI)) return prev;
    depthPrev.current = next;
    return next;
  }, [strikes]);

  // ─── Skew data: IV curves across strikes, with ATM reference ────────────
  const skewData = useMemo(() => {
    return strikes
      .filter((s) => s.callIV != null || s.putIV != null)
      .map((s) => ({
        strike: s.strike,
        callIV: s.callIV != null ? s.callIV * 100 : null,
        putIV: s.putIV != null ? s.putIV * 100 : null,
        // "smirk" = put IV minus call IV, the classic skew measure
        smirk:
          s.callIV != null && s.putIV != null
            ? (s.putIV - s.callIV) * 100
            : null,
      }));
  }, [strikes]);

  // ─── Flow data: aggregate tracker contracts by strike ──────────────────
  const flowData = useMemo(() => flowByStrike(trackerData), [trackerData]);

  // ─── Header stat summaries (as drawn: from the replies held for drawing) ──
  const shownFacts = useMemo(() => dsfFacts(heatData, trackerData, heat.isError), [heatData, trackerData, heat.isError]);
  const { totalCallOI, totalPutOI, atmStrike, atmSkew, flowNet } = shownFacts;
  // No heatseeker rows (feed down, 503, empty chain) is "unavailable", never
  // 0 OI / 0.00 PCR. An observed total of 0 call OI also has no PCR (null).
  const heatUnavailable = shownFacts.heatUnavailable;
  const pcrOI = shownFacts.pcrOI;

  // Straight alpha (owner, 2026-12-08): the card shows the mode, its three figures and the chart; the blurbs and
  // the definitions behind the short labels are its Details and go into the tab's "Copy for AI" text.
  const dsfDetails = dsfDetailLines(heatUnavailable);
  // "Copy for AI" from the newest replies, never the held ones: the button is at the top of the tab, where this card is
  // usually off screen (and so drawing a held reply) when it is tapped (review of #370).
  useAiCard(heat.isLoading ? null : dsfAiCard({ heat: heat.data, tracker: tracker.data, heatError: heat.isError, mode, symbol, extraDetails: edgeInfoLines("depth-skew-flow") }));

  // The chart, drawn again only when what it plots changes. With the card off screen (useOnScreen) the data above is
  // held, so nothing here changes and the chart is not drawn again.
  // What the chart in view draws: its own rows, and the price only as the strike nearest it (the dashed "spot" line).
  // A poll that changes neither (the open interest, on the depth view) does not draw the chart again.
  const modeData: Array<{ strike: number }> = mode === "depth" ? depthData : mode === "skew" ? skewData : flowData;
  const refStrike = spot == null || modeData.length === 0 ? null
    : modeData.reduce((near, d) => (Math.abs(d.strike - spot) < Math.abs(near.strike - spot) ? d : near), modeData[0]).strike;
  // Not drawn at all until the card has come near the screen (the box keeps its height: h-80).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const chartArea = useMemo(() => !seen ? <div className="h-80" data-word-budget="data" /> : (
    <div className="h-80" data-word-budget="data">
      {heatUnavailable && mode !== "flow" && (
        <div
          className="flex h-full items-center justify-center rounded-md border border-border/60 bg-muted/10 text-xs text-muted-foreground"
          data-testid="depth-skew-flow-unavailable"
        >
          chain unavailable
        </div>
      )}
      {mode === "depth" && !heatUnavailable && (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={depthData}
            layout="vertical"
            stackOffset="sign"
            margin={{ top: 8, right: 16, left: 8, bottom: 8 }}
          >
            <CartesianGrid
              strokeDasharray="2 4"
              stroke="hsl(var(--border))"
              opacity={0.3}
            />
            <XAxis
              type="number"
              tickFormatter={(v) => fmtK(Math.abs(v))}
              tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }}
            />
            <YAxis
              type="category"
              dataKey="strike"
              tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }}
              width={56}
              reversed
            />
            <Tooltip
              contentStyle={{
                background: "hsl(var(--background))",
                border: "1px solid hsl(var(--border))",
                borderRadius: 8,
                fontSize: 12,
              }}
              formatter={(val: number, name: string) => {
                if (name === "Put OI")
                  return [fmtK(Math.abs(val)), "Put OI"];
                return [fmtK(val), name];
              }}
            />
            <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
            {spot != null && depthData.length > 0 && (
              <ReferenceLine
                y={
                  depthData.reduce((best, d) =>
                    Math.abs(d.strike - spot) < Math.abs(best.strike - spot)
                      ? d
                      : best,
                    depthData[0],
                  ).strike
                }
                stroke="hsl(var(--primary))"
                strokeDasharray="3 3"
                label={{
                  value: "price",
                  position: "right",
                  fill: "hsl(var(--primary))",
                  fontSize: 10,
                }}
              />
            )}
            <Bar
              dataKey="putOINeg"
              name="Put OI"
              fill="hsl(350 82% 60%)"
              stackId="a"
              isAnimationActive={false}
            />
            <Bar
              dataKey="callOI"
              name="Call OI"
              fill="hsl(142 76% 45%)"
              stackId="a"
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      )}

      {mode === "skew" && !heatUnavailable && (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={skewData}
            margin={{ top: 8, right: 16, left: 8, bottom: 8 }}
          >
            <CartesianGrid
              strokeDasharray="2 4"
              stroke="hsl(var(--border))"
              opacity={0.3}
            />
            <XAxis
              dataKey="strike"
              tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }}
            />
            <YAxis
              tickFormatter={(v) => `${v.toFixed(0)}%`}
              tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }}
              width={44}
            />
            <Tooltip
              contentStyle={{
                background: "hsl(var(--background))",
                border: "1px solid hsl(var(--border))",
                borderRadius: 8,
                fontSize: 12,
              }}
              formatter={(v: number) => `${v.toFixed(2)}%`}
            />
            <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
            {spot != null && skewData.length > 0 && (
              <ReferenceLine
                x={
                  skewData.reduce((best, d) =>
                    Math.abs(d.strike - spot) < Math.abs(best.strike - spot)
                      ? d
                      : best,
                    skewData[0],
                  ).strike
                }
                stroke="hsl(var(--primary))"
                strokeDasharray="3 3"
                label={{
                  value: "ATM",
                  position: "top",
                  fill: "hsl(var(--primary))",
                  fontSize: 10,
                }}
              />
            )}
            <Line
              type="monotone"
              dataKey="callIV"
              name="Call IV"
              stroke="hsl(350 82% 60%)"
              strokeWidth={2}
              dot={false}
              connectNulls
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="putIV"
              name="Put IV"
              stroke="hsl(142 76% 45%)"
              strokeWidth={2}
              dot={false}
              connectNulls
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="smirk"
              name="Smirk (P−C)"
              stroke="hsl(45 93% 58%)"
              strokeWidth={1.5}
              strokeDasharray="4 3"
              dot={false}
              connectNulls
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      )}

      {mode === "flow" &&
        (flowData.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            <div className="text-center">
              <Waves className="mx-auto mb-2 h-8 w-8 opacity-40" />
              <p>no classified tick prints yet</p>
            </div>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={flowData}
              stackOffset="sign"
              margin={{ top: 8, right: 16, left: 8, bottom: 8 }}
            >
              <CartesianGrid
                strokeDasharray="2 4"
                stroke="hsl(var(--border))"
                opacity={0.3}
              />
              <XAxis
                dataKey="strike"
                tick={{
                  fill: "hsl(var(--muted-foreground))",
                  fontSize: 10,
                }}
              />
              <YAxis
                tickFormatter={(v) => fmtDollars(Math.abs(v))}
                tick={{
                  fill: "hsl(var(--muted-foreground))",
                  fontSize: 10,
                }}
                width={56}
              />
              <Tooltip
                contentStyle={{
                  background: "hsl(var(--background))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: 8,
                  fontSize: 12,
                }}
                formatter={(val: number, name: string) => {
                  if (name === "At-bid notional")
                    return [fmtDollars(Math.abs(val)), "At-bid notional"];
                  return [fmtDollars(val), name];
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
              {spot != null && flowData.length > 0 && (
                <ReferenceLine
                  x={
                    flowData.reduce((best, d) =>
                      Math.abs(d.strike - spot) <
                      Math.abs(best.strike - spot)
                        ? d
                        : best,
                      flowData[0],
                    ).strike
                  }
                  stroke="hsl(var(--primary))"
                  strokeDasharray="3 3"
                  label={{
                    value: "price",
                    position: "top",
                    fill: "hsl(var(--primary))",
                    fontSize: 10,
                  }}
                />
              )}
              <ReferenceLine y={0} stroke="hsl(var(--border))" />
              <Bar
                dataKey="buyNotional"
                name="At-ask notional"
                fill="hsl(142 76% 45%)"
                stackId="a"
                maxBarSize={32}
                isAnimationActive={false}
              />
              <Bar
                dataKey="sellNotionalNeg"
                name="At-bid notional"
                fill="hsl(350 82% 60%)"
                stackId="a"
                maxBarSize={32}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        ))}
    </div>
  ), [seen, mode, heatUnavailable, modeData, refStrike]);

  if (heat.isLoading) {
    return (
      <Card data-testid="depth-skew-flow-loading">
        <CardHeader>
          <CardTitle className="text-base">Depth · Skew · Flow</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-64 animate-pulse rounded-md bg-muted/30" />
        </CardContent>
      </Card>
    );
  }

  const modeMeta: Record<
    Mode,
    { icon: React.ReactNode; label: string; blurb: string }
  > = {
    depth: {
      icon: <Layers className="h-4 w-4" />,
      label: "Depth",
      blurb: "Open interest by strike — where liquidity lives",
    },
    skew: {
      icon: <TrendingUpIcon className="h-4 w-4" />,
      label: "Skew",
      blurb: "IV smirk across strikes — put vs call volatility pricing",
    },
    flow: {
      icon: <Waves className="h-4 w-4" />,
      label: "Flow",
      blurb: "Live at-ask vs at-bid notional, tick-rule classified",
    },
  };

  return (
    <Card ref={cardRef} data-testid="depth-skew-flow" data-card="heat-depth-skew-flow">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              {modeMeta[mode].icon}
              {mode === "flow" ? "Flow · $SPX 0DTE tracker" : <>{modeMeta[mode].label} · {heatData?.symbol} {dteLabel}</>}
              <EdgeInfo id="depth-skew-flow" />
              <AsOfNote asOf={mode === "flow" ? trackerData?.asOf : heatData?.asOf} />
            </CardTitle>
          </div>

          {/* Mode toggle */}
          <div
            className="inline-flex overflow-hidden rounded-md border border-border/60 bg-muted/20"
            role="tablist"
            data-testid="depth-skew-flow-modes"
          >
            {(["depth", "skew", "flow"] as Mode[]).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                data-testid={`mode-${m}`}
                className={`px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                  mode === m
                    ? "bg-orange-500/20 text-orange-300"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {/* Stat strip — context depending on mode */}
        <div className="mt-3 flex flex-wrap gap-4 text-[11px]">
          {mode === "depth" && (
            <>
              <Stat label="Call OI" value={heatUnavailable ? "unavailable" : fmtK(totalCallOI)} tone={heatUnavailable ? "muted" : "emerald"} />
              <Stat label="Put OI" value={heatUnavailable ? "unavailable" : fmtK(totalPutOI)} tone={heatUnavailable ? "muted" : "rose"} />
              <Stat
                label="PCR (OI)"
                value={pcrOI == null ? "unavailable" : pcrOI.toFixed(2)}
                tone={pcrOI == null ? "muted" : pcrOI > 1.05 ? "rose" : pcrOI < 0.95 ? "emerald" : "muted"}
              />
            </>
          )}
          {mode === "skew" && (
            <>
              <Stat
                label="ATM call IV"
                value={fmtPct(atmStrike?.callIV)}
                tone="rose"
              />
              <Stat
                label="ATM put IV"
                value={fmtPct(atmStrike?.putIV)}
                tone="emerald"
              />
              <Stat
                label="ATM smirk"
                value={atmSkew != null ? `${atmSkew.toFixed(2)}pp` : "—"}
                tone={
                  atmSkew == null
                    ? "muted"
                    : atmSkew > 0.5
                      ? "emerald"
                      : atmSkew < -0.5
                        ? "rose"
                        : "muted"
                }
              />
            </>
          )}
          {mode === "flow" && (
            <>
              <Stat
                label="Net flow"
                value={fmtDollars(flowNet)}
                tone={flowNet > 0 ? "emerald" : flowNet < 0 ? "rose" : "muted"}
              />
              <Stat
                label="Active strikes"
                value={flowData.length.toString()}
                tone="muted"
              />
              <Stat
                label="Poll"
                value={onScreen && tracker.isFetching ? "refreshing…" : `${Math.round(pacedInterval(4_000) / 1000)}s`}
                tone="muted"
              />
            </>
          )}
          <div className="ml-auto font-mono text-[11px] text-muted-foreground">
            Price{" "}
            <span className="text-foreground">
              {spot != null ? spot.toFixed(2) : "—"}
            </span>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        {chartArea}
        <CardDetails id="heat-depth-skew-flow" lines={dsfDetails} className="mt-3" />
      </CardContent>
    </Card>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "emerald" | "rose" | "muted";
}) {
  const cls =
    tone === "emerald"
      ? "text-emerald-400"
      : tone === "rose"
        ? "text-rose-400"
        : "text-foreground";
  return (
    <div className="flex flex-col">
      <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <span className={`font-mono text-sm font-semibold tabular-nums ${cls}`}>
        {value}
      </span>
    </div>
  );
}
