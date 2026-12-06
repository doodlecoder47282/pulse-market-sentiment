// One short line for each extra reading on a ticker's projection (earnings, the two sides, option
// positioning, the sector link). Pure. The card shows these; the full sentence for each, with how it
// is worked out and its limits, sits behind a tap. Every figure here is one the full line also carries.

import { fullDate } from "./fullDate";
import { BALANCED_TILT_PCT, SHARE_LARGE_PCT, SHARE_SMALL_PCT } from "./gexScale";

export interface HeadlineIn {
  earnings?: { date: string; timingLabel: string; typicalPct?: number | null } | null;
  sides?: { state: "ok" | "unknown"; expiry: string | null; downPct: number | null; upPct: number | null } | null;
  gamma?: { tiltPct: number; sharePct: number | null } | null;
  sector?: { fund: string; name: string; beta: number; n: number } | null;
}

export interface Headline { key: "earnings" | "sides" | "gamma" | "sector"; text: string }

export function projectionHeadlines(d: HeadlineIn): Headline[] {
  const out: Headline[] = [];
  if (d.earnings) {
    const when = `Earnings ${fullDate(d.earnings.date)}${d.earnings.timingLabel ? ` (${d.earnings.timingLabel.toLowerCase()})` : ""}`;
    // The typical move is the server's own figure, the one the full line quotes, so the two never differ by rounding.
    const typ = d.earnings.typicalPct;
    out.push({ key: "earnings", text: typ != null && typ > 0 ? `${when}: options price a typical move of about ${typ.toFixed(1)}% for it, up or down.` : `${when}: inside this window; no priced move could be read.` });
  }
  const s = d.sides;
  if (s && s.state === "ok" && s.expiry && s.downPct != null && s.upPct != null && s.upPct > 0) {
    const down = Math.abs(s.downPct), ratio = down / s.upPct;
    const lean = ratio >= 1.1 ? "the down side is priced wider" : ratio <= 1 / 1.1 ? "the up side is priced wider" : "the two sides are priced about even";
    out.push({ key: "sides", text: `By ${fullDate(s.expiry)}, options price a 1 in 10 move of ${down.toFixed(1)}% down against ${s.upPct.toFixed(1)}% up: ${lean}.` });
  }
  else if (s && s.state === "unknown") out.push({ key: "sides", text: "Up side and down side: not read for this expiration (the reason is in the details under the chart)." });
  const g = d.gamma;
  if (g && Number.isFinite(g.tiltPct)) {
    const side = Math.abs(g.tiltPct) < BALANCED_TILT_PCT ? "calls and puts nearly offset" : g.tiltPct > 0 ? "leans to the call side" : "leans to the put side";
    const size = g.sharePct == null ? "" : `, ${g.sharePct < SHARE_SMALL_PCT ? "small" : g.sharePct < SHARE_LARGE_PCT ? "noticeable" : "large"} against a day's trading`;
    out.push({ key: "gamma", text: `Option positioning (a model): ${side}${size}.` });
  }
  if (d.sector && Number.isFinite(d.sector.beta)) out.push({ key: "sector", text: `Moved about ${d.sector.beta.toFixed(2)}% for each 1% in ${d.sector.fund} (${d.sector.name}) over the last ${d.sector.n} sessions.` });
  return out;
}
