// shared/forecastView.ts
//
// What the weekly record card says about a trained forecast (R-M1), in every state. The decision is the server's
// (server/forecastModel.ts, server/forecastTrial.ts); a line is drawn only in the state "passed".
import { etTimeLabel } from "./etTime";
import { fullDate } from "./fullDate";

export interface ForecastToday { lower: number; base: number; upper: number; spot: number; day: string; savedMs: number }
export interface ForecastView {
  state: "none" | "waiting" | "refused" | "passed";
  /** SPX sessions recorded with a morning read and a settled close, and how many a model needs. */
  recorded: number; needed: number;
  /** Of those, the ones whose price could not be checked: a minute bar around the quote is missing. And the ones left out because it did not match. */
  unchecked: number; mismatched: number;
  name: string | null; inputs: string[];
  /** Today's lines; null in every state but "passed". */
  today: ForecastToday | null;
  why: string[]; score: string | null;
}

/** Names of the three lines, lowest first. */
export const FORECAST_LINES = { upper: "Upper", base: "Base", lower: "Lower" } as const;

export function forecastFace(v: ForecastView | null): string {
  if (!v) return "Forecast: not read";
  const so = `${v.recorded} of ${v.needed} sessions recorded`;
  if (v.state === "none") return `Forecast: no model is running here. ${so}.`;
  if (v.state === "waiting") return `Forecast: no model shown. ${so}.`;
  if (v.state === "refused") return "Forecast: no model shown. It did not pass its test.";
  return v.today ? "Forecast: a model's output, SPX close today" : "Forecast: no current read today";
}

export function forecastDetails(v: ForecastView | null): string[] {
  if (!v) return [];
  const rule = `A model is drawn only if, on sessions it never saw, it beats both the option-priced range and no change by more than luck. The sessions are split by time: the first 40 to learn from, at least 20 later ones to judge it. A model that sees later prices is refused.`;
  const have = `${v.recorded} of about ${v.needed} sessions are recorded (an SPX morning read and its settled close).${v.unchecked ? ` The saved price was not checked on ${v.unchecked}: a minute bar around the quote is missing.` : ""}${v.mismatched ? ` ${v.mismatched} left out: the saved price was outside the minute bars around its quote time.` : ""}`;
  if (v.state === "none") return [`Forecast: no model is set up for this card's forecast (the SPX close, from the morning's read). The ML lab is a separate service, and nothing here describes it. A model needs about ${v.needed} recorded sessions first. ${have} No path is drawn, and none is estimated in its place. The priced paths on this tab are option prices, not a model.`, rule];
  return [
    `Forecast model: ${v.name}. Its inputs: ${v.inputs.join(", ") || "not stated"}. ${have}`,
    ...v.why, ...(v.score ? [v.score] : []),
    ...(v.today ? [`Today's lines, a model's output from the ${etTimeLabel(v.today.savedMs)} read of ${fullDate(v.today.day)}: upper ${Math.round(v.today.upper).toLocaleString("en-US")}, base ${Math.round(v.today.base).toLocaleString("en-US")}, lower ${Math.round(v.today.lower).toLocaleString("en-US")}.`] : []),
    rule,
  ];
}
