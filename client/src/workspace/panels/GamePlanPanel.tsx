// The Models tab's Game plan for today (0DTE view) as a Workspace panel: the same query (models/useGamePlan.ts) and
// the same card. S&P 500 only, so it ignores the board ticker (a "market" panel).
import GamePlanCard from "@/components/models/GamePlanCard";
import { useGamePlanQuery } from "@/components/models/useGamePlan";
import LevelsNearPrice from "@/components/levels/LevelsNearPrice";
import type { PanelProps } from "../registry";

export default function GamePlanPanel(_: PanelProps) {
  const q = useGamePlanQuery("daily");
  // Under the plan: every set of levels near the price, read-only, from the level book (owner review 2026-12-20,
  // R-W15). The plan card itself is unchanged.
  return (
    <>
    <GamePlanCard
      plan={q.data}
      failed={q.isError ? String((q.error as any)?.message ?? "the route failed").slice(0, 80) : null}
      loading={q.isLoading}
      viewWord="Today"
    />
    <LevelsNearPrice symbol="$SPX" />
    </>
  );
}
