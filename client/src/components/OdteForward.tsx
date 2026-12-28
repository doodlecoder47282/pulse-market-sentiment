/**
 * OdteForward.tsx — 0DTE WIENER MAP (today only).
 *
 * The baseline is a plain random walk (Wiener process, zero drift) from the
 * current price to today's close, with the market's own implied volatility
 * from the 0DTE chain (shared/odteWiener.ts, server/odteForward.ts):
 *   - today's path so far (solid), then shaded percentile bands to the close
 *     (2.5-97.5, 10-90, 25-75) and the median;
 *   - map levels with the model's touch and close odds;
 *   - the model's close distribution (wide screens: beside the chart);
 *   - the morning odds' running scorecard from the settle ledger.
 * Three projected lines run to the close: the random walk's centre (flat: zero
 * drift), the options chain's own median settle, and the dealer-positioning
 * path (pin pull, charm tilt; a heuristic, can be switched off). Each is the
 * centre of a distribution, not a forecast or a direction call.
 */
import LevelSetChip from "@/components/levels/LevelSetChip";
import { levelCalcName, levelCalcWord } from "@shared/levelPlainName";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSeenOnce } from "@/hooks/useOnScreen";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

import AsOfNote from "@/components/AsOfNote";
import CardDetails from "@/components/CardDetails";
import { useAiCard } from "@/components/AiContext";
import { cleanLines, type AiCardContext } from "@shared/aiContext";
import { etTimeLabel } from "@shared/etTime";
import { shortDate } from "@shared/barDates";
import { fullDate } from "@shared/fullDate";
import { projectedClose } from "@shared/odteProjection";
import { forwardFreshness } from "@shared/odteFreshness";
import { etDate } from "@shared/exchangeCalendar";
import { hourAxisLabels } from "@shared/chartLabels";
type BandKey = "p025" | "p10" | "p25" | "p50" | "p75" | "p90" | "p975";
interface WienerBand { minute: number; et: string; q: Record<BandKey, number> }
interface WienerLevel {
  price: number; kind: string; label: string; side: "above" | "below" | "at";
  distance: number; distanceSigma: number; pTouch: number; pCloseAbove: number; pCloseBelow: number; touchedToday: boolean;
}
interface WienerMapT {
  state: "ok" | "unavailable"; reason: string | null; model: string;
  horizon: "rest_of_today" | "next_session";
  spot: number | null; sigmaToClose: number | null; sigmaSource: "atm_iv" | "atm_straddle" | null; sigmaFromStraddle: number | null;
  minutesLeft: number; bands: WienerBand[]; levels: WienerLevel[];
  expected: { high: number; low: number; range: number } | null;
  closeDist: Array<{ lo: number | null; hi: number | null; p: number }>;
  caveats: string[];
  varianceProfile?: { source: "empirical" | "flat"; sessions: number; note: string; peakRatio: number };
}
interface OverlayPoint { minute: number; et: string; median: number }
interface OdteResponse {
  symbol: string; asOf: string; spot: number; expiry: string; dte: number;
  session: { state: "preopen" | "intraday" | "closed"; minutesToClose: number; projMinutes: number };
  atmIV: number; atmIVSource?: "chain" | "straddle"; gexValid?: boolean;
  netGex: number | null; regime: "long_gamma" | "short_gamma" | "indeterminate";
  levels: { callWall: number | null; putWall: number | null; gammaFlip: number | null; pin: number | null };
  chainStale?: boolean; chainAgeMs?: number | null; chainAsOfMs?: number | null;
  wiener?: WienerMapT;
  /** The chain's own settle distribution (Breeden-Litzenberger on 0DTE mids), same bucket spacing. */
  impliedClose?: { state: "ok" | "unavailable"; reason: string | null; method: string; sigma: number | null; mean: number | null; median?: number | null; bucket?: number | null;
    buckets: Array<{ lo: number | null; hi: number | null; p: number }>; diagnostics: { strikes: number; clipped: number; clippedInBody?: number; renormalised: number; lowTail?: number; highTail?: number } };
  closeComparison?: { tvDistance: number; binWidth: number; sigmaDiff: number; medianShift: number; forwardMinusSpot: number; pAboveSpotImplied: number; text: string } | null;
  todayPath?: Array<{ min: number; close: number }>;
  path?: OverlayPoint[];
  pathBasis?: string;
}
interface Calib { lo: number; hi: number; n: number; stated: number | null; observed: number | null }
interface LedgerResp {
  wienerScorecard?: { days: number; minDays: number; tested: boolean; touch: { n: number; buckets: Calib[]; brier: number | null; brierBaseRate?: number | null }; close: { n: number; buckets: Calib[]; brier: number | null; brierBaseRate?: number | null } };
}

/** The four option levels by the one naming table; any other level keeps the server's label. */
const KIND_NAME: Record<string, string> = { call_wall: levelCalcName("strongest-calming"), put_wall: levelCalcName("strongest-swing"), gamma_flip: levelCalcName("net-zero"), pin: levelCalcName("pin-near-price") };
const odteLevelName = (l: { kind: string; label: string }) => KIND_NAME[l.kind] ?? l.label;
const KIND_COLOR: Record<string, string> = {
  call_wall: "#7cf04b", put_wall: "#ff4d52", gamma_flip: "#a78bfa", pin: "#fbbf24",
  gex_peak: "#7c8ea8", prior_close: "#94a3b8", session_high: "#94a3b8", session_low: "#94a3b8",
  orb_high: "#c084fc", orb_low: "#c084fc", vwap: "#38bdf8",
};
const pct = (p: number) => (p >= 0.995 ? ">99%" : p <= 0.005 ? "<1%" : `${Math.round(p * 100)}%`);
// Minutes after midnight, New York, the normal way: 570 -> "9:30 AM".
const hhmm = (m: number) => { const t = Math.round(m); const h = Math.floor(t / 60) % 24; return `${h % 12 === 0 ? 12 : h % 12}:${String(t % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
const OPEN = 9 * 60 + 30;

function fmtUsd(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  return `$${v.toFixed(0)}`;
}

// ── Straight alpha (owner, 2026-12-08) ───────────────────────────────────────────────────────────────────
// The panel shows the close range with the typical move and the expected high and low, the options and dealer
// centres of the close, the chart, the level odds, and short state chips (session, chain stale, scorecard n). Every sentence that explained them is here, one source for the panel's Details
// and for the tab's "Copy for AI" text. Wording and layout only: the numbers are the ones the panel always drew.
type Proj = ReturnType<typeof projectedClose>;
type Scorecard = NonNullable<LedgerResp["wienerScorecard"]>;
interface ForwardWords { details: string[]; guide: string[]; card: AiCardContext }

function forwardWords(data: OdteResponse, w: WienerMapT, proj: Proj | null, sc: Scorecard | undefined, showOverlay: boolean): ForwardWords {
  const { session, levels, regime } = data;
  const last = w.bands[w.bands.length - 1].q;
  const next = w.horizon === "next_session";
  const day = next ? "the next session's" : "today's";
  const from = session.state === "intraday" ? "now" : "the last price";
  const sgn = (g: number) => `${g >= 0 ? "+" : "−"}${Math.abs(g).toFixed(1)} pts vs ${from}`;
  const plain = `In plain terms: ${w.spot != null ? `${data.symbol} is at ${Math.round(w.spot)}` : `${data.symbol}`}${w.horizon === "next_session" ? "; the market is closed, so this is the map for the next session"
    : session.state === "preopen" ? " (the last price before the open); the session has not started, so this is the map for the full session"
    : w.minutesLeft != null ? ` with ${w.minutesLeft} minutes of the session left` : ""}. If price only wandered at random from here, at the size of move the options market is pricing (about ±${w.sigmaToClose} points to the close), half of closes would land between ${last.p25} and ${last.p75} and four in five between ${last.p10} and ${last.p90}. The map has no view on direction: it is the yardstick a real move is measured against, not a forecast.`;
  const guide = [
    "Shaded bands on the chart: where price sits at each time under the random-walk assumption. Darkest band holds half of outcomes, the next four in five, the widest 95 in 100. They are ranges at a moment, not paths price will follow.",
    "The bands start from now: they are redrawn from the current price on every refresh, and today's path so far is the line to their left. They show the range ahead from here, so the chart does not show whether the session has already left this morning's bands.",
    "Touch by close: the share of random walks that trade at that level at least once before the close. Close above: the share that finish above it. A level 1σ away is touched about one time in three.",
    `One typical move to the close: one standard deviation of the remaining move, ${w!.sigmaSource === "atm_iv" ? "from the 0DTE at-the-money implied volatility" : "from the price of the 0DTE at-the-money straddle (no implied volatility was available)"}. It normally shrinks through the day as time runs out; a rise in implied volatility can offset that.`,
    "The four named option levels: dealer-positioning levels from the same chain, listed for reference. The random walk does not use them; the level table shows the model's odds of reaching each.",
    `Morning odds scorecard: each morning's stated odds are compared after the close with what happened. Until ${sc?.minDays ?? 50} days are scored the odds are untested and say so.`,
    "What it leaves out: trend, news, dealer hedging and jumps. Real sessions have fatter tails than this model.",
  ];
  const regimeWords = regime === "indeterminate" ? "side of the turning point not determined" : regime === "long_gamma" ? "calmer side: hedging leans against moves" : "bigger-swing side: hedging leans with moves";
  const vp = w.varianceProfile;
  const ic = data.impliedClose;
  // The chain's read time with its full date: the first Details line and the AI text's "Read at" share it. The card
  // shows it short ("chain 4:00 PM ET · 11.7h", AsOfNote compact).
  const chainRead = data.chainAsOfMs ? `${etTimeLabel(data.chainAsOfMs)} on ${fullDate(etDate(data.chainAsOfMs))}` : null;
  const sessionWords = session.state === "intraday" ? `${session.minutesToClose}m to close` : session.state === "preopen" ? "pre-open, full session" : "closed, next session from the last price";
  const details = cleanLines([
    `Expiry ${fullDate(data.expiry)}; ${sessionWords}; chain read ${chainRead ?? "time unknown"}${data.chainStale ? "; chain stale" : ""}.`,
    plain,
    `Side of the turning point: ${regimeWords}.`,
    `Clock: ${vp?.source === "empirical" ? `own profile · ${vp.sessions}d; busiest 5 min ${vp.peakRatio}x flat; bands only` : /unreadable/.test(vp?.note ?? "") ? "flat: stored bars unreadable" : vp ? `flat: ${vp.sessions} of 10 sessions stored` : "flat: even spread"}.`,
    `One typical move to the close ±${w.sigmaToClose}: ${w.sigmaSource === "atm_iv" ? `ATM IV ${data.atmIV}%${w.sigmaFromStraddle != null ? `; straddle implies ±${w.sigmaFromStraddle}` : ""}` : "from the ATM straddle (no IV)"}.`,
    w.expected && `Expected high left ${w.expected.high} (mean of the remaining high); expected low left ${w.expected.low} (mean of the remaining low); expected range left ${w.expected.range} pts (mean high minus low).`,
    `${levelCalcName("pin-near-price")} ${levels.pin ?? "n/a"} · ${levelCalcWord("strongest-swing")} ${levels.putWall ?? "n/a"} · ${levelCalcWord("strongest-calming")} ${levels.callWall ?? "n/a"} · ${levelCalcWord("net-zero")} ${levels.gammaFlip ?? "n/a"}; ${data.netGex != null ? `0DTE net GEX ${fmtUsd(data.netGex)}` : "gamma not priced"}.`,
    proj && `Centre of the close · three reads. Random walk ${Math.round(proj.walk)} (no drift, so the centre is the current price by construction; the shaded bands are the spread around it).`,
    proj && (proj.implied
      ? `Options chain ${Math.round(proj.implied.end)} (${sgn(proj.implied.gap)}${proj.implied.forwardGap != null ? `, of which ${proj.implied.forwardGap >= 0 ? "+" : "−"}${Math.abs(proj.implied.forwardGap).toFixed(1)} pts is the chain's forward sitting away from the last index print` : ""}${proj.implied.withinGrid ? "; under half a strike, so no lean is readable" : ""}; median of the settle distribution priced in ${day} options; only the end point is read, the dashed line to it is drawn straight${proj.implied.draw ? "" : "; no line outside the live session, where the index print is not live"}).`
      : `Options chain: ${proj.impliedWhy}; no line is drawn.`),
    proj && (proj.dealer
      ? `Dealer rules ${Math.round(proj.dealer.end)} (${sgn(proj.dealer.gap)}; rules of thumb on dealer positioning, a heuristic, not graded${showOverlay ? "" : "; line switched off"}).`
      : `Dealer rules: ${proj.dealerWhy}; no line is drawn.`),
    proj && `Each line ends at the middle of one distribution of ${day} close, so half of that distribution lies either side of it. A gap between two ends is the distance between those centres; it includes any distance between the chain's forward and the last index print, and under half a strike it is not a reading. None of them is a forecast, and the scorecard below grades only the random walk's odds.`,
    `Model close: 50% between ${last.p25} and ${last.p75}; 80% between ${last.p10} and ${last.p90}; 95% between ${last.p025} and ${last.p975}.`,
    `Pink dotted line: ${data.pathBasis ?? "dealer-positioning rules of thumb"}. Not part of the Wiener baseline and not graded.`,
    `${w.model}. Bands are percentiles of the price at each time, not paths. Touch = trading at the level at least once before the close (exact for this model). ${w.caveats.join("; ")}.`,
    ic?.state === "ok" && data.closeComparison
      ? `Chain's own settle distribution (amber outline beside the plot on wide screens): ${data.closeComparison.text} Read from ${ic.diagnostics.strikes} strikes with two-sided mids${ic.diagnostics.clipped ? `, ${ic.diagnostics.clipped} butterflies clipped at zero` : ""}${((ic.diagnostics.lowTail ?? 0) + (ic.diagnostics.highTail ?? 0)) > 0.1 ? `; ${Math.round(((ic.diagnostics.lowTail ?? 0) + (ic.diagnostics.highTail ?? 0)) * 100)}% of the mass lies beyond the readable strikes and is placed just past them` : ""}; ${ic.method}.`
      : `Chain's own settle distribution not readable: ${ic?.reason ?? "no chain mids"}. Nothing is drawn in its place.`,
    !sc ? "Scorecard unavailable: the settle ledger did not answer."
      : sc.days === 0 ? `No scored days yet. Each session's morning map (the first map after the open) has its odds scored after the close; the odds stay untested until ${sc.minDays} days are scored.`
      : `Morning odds scorecard: ${sc.days} scored day${sc.days === 1 ? "" : "s"}${sc.tested ? "" : ` of ${sc.minDays} needed: untested`} · touch Brier ${sc.touch.brier ?? "n/a"} vs ${sc.touch.brierBaseRate ?? "n/a"} for always stating the base rate (lower is better). ${sc.touch.buckets.filter((b) => b.n > 0).map((b) => `${Math.round(b.lo * 100)}–${Math.round(b.hi * 100)}%: said ${pct(b.stated ?? 0)}, happened ${pct(b.observed ?? 0)} (n ${b.n})`).join("; ")}`,
  ]);
  const card: AiCardContext = {
    id: "odte-forward", order: 80, title: `Path to the close · 0DTE Wiener map · ${data.symbol} · exp ${fullDate(data.expiry)}`,
    read: `Model close (random walk at the priced move): 50% between ${last.p25} and ${last.p75}; 80% between ${last.p10} and ${last.p90}. One typical move to the close ±${w.sigmaToClose}.`,
    // With its date: "4:00 PM ET on Dec 7, 2026" (the same string as the first Details line).
    readAt: chainRead,
    states: cleanLines([data.chainStale ? "chain stale" : null, next ? "market closed: map for the next session" : null, sc && !sc.tested ? `scorecard untested (${sc.days} of ${sc.minDays} days)` : null,
      proj?.implied?.withinGrid ? "options centre: no lean readable (under half a strike from the price)" : null, `dealer centre: heuristic${showOverlay ? "" : ", line switched off"}`]),
    figures: [
      ...w.levels.map((L) => ({ label: `${odteLevelName(L)} ${Math.round(L.price)}`, value: L.side === "at" ? "at price" : `${L.distance > 0 ? "+" : ""}${Math.round(L.distance)} pts (${L.distanceSigma}σ); touch by close ${pct(L.pTouch)}; close above ${pct(L.pCloseAbove)}${L.touchedToday ? "; traded earlier today" : ""}`,
        // The odds' n is the days the morning odds have been scored (0 while untested); unknown when the ledger did not answer.
        n: sc ? sc.days : null, tag: sc?.tested ? "random-walk model, graded" : "random-walk model, untested" })),
      ...(sc && sc.days > 0 ? [{ label: "Morning odds scorecard, touch Brier", value: `${sc.touch.brier ?? "n/a"} vs base rate ${sc.touch.brierBaseRate ?? "n/a"}`, n: sc.days, tag: sc.tested ? "graded" : "untested" }] : []),
    ],
    details: [...details, ...guide],
  };
  return { details, guide, card };
}

export default function OdteForward() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  // The chart is drawn from the first time it comes near the screen: opening Heatseeker with this section open drew
  // it below the fold as the tab mounted (0.9 s of the click back to the tab at CPU 4x, Part H).
  const [seenRef, chartSeen] = useSeenOnce<HTMLDivElement>();
  const setWrap = useCallback((el: HTMLDivElement | null) => { (wrapRef as { current: HTMLDivElement | null }).current = el; seenRef(el); }, [seenRef]);
  const [wrapW, setWrapW] = useState(0);
  const [hoverMin, setHoverMin] = useState<number | null>(null);
  // The dealer-rule path is one of the three projected lines, so it is drawn unless switched off; it stays labelled a heuristic.
  const [showOverlay, setShowOverlay] = useState(true);
  const [showLevels, setShowLevels] = useState(true);

  const { data, isLoading, isError, isFetching, refetch, dataUpdatedAt } = useQuery<OdteResponse>({
    queryKey: ["/api/odte/forward"],
    queryFn: async () => (await apiRequest("GET", "/api/odte/forward?symbol=%24SPX")).json(),
    // A tab in the background stops polling. Coming back to it reads again at once instead of waiting
    // out the interval with the old read on screen.
    refetchInterval: 60_000, staleTime: 30_000, refetchOnWindowFocus: true,
  });
  // The clock the read is judged against: a read that stopped refreshing must stop being shown as current
  // even if nothing else re-renders the panel.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 15_000);
    const onShow = () => { if (document.visibilityState === "visible") setNowMs(Date.now()); };
    document.addEventListener("visibilitychange", onShow);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onShow); };
  }, []);
  const fresh = useMemo(() => forwardFreshness(data ? { asOf: data.asOf, receivedAtMs: dataUpdatedAt, expiry: data.expiry, horizon: data.wiener?.horizon ?? null } : null, nowMs), [data, dataUpdatedAt, nowMs]);
  const outOfDate = !!data && fresh.state === "out_of_date";
  // One read per check of the clock while out of date; a failed read shows the request-failed state.
  useEffect(() => {
    // Only an old read is worth re-reading early; a fresh read on the wrong expiry would come back the same.
    if (outOfDate && fresh.ageMs != null && fresh.ageMs > 60_000 && !isFetching && !isError) void refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outOfDate, nowMs]);
  const { data: ledger } = useQuery<LedgerResp>({
    queryKey: ["/api/odte/map/ledger", "$SPX"],
    queryFn: async () => (await apiRequest("GET", "/api/odte/map/ledger?symbol=%24SPX")).json(),
    staleTime: 10 * 60_000,
  });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    // The width comes from the observer's first report (it reports on observe), not from getBoundingClientRect: that
    // made the browser restyle and lay out the whole page on every new map (1.2 s in 15 s at 390 px, CPU 4x slower).
    const ro = new ResizeObserver((es) => setWrapW(es[0].contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [data]);

  const w = data?.wiener;
  const ok = w?.state === "ok";
  // Chart geometry in ET minutes: from the open (today's path) or the band start, to the close.
  const geo = useMemo(() => {
    if (!data || !w || !ok || !w.bands.length) return null;
    const startAbs = data.session.state === "intraday" ? Number(w.bands[0].et.slice(0, 2)) * 60 + Number(w.bands[0].et.slice(3)) : OPEN;
    const endAbs = startAbs + w.minutesLeft;
    const path = w.horizon === "rest_of_today" ? (data.todayPath ?? []) : [];
    const x0 = path.length ? Math.min(OPEN, path[0].min) : startAbs;
    return { startAbs, endAbs, x0, path };
  }, [data, w, ok]);

  // The centre of the close, three ways (shared/odteProjection.ts): each is the middle of a distribution
  // read from a different source, none a call on direction. A read its source does not stand behind is
  // not drawn, and the reason is shown instead.
  const proj = useMemo(() => {
    if (!data || !w || !ok || !w.bands.length) return null;
    return projectedClose({
      spot: w.spot, walkMedian: w.bands[w.bands.length - 1].q.p50, sessionState: data.session.state,
      implied: data.impliedClose, forwardMinusSpot: data.closeComparison?.forwardMinusSpot ?? null,
      dealerEnd: data.path?.length ? data.path[data.path.length - 1].median : null, gexValid: data.gexValid,
    });
  }, [data, w, ok]);
  const drawImplied = proj?.implied?.draw ? proj.implied.end : null;
  const drawDealer = showOverlay && proj?.dealer ? proj.dealer.end : null;

  const H = 360;
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !data || !w || !ok || !geo || wrapW < 80) return;
    const dpr = window.devicePixelRatio || 1;
    const W = wrapW;
    cv.width = W * dpr; cv.height = H * dpr;
    cv.style.width = `${W}px`; cv.style.height = `${H}px`;
    // Sized as soon as its box is known, drawn once it is near the screen: left unsized it is the browser's blank
    // 300 x 150 stretched over the card (CI job 161676138741, 2,352 px wide).
    if (!chartSeen) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const wide = W >= 640;
    const histW = wide ? 70 : 0;
    const padL = 6, padR = 70 + histW, padT = 12, padB = 22;
    const iw = W - padL - padR, ih = H - padT - padB;
    const last = w.bands[w.bands.length - 1].q;
    let lo = Math.min(last.p025, w.spot ?? Infinity), hi = Math.max(last.p975, w.spot ?? -Infinity);
    // Keep the projected end points on the chart even when one sits outside the 95% band.
    for (const v of [drawImplied, drawDealer]) if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (const p of geo.path) { lo = Math.min(lo, p.close); hi = Math.max(hi, p.close); }
    const pad = (hi - lo || 1) * 0.06;
    lo -= pad; hi += pad;
    const X = (abs: number) => padL + iw * ((abs - geo.x0) / Math.max(1, geo.endAbs - geo.x0));
    const Y = (v: number) => padT + ih * (1 - (v - lo) / (hi - lo));

    // Time grid: a gridline every hour; a label only every `step` hours, where a label fits (390 px drew
    // "10:00 AM" over "11:00 AM"), each kept inside the plot (shared/chartLabels.ts hourAxisLabels).
    ctx.font = "10px ui-monospace, monospace";
    ctx.fillStyle = "rgba(148,163,184,0.75)";
    ctx.strokeStyle = "rgba(148,163,184,0.10)";
    ctx.textAlign = "center";
    const hourTicks: Array<{ x: number; text: string; width: number }> = [];
    for (let m = Math.ceil(geo.x0 / 60) * 60; m <= geo.endAbs; m += 60) {
      const x = X(m);
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + ih); ctx.stroke();
      hourTicks.push({ x, text: hhmm(m), width: ctx.measureText(hhmm(m)).width });
    }
    const pxPerHour = (iw * 60) / Math.max(1, geo.endAbs - geo.x0);
    for (const l of hourAxisLabels(hourTicks, pxPerHour, ctx.measureText("12:00 PM").width, padL, padL + iw)) ctx.fillText(l.text, l.x, H - 6);

    // bands (outer to inner)
    const fillBand = (a: BandKey, b: BandKey, alpha: number) => {
      ctx.beginPath();
      w.bands.forEach((pt, i) => { const x = X(geo.startAbs + pt.minute), y = Y(pt.q[b]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      for (let i = w.bands.length - 1; i >= 0; i--) ctx.lineTo(X(geo.startAbs + w.bands[i].minute), Y(w.bands[i].q[a]));
      ctx.closePath();
      ctx.fillStyle = `rgba(79,209,232,${alpha})`;
      ctx.fill();
    };
    fillBand("p025", "p975", 0.07);
    fillBand("p10", "p90", 0.10);
    fillBand("p25", "p75", 0.14);
    // Projected line 1: the random walk's centre (solid cyan). Flat at the current price: zero drift.
    ctx.strokeStyle = "rgba(79,209,232,0.95)"; ctx.lineWidth = 2;
    ctx.beginPath();
    w.bands.forEach((pt, i) => { const x = X(geo.startAbs + pt.minute), y = Y(pt.q.p50); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke();
    // Projected line 2: the options chain's own centre of the close (long-dashed amber). Only the end point
    // is read from the chain, so the line to it is dashed and drawn straight; live session only.
    if (proj && drawImplied != null) {
      ctx.strokeStyle = "rgba(251,191,36,0.95)"; ctx.lineWidth = 2; ctx.setLineDash([9, 5]);
      ctx.beginPath(); ctx.moveTo(X(geo.startAbs), Y(proj.spot)); ctx.lineTo(X(geo.endAbs), Y(drawImplied)); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.lineWidth = 1;

    // Projected line 3: the dealer-rule path (dotted pink, heuristic, not graded); not drawn without priced gamma.
    if (drawDealer != null && data.path?.length) {
      ctx.strokeStyle = "rgba(244,114,182,0.95)"; ctx.setLineDash([2, 3]); ctx.lineWidth = 1.6;
      ctx.beginPath();
      data.path.forEach((pt, i) => { const x = X(geo.startAbs + pt.minute), y = Y(pt.median); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
    }

    // today's path so far
    if (geo.path.length > 1) {
      ctx.strokeStyle = "rgba(226,232,240,0.9)"; ctx.lineWidth = 1.4;
      ctx.beginPath();
      // A 5-minute bar's close is plotted at the bar's end.
      geo.path.forEach((p, i) => { const x = X(p.min + 5), y = Y(p.close); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke();
    }

    // levels inside the window, tags on the right with touch odds (stacked without overlap, kept inside the plot)
    const tags: Array<{ y: number; text: string; color: string }> = [];
    for (const L of w.levels) {
      if (L.price < lo || L.price > hi) continue;
      const y = Y(L.price), color = KIND_COLOR[L.kind] ?? "#94a3b8";
      ctx.strokeStyle = color; ctx.globalAlpha = L.touchedToday ? 0.25 : 0.5; ctx.setLineDash(L.touchedToday ? [2, 4] : [6, 4]);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + iw, y); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
      tags.push({ y, color, text: `${Math.round(L.price)} ${L.side === "at" ? "at" : pct(L.pTouch)}` });
    }
    tags.sort((a, b) => a.y - b.y);
    const TAG_H = 13;
    for (let i = 1; i < tags.length; i++) if (tags[i].y < tags[i - 1].y + TAG_H) tags[i].y = tags[i - 1].y + TAG_H;
    // Second pass upward so a stack pushed past the bottom does not pile on itself.
    for (let i = tags.length - 1; i >= 0; i--) {
      const cap = i === tags.length - 1 ? padT + ih : tags[i + 1].y - TAG_H;
      if (tags[i].y > cap) tags[i].y = cap;
    }
    ctx.font = "10px ui-monospace, monospace"; ctx.textAlign = "left";
    for (const t of tags) {
      const y = t.y;
      ctx.fillStyle = t.color; ctx.globalAlpha = 0.9; ctx.fillRect(padL + iw + histW + 3, y - 6, 64, 12); ctx.globalAlpha = 1;
      ctx.fillStyle = "#0a0a0a"; ctx.fillText(t.text, padL + iw + histW + 5, y + 3.5);
    }

    // close distributions beside the plot (wide screens): the random walk's
    // (cyan, filled) and the chain's own (amber outline), one scale for both so
    // the shapes are comparable by eye.
    if (wide) {
      const inner = w.closeDist.filter((b) => b.lo != null && b.hi != null);
      const impliedInner = data.impliedClose?.state === "ok" ? data.impliedClose.buckets.filter((b) => b.lo != null && b.hi != null) : [];
      const maxP = Math.max(...inner.map((b) => b.p), ...impliedInner.map((b) => b.p), 1e-9);
      ctx.fillStyle = "rgba(79,209,232,0.55)";
      for (const b of inner) {
        const y1 = Y(b.hi!), y2 = Y(b.lo!);
        if (y2 < padT || y1 > padT + ih) continue;
        ctx.fillRect(padL + iw + 2, y1 + 0.5, (histW - 6) * (b.p / maxP), Math.max(1, y2 - y1 - 1));
      }
      ctx.strokeStyle = "rgba(251,191,36,0.9)"; ctx.lineWidth = 1;
      for (const b of impliedInner) {
        const y1 = Y(b.hi!), y2 = Y(b.lo!);
        if (y2 < padT || y1 > padT + ih) continue;
        ctx.strokeRect(padL + iw + 2.5, y1 + 1, Math.max(0.5, (histW - 6) * (b.p / maxP)), Math.max(1, y2 - y1 - 2));
      }
    }

    // End-point labels for the projected lines, at the close edge of the plot, stacked so they do not overlap.
    if (proj) {
      const ends: Array<{ y: number; text: string; color: string }> = [{ y: Y(proj.walk), text: `walk ${Math.round(proj.walk)}`, color: "rgb(79,209,232)" }];
      if (drawImplied != null) ends.push({ y: Y(drawImplied), text: `options ${Math.round(drawImplied)}`, color: "rgb(251,191,36)" });
      if (drawDealer != null) ends.push({ y: Y(drawDealer), text: `dealer ${Math.round(drawDealer)}`, color: "rgb(244,114,182)" });
      ends.sort((a, b) => a.y - b.y);
      for (let i = 1; i < ends.length; i++) if (ends[i].y < ends[i - 1].y + 12) ends[i].y = ends[i - 1].y + 12;
      ctx.font = "10px ui-monospace, monospace"; ctx.textAlign = "right";
      for (const e of ends) {
        const y = Math.max(padT + 8, Math.min(padT + ih - 2, e.y - 3));
        const tw = ctx.measureText(e.text).width;
        ctx.fillStyle = "rgba(10,10,10,0.75)"; ctx.fillRect(padL + iw - tw - 6, y - 9, tw + 4, 12);
        ctx.fillStyle = e.color; ctx.fillText(e.text, padL + iw - 4, y);
      }
      ctx.textAlign = "left";
    }

    // now / spot
    if (w.spot != null) {
      const x = X(geo.startAbs), y = Y(w.spot);
      ctx.fillStyle = "#fbbf24"; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
    }
    if (hoverMin != null) {
      const x = X(hoverMin);
      ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + ih); ctx.stroke();
    }
  }, [data, w, ok, geo, wrapW, hoverMin, showOverlay, proj, drawImplied, drawDealer, chartSeen]);

  const onMove = (clientX: number | undefined) => {
    if (clientX == null || !geo || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const histW = rect.width >= 640 ? 70 : 0;
    const iw = rect.width - 6 - 70 - histW;
    const abs = geo.x0 + ((clientX - rect.left - 6) / iw) * (geo.endAbs - geo.x0);
    setHoverMin(Math.max(geo.x0, Math.min(geo.endAbs, abs)));
  };
  const readout = useMemo(() => {
    if (hoverMin == null || !w || !geo) return null;
    if (hoverMin < geo.startAbs) {
      const p = [...geo.path].reverse().find((x) => x.min + 5 <= hoverMin);
      return p ? { kind: "path" as const, et: hhmm(p.min + 5), close: p.close } : null;
    }
    const t = hoverMin - geo.startAbs;
    const b = w.bands.reduce((best, x) => (Math.abs(x.minute - t) < Math.abs(best.minute - t) ? x : best), w.bands[0]);
    return { kind: "band" as const, et: hhmm(Number(b.et.slice(0, 2)) * 60 + Number(b.et.slice(3))), q: b.q };
  }, [hoverMin, w, geo]);

  // The panel's full context for the tab's "Copy for AI" text (AiContext.tsx); a state the panel shows in place of
  // the map is registered as that state.
  const fx = data && w && ok && w.bands.length && fresh.state !== "out_of_date" && fresh.state !== "wrong_expiry"
    ? forwardWords(data, w, proj, ledger?.wienerScorecard, showOverlay) : null;
  useAiCard(fx ? fx.card : data && (fresh.state === "out_of_date" || fresh.state === "wrong_expiry")
    ? { id: "odte-forward", order: 80, title: "Path to the close · 0DTE Wiener map", read: `Not shown: ${fresh.reason}.`, states: [fresh.state === "out_of_date" ? "out of date" : "not this session's chain"] }
    : data && w && !ok ? { id: "odte-forward", order: 80, title: "Path to the close · 0DTE Wiener map", read: `Wiener map unavailable: ${w.reason ?? "the forward did not include it"}`, states: ["unavailable"] }
    : null);

  if (isLoading) {
    return (
      <div className="rounded border border-border bg-card/40 p-4 animate-pulse" data-testid="odte-forward-loading">
        <div className="h-4 w-56 bg-muted rounded mb-3" />
        <div className="h-[300px] bg-muted/40 rounded" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="rounded border border-border bg-card/40 p-4 text-xs font-mono text-muted-foreground" data-testid="odte-forward-error">
        0DTE Wiener map unavailable: the 0DTE forward request failed (Schwab sign-in, no 0DTE expiry, or a server error)
      </div>
    );
  }

  if (fresh.state === "out_of_date") {
    return (
      <div className="rounded border border-amber-500/40 bg-card/40 p-3" data-testid="odte-forward-out-of-date">
        <div className="mb-1 text-[11px] font-mono font-bold uppercase tracking-widest text-amber-300">0DTE Wiener map · out of date</div>
        <div className="text-xs leading-relaxed text-muted-foreground">Not shown: {fresh.reason}. {isFetching ? "Reading again now." : ""}</div>
        <CardDetails id="odte-forward-state" className="mt-1" lines={[`A map that old does not describe the price now, so no ranges, odds or countdown are drawn from it. ${isFetching ? "Reading again now." : "It is read again automatically."}`]} />
      </div>
    );
  }
  if (fresh.state === "wrong_expiry") {
    return (
      <div className="rounded border border-amber-500/40 bg-card/40 p-3" data-testid="odte-forward-wrong-expiry">
        <div className="mb-1 text-[11px] font-mono font-bold uppercase tracking-widest text-amber-300">0DTE Wiener map · not this session's chain</div>
        <div className="text-xs leading-relaxed text-muted-foreground">Not shown: {fresh.reason}.</div>
        <CardDetails id="odte-forward-state" className="mt-1" lines={[`The read is recent, but ${fresh.reason}. Ranges, odds and a countdown from another session's chain would not describe this one. It is read again every minute.`]} />
      </div>
    );
  }

  const { session, regime } = data;
  // Straight alpha: the session is a one-word chip here; the full wording ("pre-open, full session") is the
  // first line of the Details and of the AI text.
  const sessionChip = session.state === "intraday" ? `${session.minutesToClose}m left` : session.state === "preopen" ? "pre-open" : "closed";
  const sc = ledger?.wienerScorecard;
  const lastQ = ok && w!.bands.length ? w!.bands[w!.bands.length - 1].q : null;
  const ic = data.impliedClose;

  return (
    <div className="rounded border border-border bg-card/40 p-3" data-testid="odte-forward-panel" data-card="odte-forward">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-cyan-300">0DTE Wiener map</span>
        {w?.horizon === "next_session" && <span className="rounded border border-amber-500/40 px-1.5 py-0.5 text-[11px] font-mono uppercase tracking-wider text-amber-300" data-testid="odte-next-session">next session</span>}
        <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground" title={`expiry ${fullDate(data.expiry)}`} data-testid="odte-expiry">{`${data.symbol} · exp ${shortDate(data.expiry)} · ${sessionChip}`}</span>
        {/* The chain's read time and age stay on the card (phones have no hover): "chain 4:00 PM ET · 11.7h", with the
            day when it is not today. "chain stale" already names the chain, so the note beside it drops the label. */}
        {data.chainStale && <span className="rounded border border-amber-500/40 px-1.5 py-0.5 text-[11px] font-mono uppercase tracking-wider text-amber-300" data-testid="odte-chain-stale">chain stale</span>}
        <AsOfNote asOf={data.chainAsOfMs ?? null} label="chain" compact showLabel={!data.chainStale} />
        <span className={`rounded border px-1.5 py-0.5 text-[11px] font-mono uppercase tracking-wider ${regime === "indeterminate" ? "border-border text-muted-foreground" : regime === "long_gamma" ? "border-lime-500/40 text-lime-400" : "border-red-500/40 text-red-400"}`} data-testid="odte-regime">
          {regime === "indeterminate" ? "side undetermined" : regime === "long_gamma" ? "calmer side" : "bigger-swing side"}
        </span>
      </div>

      {!ok ? (
        <div className="rounded border border-border/60 p-3 text-xs text-muted-foreground" data-testid="odte-wiener-unavailable">
          Wiener map unavailable: {w?.reason ?? "the forward did not include it"}
        </div>
      ) : (
        <>
          {/* The straight read first: where the model puts the close, the typical move and the expected high and low
              left. Clock, expected range, pin, walls and flip, and every sentence about them, are in the Details. */}
          <div className="mb-2 rounded border border-cyan-400/30 bg-cyan-400/5 px-2.5 py-2" data-testid="odte-plain-read">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-cyan-200">Random-walk close</div>
            <div className="font-mono text-lg font-semibold tabular-nums text-foreground" data-testid="odte-close-range">
              50%: {lastQ!.p25}–{lastQ!.p75} <span className="text-muted-foreground">·</span> 80%: {lastQ!.p10}–{lastQ!.p90}
            </div>
            <div className="font-mono text-[12px] tabular-nums text-muted-foreground">
              typical move <span className="text-foreground" data-testid="odte-em-sigma">±{w!.sigmaToClose}</span>
              {w!.expected && <> · high <span className="text-foreground" data-testid="odte-exp-high">{w!.expected.high}</span> · low <span className="text-foreground" data-testid="odte-exp-low">{w!.expected.low}</span> left</>}
            </div>
          </div>

          {/* Two of the three centres of the close, each with its tag; the random walk's centre is the price by
              construction and is drawn on the chart. The sentences behind them are in the Details. */}
          {proj && (
            <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 font-mono text-[12px]" data-testid="odte-projected-close">
              <span className="text-[11px] uppercase tracking-wider text-muted-foreground">Centres</span>
              <span data-testid="odte-proj-implied"><span className="text-amber-300">options</span> {proj.implied
                ? <>{Math.round(proj.implied.end)} <span className="font-sans text-[11px] text-muted-foreground">priced</span>
                  {/* Under half a strike from the price the grid cannot place the median closer than that. */}
                  {proj.implied.withinGrid && <> <span className="font-sans text-[11px] text-amber-300/90" data-testid="odte-proj-no-lean" title="Under half a strike from the price: the strike grid cannot place the median closer than that.">no lean readable</span></>}</>
                : <span className="font-sans text-[11px] text-muted-foreground">not drawn</span>}</span>
              {/* The heuristic tag always sits beside the dealer number; with the line off the whole item is dimmed. */}
              <span data-testid="odte-proj-dealer" data-line={showOverlay ? "on" : "off"} className={showOverlay ? "" : "opacity-50"}><span className="text-pink-300">dealer</span> {proj.dealer
                ? <>{Math.round(proj.dealer.end)}</>
                : <span className="font-sans text-[11px] text-muted-foreground">not drawn</span>}
                {" "}<span className="font-sans text-[11px] text-pink-300/90" data-testid="odte-overlay-note">heuristic</span></span>
            </div>
          )}
          <div
            ref={setWrap}
            className="bc-chart relative touch-pan-y select-none"
            data-bc-chart-host=""
            onMouseMove={(e) => onMove(e.clientX)}
            onMouseLeave={() => setHoverMin(null)}
            onTouchStart={(e) => onMove(e.touches[0]?.clientX)}
            onTouchMove={(e) => onMove(e.touches[0]?.clientX)}
            onTouchEnd={() => setHoverMin(null)}
            data-testid="odte-cone"
            data-no-swipe
            data-word-budget="data"
            role="group"
            aria-label="Today's path so far, the Wiener model's percentile bands to the close, and the projected close lines"
          >
            <canvas ref={canvasRef} role="img" aria-label="0DTE Wiener map chart" style={{ width: "100%", height: H }} />
            {readout && (
              <div className="pointer-events-none absolute left-1 top-1 z-10 rounded border border-border bg-background/95 px-2 py-1 text-[11px] font-mono" data-testid="odte-readout">
                {readout.kind === "path" ? (
                  <div>{readout.et} ET · 5-minute close {readout.close}</div>
                ) : (
                  <>
                    <div className="text-muted-foreground">{readout.et} ET · model percentiles</div>
                    <div>median {readout.q.p50} · 25–75%: {readout.q.p25}–{readout.q.p75}</div>
                    <div>10–90%: {readout.q.p10}–{readout.q.p90} · 2.5–97.5%: {readout.q.p025}–{readout.q.p975}</div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* The two switches (each says its state by its look and aria-pressed / aria-expanded), and the morning odds'
              record as a chip: the count always beside the score, "untested" until enough days are scored. */}
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setShowLevels((v) => !v)} data-ws-fold="" aria-expanded={showLevels} aria-label="Level odds" data-testid="button-toggle-levelmap"
              title={showLevels ? "Hide the level odds" : "Show the level odds"}
              className={`min-h-[44px] rounded border px-3 text-[11px] font-mono uppercase tracking-wider hover:text-foreground ${showLevels ? "border-foreground/40 bg-foreground/10 text-foreground" : "border-border text-muted-foreground"}`}>
              Odds
            </button>
            <button type="button" onClick={() => setShowOverlay((v) => !v)} aria-pressed={showOverlay} data-testid="button-toggle-overlay"
              title={showOverlay ? "Hide the dealer line (a heuristic)" : "Show the dealer line (a heuristic)"}
              className={`min-h-[44px] rounded border px-3 text-[11px] font-mono uppercase tracking-wider hover:text-foreground ${showOverlay ? "border-pink-400/50 bg-pink-400/10 text-pink-200" : "border-border text-muted-foreground"}`}>
              Dealer line
            </button>
            <span className={`font-mono text-[11px] ${sc?.tested ? "text-foreground/85" : "text-amber-300/90"}`} data-testid="odte-wiener-scorecard"
              title="The morning map's touch odds, scored after each close; the full record is in Details.">
              {!sc ? "scorecard unavailable"
                : sc.days === 0 ? "untested · n=0"
                : sc.tested ? `Brier ${sc.touch.brier ?? "n/a"} vs ${sc.touch.brierBaseRate ?? "n/a"} · n=${sc.days}d`
                : `untested · n=${sc.days}d`}
            </span>
          </div>

          {showLevels && <div className="mt-2" data-testid="odte-level-set"><LevelSetChip set="session" takenAtMs={data.chainAsOfMs ?? null} state={data.chainStale ? "stale" : "ok"} expiry={data.expiry} nameOnly testId="odte-level-set-chip" /></div>}
          {showLevels && (
            <div className="mt-2 overflow-x-auto" data-testid="odte-level-map" data-word-budget="data">
              <table className="w-full text-[11px] font-mono lg:w-auto lg:[&_td]:pr-6 lg:[&_th]:pr-6">
                <thead className="text-muted-foreground">
                  <tr className="text-left">
                    <th className="py-1 pr-2 font-normal">Level</th>
                    <th className="py-1 pr-2 font-normal">Price</th>
                    <th className="py-1 pr-2 font-normal">Away</th>
                    <th className="py-1 pr-2 font-normal">Touch by close</th>
                    <th className="py-1 font-normal">Close above</th>
                  </tr>
                </thead>
                <tbody>
                  {w!.levels.map((L) => (
                    <tr key={`${L.kind}-${L.price}`} className="border-t border-border/40" data-testid={`level-${L.kind}-${L.price}`}>
                      <td className="py-1 pr-2"><span className="mr-1 inline-block h-1.5 w-1.5 rounded-full" style={{ background: KIND_COLOR[L.kind] ?? "#94a3b8" }} />{odteLevelName(L)}</td>
                      <td className="py-1 pr-2 tabular-nums">{Math.round(L.price)}</td>
                      <td className="py-1 pr-2 tabular-nums">{L.side === "at" ? "at price" : `${L.distance > 0 ? "+" : ""}${Math.round(L.distance)} (${L.distanceSigma}σ)`}</td>
                      <td className="py-1 pr-2 tabular-nums">{L.side === "at" ? "at price" : pct(L.pTouch)}{L.touchedToday ? <span className="block whitespace-nowrap text-muted-foreground">traded today</span> : ""}</td>
                      <td className="py-1 tabular-nums">{pct(L.pCloseAbove)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-0.5 text-[11px] text-muted-foreground">odds: random-walk model</div>
            </div>
          )}

          {fx && (
            <CardDetails id="odte-forward" lines={fx.details} className="mt-2">
              {/* The chain's own settle, as figures (its sentence is in the lines above). */}
              <div className="font-mono text-[11px]" data-testid="odte-implied-close">
                <span className="uppercase tracking-wider text-amber-300/90">Chain's own settle</span>{" "}
                {ic?.state === "ok" && data.closeComparison
                  ? <>±{ic.sigma} vs walk ±{w!.sigmaToClose} · {Math.round(data.closeComparison.pAboveSpotImplied * 100)}% above price · priced</>
                  : <>not readable: {data.impliedClose?.reason ?? "no chain mids"}. Nothing is drawn in its place.</>}
              </div>
              <div>
                <div className="font-medium text-foreground/85">How to read this</div>
                <ul className="mt-1 list-disc space-y-1 pl-4" data-testid="odte-wiener-guide">
                  {fx.guide.map((g, i) => <li key={i}>{g}</li>)}
                </ul>
              </div>
            </CardDetails>
          )}
        </>
      )}
    </div>
  );
}
