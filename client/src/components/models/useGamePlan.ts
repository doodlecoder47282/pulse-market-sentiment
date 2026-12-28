// useGamePlan.ts
// The Game plan read (server/gamePlan.ts) for one Models view, used by the Models tab and the Workspace's Game plan
// panel: one query key, so both share one fetch.
import { useQuery } from "@tanstack/react-query";
import { paceOrRetry, readModelsCard } from "@/components/models/modelsReads";
import type { GamePlan } from "@shared/gamePlan";

export type PlanView = "daily" | "weekly" | "monthly" | "quarterly";

export function useGamePlanQuery(view: PlanView, enabled = true) {
  return useQuery<GamePlan>({
    queryKey: ["/api/models/game-plan", view],
    queryFn: readModelsCard<GamePlan>(`/api/models/game-plan?view=${view}`),
    enabled,
    refetchInterval: paceOrRetry(5 * 60_000),
    staleTime: 60_000,
    retry: false,
  });
}
