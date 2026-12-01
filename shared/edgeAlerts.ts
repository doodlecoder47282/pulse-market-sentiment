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
      body: `The 9-day fear gauge (VIX9D) is ${ratio.toFixed(3)} times the 30-day gauge (VIX): options covering the next 9 days are priced for bigger day-to-day swings than options covering the next 30 days.`,
    });
  }

  if (num(i.vvix) && i.vvix > VVIX_ALERT_LINE) {
    out.push({
      id: "vvix-spike",
      tone: "amber",
      title: `VVIX ${i.vvix.toFixed(1)}: options price large swings in the VIX`,
      body: `VVIX measures how far the VIX itself is priced to move. It is above ${VVIX_ALERT_LINE} (a hand-set line): options imply bigger swings in the VIX than at lower readings.`,
    });
  }

  if (num(i.spot) && num(i.zeroGamma) && i.spot > 0 && i.zeroGamma > 0 && Math.abs(i.spot - i.zeroGamma) / i.spot < TURNING_POINT_BAND) {
    // No "above is calm, below is not": the turning point is the sign change nearest the price, and a
    // profile that crosses zero more than once can run either way through it.
    out.push({
      id: "gex-flip",
      tone: "amber",
      title: `SPY ${i.spot.toFixed(2)} is at its turning point ${i.zeroGamma.toFixed(2)}`,
      body: "The turning point is where the model's net gamma changes sign: on one side dealer hedging leans against moves (smaller swings), on the other it adds to them (bigger swings). SPY is within 0.3% of it, so a small move can change sides. This is from SPY's own option chain (expiries to 45 days); the SPX turning point on the Today card comes from the SPX chain's nearest expiry.",
    });
  }
  return out;
}
