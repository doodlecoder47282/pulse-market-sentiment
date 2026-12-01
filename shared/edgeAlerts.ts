// Words and rules for the alert strip above the tabs (GlobalEdgeBanner). Three alerts, each a plain
// statement of what was measured. The lines (1.0, 120, 0.3%) are hand-set and none has a record.

export interface EdgeAlertInput {
  vix?: number | null;
  vix9d?: number | null;
  vvix?: number | null;
  ratio9dOver30d?: number | null;
  /** SPY price, on the same scale as the SPY chain's turning point. */
  spot?: number | null;
  /** The SPY option chain's turning point (where the model's net gamma changes sign). */
  zeroGamma?: number | null;
}

export interface EdgeAlertText {
  id: "vix9d-inversion" | "vvix-spike" | "gex-flip";
  tone: "red" | "amber";
  title: string;
  body: string;
}

/** VVIX above this is flagged. Hand-set. */
export const VVIX_ALERT_LINE = 120;
/** Price within this share of the turning point is "at" it. Hand-set. */
export const TURNING_POINT_BAND = 0.003;

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

export function edgeAlerts(i: EdgeAlertInput): EdgeAlertText[] {
  const out: EdgeAlertText[] = [];

  const ratio = num(i.ratio9dOver30d) ? i.ratio9dOver30d
    : num(i.vix9d) && num(i.vix) && i.vix > 0 ? i.vix9d / i.vix : null;
  if (ratio != null && ratio > 1.0) {
    out.push({
      id: "vix9d-inversion",
      tone: "red",
      title: "Near-term fear is above 30-day fear",
      body: `The 9-day fear gauge (VIX9D) is ${ratio.toFixed(2)} times the 30-day gauge (VIX): options covering the next few days are priced for bigger moves than options covering the month.`,
    });
  }

  if (num(i.vvix) && i.vvix > VVIX_ALERT_LINE) {
    out.push({
      id: "vvix-spike",
      tone: "amber",
      title: `VVIX ${i.vvix.toFixed(1)}: options on the fear gauge are expensive`,
      body: `VVIX measures how far the VIX itself is priced to move. It is above ${VVIX_ALERT_LINE} (a hand-set line): options imply bigger swings in the VIX than at lower readings.`,
    });
  }

  if (num(i.spot) && num(i.zeroGamma) && i.spot > 0 && i.zeroGamma > 0 && Math.abs(i.spot - i.zeroGamma) / i.spot < TURNING_POINT_BAND) {
    const side = i.spot >= i.zeroGamma ? "above" : "below";
    out.push({
      id: "gex-flip",
      tone: "amber",
      title: `SPY ${i.spot.toFixed(2)} is at its turning point ${i.zeroGamma.toFixed(2)}`,
      body: `In the model, dealer hedging leans against moves above the turning point (smaller swings) and adds to them below it (bigger swings). SPY is just ${side} it, within 0.3%, so a small move changes sides. This is SPY's own option chain; the SPX turning point on the Today card is worked out separately.`,
    });
  }
  return out;
}
