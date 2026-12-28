// server/forecastModel.ts
//
// The slot a trained forecast would fill, and what the Models card says about it (R-M1). It is empty: no model is
// set here, and nothing here starts one (the ML lab, ml_service, is another service and is not described here). A model is added by setting MODEL, in a pull request that
// states its running cost (AGENTS.md, "Forward model on the Models tab"); server/forecastTrial.ts then decides on the
// recorded sessions whether its lines may be drawn. Until it passes, no line is drawn and the card says why.
import { fullDate } from "../shared/fullDate";
import type { ForecastView } from "../shared/forecastView";
import { SESSIONS_NEEDED, judge, linesToday, usableSessions, type MakeModel, type TrialSession } from "./forecastTrial";

export const MODEL: MakeModel | null = null;

export function forecastView(record: readonly TrialSession[], today: Omit<TrialSession, "close"> | null, make: MakeModel | null = MODEL, checked: { unchecked: number; mismatched: number } = { unchecked: 0, mismatched: 0 }): ForecastView {
  const model = make ? make() : null;
  const recorded = usableSessions(record).length;
  const base = { recorded, needed: SESSIONS_NEEDED, ...checked, name: model ? `${model.name}, version ${model.version}` : null, inputs: model ? [...model.inputWords] : [], today: null, why: [] as string[], score: null as string | null };
  if (!model || !make) return { ...base, state: "none" };
  const v = judge(make, record);
  if (v.state === "too few sessions") return { ...base, state: "waiting", why: v.why };
  const score = v.against.length ? `Judged on ${v.judged} sessions it never saw (n=${v.judged}), ${fullDate(v.from!)} to ${fullDate(v.to!)}: ${v.against.map((a) => `${Math.abs(a.better * 100).toFixed(1)}% ${a.better >= 0 ? "less" : "more"} error than ${a.name}`).join(", ")}; ${v.inside} of ${v.judged} closes inside its outer lines, where half would be right.` : null;
  if (v.state === "refused") return { ...base, state: "refused", why: v.why, score };
  const l = today ? linesToday(make, record, today) : null;
  return { ...base, state: "passed", score, today: l && today ? { ...l, spot: today.spot, day: today.day, savedMs: today.savedMs } : null, why: l ? [] : ["No current morning read is saved for today, so no line is drawn."] };
}
