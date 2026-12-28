// GammaContextBanner.tsx
// Engine-agnostic GEX context strip that renders above the chart on every engine
// (SVG, Lightweight, and TradingView). Shows each level's price, distance from
// spot, and a tiny positional bar so traders can see where price sits between
// the walls without depending on engine-specific overlays.
//
// Critical for the TradingView engine, where our custom gamma overlay is
// stripped away. This component preserves the GEX context regardless of engine.

import { flipNear } from "@shared/flipNear";
import { asOfToMs } from "@shared/asOfTime";
import { sessionBanner } from "@shared/bookLines";
import type { LevelBook } from "@shared/levelBook";
import { Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import LevelSetChip from "@/components/levels/LevelSetChip";
import { useMorningRecord } from "@/components/useMorningRecord";
import { pricingInputsLine } from "@shared/pricingInputs";
import { chartRegimeLabel, chartRegimeNote, CHART_LEVEL_WORDS, maxPainCounts, maxPainName, maxPainShort, type MaxPainScope, CHART_LEVELS_CONVENTION, gammaSizeNote, EXPIRY_PAIN_NOTE } from "@shared/chartBannerWords";

export type GammaLevels = {
  /** null when the chain had no positive (negative) strike: the pill is not shown. */
  callWall: number | null;
  callWallGex?: number;
  putWall: number | null;
  putWallGex?: number;
  zeroGamma: number | null;
  maxPain?: number | null;
  maxPainScope?: MaxPainScope;
  maxPainExpiry?: string | null;
  /** "neutral": net gamma inside the server's materiality band; "unknown": the chain could not give a sign. */
  regime: "positive" | "negative" | "neutral" | "unknown";
  totalGex?: number;
};

type Props = {
  spot: number | null | undefined;
  levels: GammaLevels | null | undefined;
  symbol: string;
  supported: boolean;
  /** Why no levels are drawn, from the server or the chart's own underlying check. */
  unsupportedReason?: string | null;
  /** Epoch seconds (older payloads: ISO string or ms); unreadable stamps are not shown. */
  asOf?: number | string | null;
  timeframe: string;
  engine: "svg" | "lightweight" | "tv";
};

function fmtDist(spot: number, level: number) {
  const diff = level - spot;
  const pct = (diff / spot) * 100;
  const sign = diff > 0 ? "+" : "";
  return `${sign}${diff.toFixed(2)} · ${sign}${pct.toFixed(2)}%`;
}

function LevelPill({
  id,
  label,
  value,
  color,
  spot,
  hint,
  pair = false,
}: {
  /** Stable test id, independent of the wording. */
  id: string;
  label: string;
  value: number | null | undefined;
  color: string;
  spot: number;
  hint?: string;
  /** Two to a row on a phone: the distance goes under the price where both do not fit. */
  pair?: boolean;
}) {
  if (value == null) return null;
  const above = value > spot;
  return (
    <div
      className="flex min-w-[120px] flex-col gap-0.5 rounded-md border border-border/40 bg-background/40 px-2 py-1.5"
      data-testid={`gamma-pill-${id}`}
    >
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className={`h-1.5 w-1.5 rounded-sm ${color}`} />
        <span className="font-semibold text-foreground/80">{label}</span>
        {hint && <span className="text-muted-foreground">· {hint}</span>}
      </div>
      <div className={`flex items-baseline gap-1.5 ${pair ? "max-sm:flex-wrap max-sm:gap-y-0" : ""}`}>
        <span className="font-mono text-sm font-semibold tabular-nums">
          {value.toFixed(2)}
        </span>
        <span
          className={`font-mono text-[11px] tabular-nums ${
            above ? "text-emerald-400" : "text-rose-400"
          }`}
        >
          {fmtDist(spot, value)}
        </span>
      </div>
    </div>
  );
}

export default function GammaContextBanner({
  spot,
  levels,
  symbol,
  supported,
  unsupportedReason,
  asOf,
  timeframe,
  engine,
}: Props) {
  const record = useMorningRecord("banner", symbol);
  // Non-SPY ticker: show a muted note so user knows why no levels appear
  if (!supported) {
    return (
      <div
        className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border/40 bg-muted/5 px-3 py-2 text-[11px]"
        data-testid="gamma-banner-unsupported"
        data-bc-image-after-chart=""
      >
        <Zap className="h-3 w-3 text-muted-foreground" />
        <span className="font-semibold uppercase tracking-wider text-muted-foreground">
          Option levels
        </span>
        <span className="text-muted-foreground" data-testid="gamma-banner-unsupported-reason">
          {unsupportedReason
            ? `not drawn for ${symbol}: ${unsupportedReason}`
            : `not available for ${symbol}: no option-chain levels were returned for this ticker.`}
        </span>
      </div>
    );
  }
  if (!levels || spot == null) return null;

  const regimePositive = levels.regime === "positive";
  const regimeNegative = levels.regime === "negative";
  const tvNote =
    engine === "tv"
      ? "TradingView chart: the level lines cannot be drawn on it, so they are listed here"
      : null;

  return (
    <div
      className="space-y-2 rounded-lg border border-amber-500/20 bg-gradient-to-r from-amber-500/5 via-background/40 to-amber-500/5 p-3"
      data-testid="gamma-context-banner"
      data-bc-image-after-chart=""
    >
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <Badge
          variant="outline"
          className={
            regimePositive
              ? "border-emerald-500/50 text-emerald-400"
              : regimeNegative
                ? "border-rose-500/50 text-rose-400"
                : "border-border/60 text-muted-foreground"
          }
          data-testid="gamma-banner-regime"
        >
          {chartRegimeLabel(levels.regime)}
        </Badge>
        <span className="min-w-0 text-[11px] text-muted-foreground" data-testid="gamma-banner-regime-note">
          {chartRegimeNote(levels.regime)}
        </span>
        <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
          {symbol} · {timeframe}
        </span>
        {tvNote && (
          <span className="text-[11px] text-amber-300/80">{tvNote}</span>
        )}
        {typeof levels.totalGex === "number" && (
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            Net gamma (model, per 1% move){" "}
            <span
              className={
                levels.totalGex >= 0 ? "text-emerald-300" : "text-rose-300"
              }
            >
              {levels.totalGex >= 0 ? "+" : "-"}$
              {(Math.abs(levels.totalGex) / 1e9).toFixed(2)}B
            </span>
          </span>
        )}
        <span className="ml-auto font-mono text-[11px] text-muted-foreground">
          Spot{" "}
          <span className="text-foreground">{spot.toFixed(2)}</span>
        </span>
      </div>

      {/* Which set these four levels belong to and when it was taken (owner review 2026-12-20, R-X1, R-C3): every
          expiry within 45 days, the same read the pivot magnets name "45-day". */}
      <div className="flex" data-testid="gamma-banner-set">
        <LevelSetChip set="month45" note={levels.maxPainScope === "nearest" ? EXPIRY_PAIN_NOTE : null} takenAtMs={asOfToMs(asOf)} testId="gamma-banner-set-chip" />
      </div>
      <div className="flex flex-wrap gap-2">
        <LevelPill
          id="call-wall"
          label={CHART_LEVEL_WORDS.callWall.label}
          value={levels.callWall}
          color="bg-rose-500"
          spot={spot}
          hint={gammaSizeNote(levels.callWallGex) ?? undefined}
        />
        <LevelPill
          id="turning-point"
          label={CHART_LEVEL_WORDS.zeroGamma.label}
          value={levels.zeroGamma}
          color="bg-amber-400"
          spot={spot}
        />
        <LevelPill
          id="put-wall"
          label={CHART_LEVEL_WORDS.putWall.label}
          value={levels.putWall}
          color="bg-emerald-500"
          spot={spot}
          hint={gammaSizeNote(levels.putWallGex) ?? undefined}
        />
        <LevelPill
          id="max-pain"
          label={maxPainName(levels.maxPainScope)}
          value={levels.maxPain}
          color="bg-violet-500"
          spot={spot}
          hint={maxPainShort(levels.maxPainScope) || undefined}
        />
      </div>
      <details className="text-[11px] text-muted-foreground" data-testid="gamma-banner-about">
        <summary className="cursor-pointer select-none max-lg:-my-[14px] max-lg:py-[14px]">What these levels are</summary>
        <ul className="mt-1 space-y-0.5">
          {(["callWall", "zeroGamma", "putWall", "maxPain"] as const).map((k) => (
            <li key={k}>
              <span className="font-semibold text-foreground/80">{k === "maxPain" ? maxPainName(levels.maxPainScope) : CHART_LEVEL_WORDS[k].label}:</span> {CHART_LEVEL_WORDS[k].note}.{k === "maxPain" && maxPainCounts(levels.maxPainScope, levels.maxPainExpiry) ? ` ${maxPainCounts(levels.maxPainScope, levels.maxPainExpiry)}.` : ""}
            </li>
          ))}
          {(regimePositive || regimeNegative) && <li data-testid="gamma-banner-flip-near">Dealer hedging {regimePositive ? "leans against moves" : "adds to moves"} here; {flipNear(spot, levels.zeroGamma)}.</li>}
          <li>{CHART_LEVELS_CONVENTION}</li>
          {record.map((l) => <li key={l} data-testid="gamma-banner-record">{l}</li>)}
          <li data-testid="gamma-banner-inputs">{pricingInputsLine(symbol, Date.now(), spot)}</li>
        </ul>
      </details>
    </div>
  );
}

/**
 * The S&P 500's strip: the Session set from the level book (shared/bookLines.ts sessionBanner), the numbers Signals, the
 * Trade Desk and the Models Today view show. Not read: the reason, and no other ticker's levels in its place.
 */
export function SessionLevelsBanner({ book, symbol, spot, timeframe, engine }: { book: LevelBook | null; symbol: string; spot: number | null; timeframe: string; engine: Props["engine"] }) {
  const b = sessionBanner(book, symbol, spot);
  return (
    <div className="space-y-2 rounded-lg border border-amber-500/20 bg-gradient-to-r from-amber-500/5 via-background/40 to-amber-500/5 p-3" data-testid="session-levels-banner" data-state={b.state} data-bc-image-after-chart="">
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <LevelSetChip set="session" takenAtMs={b.takenAtMs} state={b.state} reason={b.reason} expiry={b.expiry} testId="session-banner-set-chip" />
        <span className="uppercase tracking-wider text-muted-foreground">{symbol} · {timeframe}</span>
        {engine === "tv" && b.pills.length > 0 && <span className="text-amber-300/80">TradingView cannot draw these lines</span>}
        {b.spot != null && <span className="ml-auto font-mono text-muted-foreground">Spot <span className="text-foreground">{b.spot.toFixed(2)}</span></span>}
      </div>
      {b.pills.length > 0 && b.spot != null ? (
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {b.pills.map((p) => <LevelPill key={p.id} id={p.id} label={p.name} value={p.value} color={SESSION_DOT[p.id] ?? "bg-slate-400"} spot={b.spot as number} pair />)}
        </div>
      ) : <p className="text-[13px] text-amber-300" data-testid="session-banner-not-read">{b.reason}</p>}
      <details className="text-[11px] text-muted-foreground" data-testid="session-banner-about">
        <summary className="cursor-pointer select-none max-lg:-my-[14px] max-lg:py-[14px]">What these levels are</summary>
        <ul className="mt-1 space-y-0.5">
          {b.about.map((l) => <li key={l}>{l}</li>)}
          <li>{pricingInputsLine("$SPX", Date.now(), b.spot)}</li>
        </ul>
      </details>
    </div>
  );
}
const SESSION_DOT: Record<string, string> = { "net-calming-above": "bg-rose-500", "net-zero": "bg-amber-400", "net-calming-below": "bg-emerald-500", "pin-near-price": "bg-sky-400" };
