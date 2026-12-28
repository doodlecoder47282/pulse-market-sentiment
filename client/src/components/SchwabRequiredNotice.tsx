/**
 * One clear notice at the top of a Schwab-fed tab when Schwab is not
 * connected, with the action that fixes it. Panels below still show their own
 * "unavailable" states; this tells a new user why and what to do.
 *
 * `built` (M12, seen 7:15 PM ET: "Connect Schwab to fill this tab" over a model that had built): what the tab below has.
 * True: it is filled, from the last build, so nothing is asked for here; its own badge says how old it is. Null: still
 * reading, so nothing is said yet. False, or left out: the notice follows the sign-in alone, as on the other tabs.
 */
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Status { connected: boolean; needsReauth: boolean }

/** Whether the notice is drawn, and as which of its two forms. Pure. */
export function schwabNoticeKind(status: Status | null | undefined, built?: boolean | null): "connect" | "reconnect" | null {
  // Unknown status: say nothing rather than guess.
  if (!status || (status.connected && !status.needsReauth)) return null;
  if (built === true || built === null) return null;
  return status.connected ? "reconnect" : "connect";
}

export default function SchwabRequiredNotice({ onConnect, what, built }: { onConnect: () => void; what: string; built?: boolean | null }) {
  const { data } = useQuery<Status>({
    queryKey: ["/api/schwab/status"],
    queryFn: async () => (await apiRequest("GET", "/api/schwab/status")).json(),
    refetchInterval: 60_000,
    staleTime: 55_000,
  });
  const kind = schwabNoticeKind(data, built);
  if (!kind) return null;
  const reauth = kind === "reconnect";
  return (
    <div
      className="flex flex-col gap-3 rounded-lg border border-primary/40 bg-primary/5 p-4 sm:flex-row sm:items-center"
      data-testid="schwab-required-notice"
    >
      <Link2 className="hidden h-5 w-5 shrink-0 text-primary sm:block" />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-foreground">
          {reauth ? "Reconnect Schwab to refresh this tab" : "Connect Schwab to fill this tab"}
        </div>
        <div className="text-sm text-muted-foreground">
          This tab runs on {what} from your Schwab account. You sign in on Schwab's own page; Batcave never sees your password.
        </div>
      </div>
      <Button onClick={onConnect} className="min-h-[44px] shrink-0" data-testid="button-connect-schwab">
        {reauth ? "Reconnect Schwab" : "Connect Schwab"}
      </Button>
    </div>
  );
}
