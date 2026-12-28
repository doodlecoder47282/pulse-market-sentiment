// client/src/components/RangeChart.tsx
//
// The drawing for shared/rangeChart.ts: real daily candles left of "now", the priced range opening to the right as
// bands with dated marks, and each named level as a line that runs out to a pill at its own price (owner's review of
// 2026-12-20, R-O2 and R-C5). The Outlook tab's picture and the Chart tab's range by date both use it.
//
// The shapes are one stretched SVG (strokes keep their width); every word and number is ordinary HTML text placed over
// it, so type keeps its size on a phone and nothing is squeezed. Nothing is computed here: the geometry is the pure
// module's, the words are the caller's.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { clipMark, type RangeChart as Geometry, type RangeTone } from "@shared/rangeChart";
import { HIT_HINT, rangeHit, rangeHitWords, rangeKeep, rangeStep, type RangeHit } from "@shared/rangeHit";

const TONE: Record<RangeTone, { line: string; text: string; edge: string }> = {
  above: { line: "rgba(52,211,153,0.75)", text: "#6ee7b7", edge: "rgba(52,211,153,0.42)" },
  below: { line: "rgba(251,113,133,0.75)", text: "#fda4af", edge: "rgba(251,113,133,0.42)" },
  at: { line: "rgba(251,191,36,0.85)", text: "#fcd34d", edge: "rgba(251,191,36,0.45)" },
  plain: { line: "rgba(148,163,184,0.7)", text: "#cbd5e1", edge: "rgba(148,163,184,0.4)" },
};
const BAND = "56,189,248";
const pct = (f: number) => `${(f * 100).toFixed(3)}%`;
const U = (f: number) => (f * 1000).toFixed(1);
const NUM: CSSProperties = { fontVariantNumeric: "tabular-nums", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" };

/** The words for a high or low past the scale stand on a plate of their own: the candles that run off there are behind them. */
const CLIP: CSSProperties = { color: "rgba(203,213,225,0.95)", background: "rgba(2,6,23,0.82)", borderRadius: 4, padding: "2px 4px" };

/** The box heights the two pictures are drawn at (px): shared/rangeChart.ts pillGap takes them. */
export const RANGE_BOX = { narrow: 340, wide: 380 } as const;

/**
 * Two pictures of the same read, one shown: by its own width (client/src/screens.css .range-host): the narrow one under
 * 600 px, the wide one from there. Pointing at it, tapping it or the arrow keys pick one thing (shared/rangeHit.ts), and
 * the line under the picture, which keeps its height, says it in words (R-O6). `picked` is a level's price picked outside
 * the picture (a row of the list beside it); `onPick` says which level is under the finger.
 */
export default function RangeChart({ chart, narrow, px, testId, ariaLabel, picked = null, onPick }: { chart: Geometry; narrow: Geometry; px: (n: number) => string; testId?: string; ariaLabel: string; picked?: number | null; onPick?: (price: number | null) => void }) {
  const [on, setOn] = useState<{ which: "narrow" | "wide"; hit: RangeHit; on: Geometry } | null>(null);
  const said = useRef<number | null>(picked);
  const set = (which: "narrow" | "wide", hit: RangeHit | null) => {
    const g = which === "narrow" ? narrow : chart, level = hit?.kind === "level" ? g.levels[hit.i]?.price ?? null : null;
    setOn(hit ? { which, hit, on: g } : null);
    if (onPick) { said.current = level; onPick(level); }
  };
  // The last touch wins: a row picked (or let go) outside the picture replaces what was tapped on the picture before it.
  useEffect(() => { if (picked !== said.current) { said.current = picked; setOn(null); } }, [picked]);
  // Another span or a fresh read moves things: what was picked is found again on the new drawing, or let go.
  const words = (which: "narrow" | "wide", g: Geometry) => {
    const own = on && on.which === which ? rangeKeep(on.on, on.hit, g) : null;
    const outside = picked != null && !own ? g.levels.findIndex((l) => l.price === picked) : -1;
    const hit = own ? own : outside >= 0 ? { kind: "level" as const, i: outside, x: g.nowX } : null;
    try { return { hit, text: hit ? rangeHitWords(g, hit, px) : HIT_HINT }; } catch { return { hit: null, text: HIT_HINT }; }
  };
  const n = words("narrow", narrow), w = words("wide", chart);
  return (
    <div data-testid={testId} data-word-budget="data" className="range-host min-w-0">
      {([["narrow", narrow, n], ["wide", chart, w]] as const).map(([which, g, r]) => (
        <div key={which} className={which === "narrow" ? "range-narrow" : "range-wide"}>
          <Picture chart={g} px={px} className={which === "narrow" ? "h-[340px]" : "h-[380px]"} tagRight={which === "narrow"} hit={r.hit} onHit={(h) => set(which, h)} ariaLabel={ariaLabel} />
          <p className="mt-1.5 min-h-[2.6em] text-[13px] leading-snug tabular-nums text-muted-foreground" aria-live="polite" data-testid="range-readout" data-kind={r.hit?.kind ?? "none"}>{r.text}</p>
        </div>
      ))}
    </div>
  );
}

function Picture({ chart, px, className, tagRight = false, hit, onHit, ariaLabel }: {
  chart: Geometry;
  /** A price as the card writes it. */
  px: (n: number) => string;
  /** The box's height (Tailwind classes). */
  className: string;
  /** The narrow picture: the "now" tag sits to the right of the dot (left of it there is no room). */
  tagRight?: boolean;
  hit: RangeHit | null;
  onHit: (h: RangeHit | null) => void;
  ariaLabel: string;
}) {
  const at = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return rangeHit(chart, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, r.width, r.height);
  };
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") { onHit(null); return; }
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault(); onHit(rangeStep(chart, hit, e.key === "ArrowRight" ? 1 : -1));
  };
  const lit = hit?.kind === "level" ? hit.i : -1;
  const c = chart;
  const w = Math.max(1.2, c.slot * 1000 * 0.62);
  // The narrow picture (a phone, or a small Workspace place on a desktop, where the app draws small text at 13 px) keeps its own sizes: its tags and axis are laid out for them.
  const small = (n: number) => (tagRight ? n : undefined);
  const lineEnd = (x2: number) => Math.min(x2, 0.965);
  return (
    <div className={`relative w-full overflow-hidden rounded-xl ${className}`} data-range-picture={tagRight ? "narrow" : "wide"}
      data-candles={c.candles.length} data-bands={c.bands.length} data-levels={c.levels.length} data-marks={c.marks.length} data-edge={c.edge.length} data-expiries={c.expiries.length}
      style={{ background: "linear-gradient(180deg, rgba(148,163,184,0.07), rgba(2,6,23,0.28))", border: "1px solid rgba(148,163,184,0.16)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.05)" }}>
      {/* the plot: everything but the pills' gutter and the time axis. A mouse reads it as it moves; a finger taps, or slides
          along it (up and down still scrolls the page). */}
      <div className={`absolute top-2 bottom-6 cursor-crosshair rounded outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60 ${tagRight ? "left-11 right-[104px]" : "left-12 right-[204px]"}`} data-range-plot=""
        role="img" aria-label={`${ariaLabel}. Left and right arrow keys read it date by date.`} tabIndex={0} style={{ touchAction: "pan-y" }}
        onPointerDown={(e) => onHit(at(e))} onPointerMove={(e) => { if (e.pointerType === "mouse" || e.buttons) onHit(at(e)); }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") onHit(null); }} onKeyDown={keys}>
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
          {c.ticks.map((t) => <line key={t.price} x1="0" x2="1000" y1={U(t.y)} y2={U(t.y)} stroke="rgba(148,163,184,0.09)" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
          {/* the stretch ahead sits on a slightly lighter ground, so "now" reads as an edge */}
          <rect x={U(c.nowX)} y="0" width={U(1 - c.nowX)} height="1000" fill="rgba(148,163,184,0.035)" />
          {c.bands.map((b, k) => (
            <g key={b.key}>
              <polygon points={[...b.upper, ...[...b.lower].reverse()].map((p) => `${U(p.x)},${U(p.y)}`).join(" ")} fill={`rgba(${BAND},${k === 0 ? 0.08 : 0.13})`} />
              <polyline points={b.upper.map((p) => `${U(p.x)},${U(p.y)}`).join(" ")} fill="none" stroke={`rgba(${BAND},${k === 0 ? 0.6 : 0.4})`} strokeWidth={k === 0 ? 1.4 : 1} vectorEffect="non-scaling-stroke" />
              <polyline points={b.lower.map((p) => `${U(p.x)},${U(p.y)}`).join(" ")} fill="none" stroke={`rgba(${BAND},${k === 0 ? 0.6 : 0.4})`} strokeWidth={k === 0 ? 1.4 : 1} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
          {/* each expiry ahead as a small tick on the time axis: taller, more open interest */}
          {c.expiries.map((e) => {
            const h = e.weight != null ? 14 + e.weight * 66 : 14;
            return <rect key={e.iso} x={(e.x * 1000 - 1.6).toFixed(1)} width="3.2" y={(1000 - h).toFixed(1)} height={h.toFixed(1)} fill={e.weight != null ? "rgba(250,204,21,0.75)" : "rgba(148,163,184,0.5)"} data-range-expiry="" />;
          })}
          {c.events.map((e) => <line key={`${e.iso}|${e.label}`} x1={U(e.x)} x2={U(e.x)} y1="0" y2="1000" stroke="rgba(167,139,250,0.28)" strokeWidth="1" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />)}
          {c.marks.map((m) => <line key={m.iso} x1={U(m.x)} x2={U(m.x)} y1={U(m.yHi)} y2={U(m.yLo)} stroke={`rgba(${BAND},0.35)`} strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />)}
          {/* the price now, carried across the stretch ahead: the range has no direction of its own */}
          <line x1={U(c.nowX)} x2="1000" y1={U(c.ySpot)} y2={U(c.ySpot)} stroke="rgba(255,255,255,0.28)" strokeWidth="1" strokeDasharray="1 4" vectorEffect="non-scaling-stroke" />
          {hit && hit.kind !== "level" && <line x1={U(hit.x)} x2={U(hit.x)} y1="0" y2="1000" stroke="rgba(255,255,255,0.55)" strokeWidth="1" vectorEffect="non-scaling-stroke" data-range-cross="" />}
          {c.levels.map((l, k) => (
            <g key={`${l.name}|${l.price}`} opacity={lit >= 0 && lit !== k ? 0.35 : 1}>
              {l.x1 < c.nowX && <line x1={U(l.x1)} x2={U(c.nowX)} y1={U(l.y)} y2={U(l.y)} stroke={TONE[l.tone].line} strokeOpacity="0.3" strokeWidth="1" strokeDasharray="2 5" vectorEffect="non-scaling-stroke" />}
              <line x1={U(c.nowX)} x2={U(lineEnd(l.x2))} y1={U(l.y)} y2={U(l.y)} stroke={TONE[l.tone].line} strokeWidth={lit === k ? 3 : 1.4} vectorEffect="non-scaling-stroke" />
              {l.x2 < 0.965 && <line x1={U(l.x2)} x2="965" y1={U(l.y)} y2={U(l.y)} stroke={TONE[l.tone].line} strokeOpacity="0.4" strokeWidth="1" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />}
              <line x1="965" x2="1000" y1={U(l.y)} y2={U(l.labelY)} stroke={TONE[l.tone].line} strokeOpacity="0.7" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            </g>
          ))}
          {c.candles.map((k) => (
            <g key={k.iso}>
              <line x1={U(k.x)} x2={U(k.x)} y1={U(k.yH)} y2={U(k.yL)} stroke={k.up ? "rgba(52,211,153,0.8)" : "rgba(251,113,133,0.8)"} strokeWidth="1" vectorEffect="non-scaling-stroke" />
              <rect x={(k.x * 1000 - w / 2).toFixed(1)} width={w.toFixed(1)} y={U(Math.min(k.yO, k.yC))} height={Math.max(1.5, Math.abs(k.yC - k.yO) * 1000).toFixed(1)} fill={k.up ? "#34d399" : "#fb7185"} fillOpacity="0.9" />
            </g>
          ))}
          <line x1={U(c.nowX)} x2={U(c.nowX)} y1="0" y2="1000" stroke="rgba(255,255,255,0.22)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
        {/* the dated marks on the outer band: its two prices on that date */}
        {c.marks.map((m, k) => {
          const last = k === c.marks.length - 1;
          const shift = last ? "translateX(-100%)" : "translateX(-50%)";
          const left = last ? `calc(${pct(Math.min(m.x, 0.965))} - 4px)` : pct(m.x);
          const tag: CSSProperties = { ...NUM, left, color: `rgba(${BAND},0.95)`, background: "rgba(2,6,23,0.72)", borderRadius: 4, padding: "1px 4px", whiteSpace: "nowrap" };
          return (
            <span key={m.iso} data-range-mark={m.iso} data-range-mark-date={m.tagDate ?? undefined}>
              <span className="absolute text-[10px] leading-none" style={{ ...tag, top: pct(m.yHi), transform: `${shift} translateY(-130%)` }}>{m.tagDate ? `${m.tagDate} · ` : ""}{px(m.hi)}</span>
              <span className="absolute text-[10px] leading-none" style={{ ...tag, top: pct(m.yLo), transform: `${shift} translateY(30%)` }}>{px(m.lo)}</span>
            </span>
          );
        })}
        {/* now: a dot on the price and its tag */}
        <span className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: pct(c.nowX), top: pct(c.ySpot), background: "#fff", boxShadow: "0 0 0 3px rgba(255,255,255,0.16), 0 0 14px rgba(255,255,255,0.55)" }} />
        <span className="absolute whitespace-nowrap text-[11px] font-semibold leading-none" data-range-now=""
          style={{ ...NUM, left: tagRight ? `calc(${pct(c.nowX)} + 7px)` : `calc(${pct(c.nowX)} - 9px)`, top: pct(c.ySpot), transform: tagRight ? "translate(0, -150%)" : "translate(-100%, -135%)", color: "#f8fafc", background: "rgba(2,6,23,0.8)", border: "1px solid rgba(255,255,255,0.22)", borderRadius: 6, padding: "3px 6px" }}>now {px(c.spot)}</span>
        {c.clipped.high && <span className="absolute left-1.5 top-0.5 text-[10px] leading-none" style={CLIP}>{clipMark("high", c.clipped.high, px)}</span>}
        {c.clipped.low && <span className="absolute bottom-0.5 left-1.5 text-[10px] leading-none" style={CLIP}>{clipMark("low", c.clipped.low, px)}</span>}
      </div>
      {/* the price scale, in its own gutter on the left, so no candle prints on a number */}
      <div className={`absolute left-0 top-2 bottom-6 ${tagRight ? "w-11" : "w-12"}`}>
        {c.ticks.map((t) => <span key={t.price} className="absolute right-1.5 -translate-y-1/2 text-[10px] leading-none" style={{ ...NUM, top: pct(t.y), color: "rgba(148,163,184,0.82)" }}>{px(t.price).replace(/\.00$/, "")}</span>)}
      </div>
      {/* the gutter: each level's pill at its own price (pushed apart where two would print on each other) */}
      <div className={`absolute right-0 top-2 bottom-6 ${tagRight ? "w-[104px]" : "w-[204px]"}`}>
        {c.levels.map((l, k) => (
          <span key={`${l.name}|${l.price}`} onClick={() => onHit({ kind: "level", i: k, x: c.nowX })} className={`absolute left-0 cursor-pointer right-1.5 flex ${tagRight ? "h-11" : "h-10"} -translate-y-1/2 flex-col justify-center overflow-hidden rounded-md px-1.5`} title={`${l.name} ${px(l.price)}`}
            style={{ top: pct(l.labelY), background: "rgba(2,6,23,0.78)", border: `1px solid ${lit === k ? TONE[l.tone].line : TONE[l.tone].edge}`, backdropFilter: "blur(6px)" }} data-range-pill={l.tone}>
            {/* 17 px lines: from 1024 px the app draws small text at 13 px, whose descenders a 13 px line cut off. */}
            <span className="truncate text-[11px] font-semibold" style={{ ...NUM, fontSize: small(11), lineHeight: tagRight ? "13px" : "17px", color: TONE[l.tone].text }}>{px(l.price)}</span>
            {tagRight
              ? <span className="text-[10px]" style={{ fontSize: small(10), lineHeight: "12px", maxHeight: "24px", overflow: "hidden", overflowWrap: "anywhere", color: "rgba(203,213,225,0.9)" }} data-range-pill-name="">{l.name}</span>
              : <span className="truncate text-[10px]" style={{ lineHeight: "17px", color: "rgba(203,213,225,0.9)" }} data-range-pill-name="">{l.name}</span>}
          </span>
        ))}
      </div>
      {/* time axis */}
      <div className={`absolute bottom-0 h-6 ${tagRight ? "left-11 right-[104px]" : "left-12 right-[204px]"}`} data-range-axis="">
        {c.times.map((t, k) => {
          const last = t.ahead && k === c.times.length - 1;
          return <span key={`${t.text}|${k}`} data-range-iso={t.iso} className="absolute top-1 whitespace-nowrap text-[10px] leading-none" style={{ fontSize: small(10), left: pct(last ? Math.min(t.x, 0.965) : t.x), transform: last ? "translateX(-100%)" : t.x < 0.06 ? "none" : "translateX(-50%)", color: t.ahead ? `rgba(${BAND},0.95)` : "rgba(148,163,184,0.85)" }}>{t.text}</span>;
        })}
        <span className="absolute top-1 -translate-x-1/2 text-[10px] font-semibold leading-none" style={{ fontSize: small(10), left: pct(c.nowX), color: "rgba(248,250,252,0.85)" }}>now</span>
      </div>
      {c.edge.length > 0 && (
        <div className={`absolute bottom-0 right-1.5 h-6 truncate pt-1 text-right text-[10px] leading-none ${tagRight ? "w-[96px]" : "w-[196px]"}`} style={{ color: "rgba(148,163,184,0.88)" }} title={c.edge.map((l) => `${l.name} ${px(l.price)}`).join(" · ")}>
          {c.edge.length} off the scale
        </div>
      )}
    </div>
  );
}
