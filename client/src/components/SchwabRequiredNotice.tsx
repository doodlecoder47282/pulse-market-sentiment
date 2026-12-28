/**
 * One clear notice at the top of a Schwab-fed tab when Schwab is not
 * connected, with the action that fixes it. Panels below still show their own
 * "unavailable" states; this tells a new user why and what to do.
 *
 * `built` (M12, seen 7:15 PM ET: "Connect Schwab to fill this tab" over a model that had built): what the tab below has.
 * True: it is filled, from the last build, so the big notice is not drawn; one thin line says the feed is off, what the
 * tab still shows, and how to reconnect. Null: still reading, so nothing is said yet. False, or left out: the notice
 * follows the sign-in alone, as on the other tabs.
 */
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Status { connected: boolean; needsReauth: boolean }

/** Whether the notice is drawn, and as which of its three forms. Pure. */
export function schwabNoticeKind(status: Status | null | undefined, built?: boolean | null): "connect" | "reconnect" | "thin" | null {
  // Unknown status: say nothing rather than guess.
  if (!status || (status.connected && !status.needsReauth)) return null;
  if (built === null) return null;
  if (built === true) return "thin";
  return status.connected ? "reconnect" : "connect";
}

export default function SchwabRequiredNotice({ onConnect, what, built, builtLine }: { onConnect: () => void; what: string; built?: boolean | null; /** What the tab still shows, for the thin line: "This SPX model was built 4:10 PM ET, Dec 28, 2026." */ builtLine?: string | null }) {
  const { data } = useQuery<Status>({
    queryKey: ["/api/schwab/status"],
    queryFn: async () => (await apiRequest("GET", "/api/schwab/status")).json(),
    refetchInterval: 60_000,
    staleTime: 55_000,
  });
  const kind = schwabNoticeKind(data, built);
  if (!kind) return null;
  if (kind === "thin") return (
    <div className="flex items-center gap-3 rounded-lg border border-amber-400/30 bg-amber-400/[0.06] px-3 py-1" data-testid="schwab-feed-off">
      <p className="min-w-0 flex-1 text-[13px] leading-snug text-amber-100/90"><span className="font-semibold">Schwab feed is off.</span>{builtLine ? ` ${builtLine}` : ""}</p>
      <button type="button" onClick={onConnect} className="min-h-[44px] shrink-0 px-1 text-[13px] font-semibold text-amber-200 underline underline-offset-4 hover:text-amber-100" data-testid="button-reconnect-schwab">Reconnect</button>
    </div>
  );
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
