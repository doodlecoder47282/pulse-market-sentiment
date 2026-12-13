// AlertBell.tsx
// The bell in the header opens the Alerts sheet (AlertsSheet.tsx; owner's decision 2026-12-12: the Alerts board with
// iPhone push): level alerts sent and held back, the rules, push on this iPhone, and "Choose levels and limits". The
// desk's own log (every board level a ticker crossed and every rule that armed; shared/alerts.ts, GET /api/alerts) is
// still read and kept in the sheet's "Desk log". New rule arms and index crossings are announced as they arrive (a
// toast; a device notification too if the user allowed one). The bell counts level alerts and desk-log items since
// the sheet was last opened. It reports events; it never says what to do with them.
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { announcement, laterSeen, newLoud, seenOf, unreadCount, validSeen, type AlertItem, type AlertSeen } from "@shared/alerts";
import type { LevelAlertsView } from "@shared/levelAlertWords";
import AlertsSheet, { LEVEL_ALERTS_KEY } from "@/components/AlertsSheet";

interface AlertsPayload {
  asOfMs: number; items: AlertItem[];
  watching: boolean; sessionOpen: boolean; evaluatedAt: number | null; lastTickError: string | null; note: string;
}

// What has been looked at, as the highest storage row id of each kind. Kept in this browser only.
const SEEN_KEY = "batcave.alerts.seen";
const readSeen = (): AlertSeen => {
  try { const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "{}"); return { arm: Number(v?.arm) || 0, hit: Number(v?.hit) || 0 }; } catch { return { arm: 0, hit: 0 }; }
};
const writeSeen = (s: AlertSeen) => { try { localStorage.setItem(SEEN_KEY, JSON.stringify(s)); } catch { /* the count then resets on reload */ } };
// The newest level alert row looked at (its storage id), kept in this browser only.
const LEVEL_SEEN_KEY = "batcave.levelAlerts.seen";
const readLevelSeen = (): number => { try { return Number(localStorage.getItem(LEVEL_SEEN_KEY)) || 0; } catch { return 0; } };
const writeLevelSeen = (n: number) => { try { localStorage.setItem(LEVEL_SEEN_KEY, String(n)); } catch { /* resets on reload */ } };
const when = (ms: number) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric", hour12: true, hour: "numeric", minute: "2-digit" }).format(new Date(ms));
const canNotify = () => typeof window !== "undefined" && "Notification" in window;
const permission = (): string => { try { return canNotify() ? Notification.permission : "unsupported"; } catch { return "unsupported"; } };

export default function AlertBell() {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<AlertSeen>(readSeen);
  const [perm, setPerm] = useState<string>(permission);
  const [levelSeen, setLevelSeen] = useState<number>(readLevelSeen);
  // The mark of the previous read (it only moves forward) and when each level was last announced.
  const prev = useRef<AlertSeen | null>(null);
  const said = useRef<Record<string, number>>({});
  const btn = useRef<HTMLButtonElement | null>(null);

  const q = useQuery<AlertsPayload>({
    queryKey: ["/api/alerts"],
    queryFn: async () => (await apiRequest("GET", "/api/alerts")).json(),
    // Keeps reading with the tab in the background: that is when an announcement is worth most.
    refetchInterval: 60_000, refetchIntervalInBackground: true, staleTime: 30_000, refetchOnWindowFocus: true, retry: false,
  });
  const items = q.data?.items ?? [];
  // The level alerts (same key as the sheet, so one request): sent and held, for the count on the bell.
  const lv = useQuery<LevelAlertsView>({
    queryKey: LEVEL_ALERTS_KEY,
    queryFn: async () => (await apiRequest("GET", "/api/level-alerts")).json(),
    refetchInterval: 60_000, refetchIntervalInBackground: true, staleTime: 30_000, retry: false,
  });
  const levelRows = lv.data && !lv.data.sample ? [...lv.data.sent, ...lv.data.held] : [];
  const levelTop = levelRows.reduce((m, r) => Math.max(m, r.id), 0);

  // Announce what is new since the previous read. The first read after opening the app is history, not news.
  useEffect(() => {
    if (!q.data) return;
    const fresh = newLoud(q.data.items, prev.current, said.current);
    const now = seenOf(q.data.items);
    prev.current = prev.current ? laterSeen(prev.current, now) : now;
    for (const f of fresh) said.current[f.subject] = f.at;
    // A mark left over from a log that has since been reset would hide everything: drop it.
    setSeen((s) => { const v = validSeen(s, q.data!.items); if (v.arm !== s.arm || v.hit !== s.hit) writeSeen(v); return v.arm !== s.arm || v.hit !== s.hit ? v : s; });
    const say = announcement(fresh);
    if (!say) return;
    toast({ title: say.title, description: say.text });
    if (permission() === "granted" && document.visibilityState !== "visible") {
      try { new Notification(say.title, { body: say.text, tag: "batcave-alert" }); } catch { /* some browsers only allow these from a service worker */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data]);

  const unread = unreadCount(items, seen) + levelRows.filter((r) => r.id > levelSeen && r.status === "sent").length;
  const setSheet = (next: boolean) => {
    setOpen(next);
    if (next && items.length) { const mark = laterSeen(seen, seenOf(items)); writeSeen(mark); setSeen(mark); }
    if (next && levelTop > levelSeen) { writeLevelSeen(levelTop); setLevelSeen(levelTop); }
    if (!next) btn.current?.focus();
  };
  const toggle = () => setSheet(!open);
  const allow = async () => {
    if (!canNotify()) return;
    // Older Safari takes a callback and returns nothing: read the permission afterwards either way.
    try { await Notification.requestPermission(); } catch { /* read below */ }
    setPerm(permission());
  };

  const watching = !!q.data?.watching;
  const state = q.isError ? "the alert feed could not be read (the request failed)"
    : !q.data ? "reading"
    : q.data.lastTickError ? `the desk's last check failed: ${q.data.lastTickError}`
    : !watching ? "the desk is not watching (the level watch is not running)"
    : q.data.sessionOpen ? `watching now, last check ${q.data.evaluatedAt ? when(q.data.evaluatedAt) : "not yet"} ET`
    : "outside the regular session: nothing is watched until the next open";
  const empty = q.isError ? "Not read, so this is not a list of no alerts."
    : !q.data ? "Reading."
    : !watching ? "Nothing is logged, and the level watch is not running, so nothing is being logged."
    : "Nothing logged yet: no board level crossed and no rule armed since the desk started watching.";

  return (
    <>
      <button
        ref={btn} type="button" onClick={toggle} title="Alerts" aria-label={unread ? `Alerts, ${unread} new` : "Alerts"} aria-expanded={open} aria-haspopup="dialog"
        className="relative flex shrink-0 items-center justify-center rounded-md border border-border/60 h-11 w-11 sm:w-auto sm:px-2 lg:h-auto lg:p-1.5 text-muted-foreground transition hover:border-border hover:text-foreground"
        data-testid="button-alerts"
      >
        <Bell className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-amber-500 px-1 text-center font-mono text-[11px] font-bold leading-[18px] text-black" data-testid="alerts-unread">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      <AlertsSheet
        open={open}
        onOpenChange={setSheet}
        desk={{
          items, state, empty, note: q.data?.note ?? null, when,
          notify: (
            <>
              {perm === "default" && (
                <button type="button" onClick={allow} className="mt-2 block min-h-[44px] w-full rounded-xl border border-border/60 px-3 py-2 text-left text-[13px] text-foreground hover:border-border" data-testid="alerts-allow">
                  Also notify on this device when the tab is in the background
                </button>
              )}
              {perm === "granted" && <div className="mt-1">Device notifications are on for this browser while the app is open in a tab.</div>}
              {perm === "denied" && <div className="mt-1">Device notifications are blocked for this site in the browser's settings; alerts still show here.</div>}
            </>
          ),
        }}
      />
    </>
  );
}
