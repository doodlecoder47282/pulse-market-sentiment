/**
 * IntoCloseCard.tsx: "Into the close" (owner, 2026-12-07: "We need to see the magnet and where MOC will
 * close at so pin"). From 60 minutes before the close on a session day: today's magnet (the pin level of
 * today's expiry), how far it is from the price, whether it is inside the move options still price for the
 * time left, and that move as a band around the price. After the close: the close against the magnet saved
 * 30 minutes before it. Before the card's hour, and on a day with no session: one quiet line.
 *
 * The words and every state are shared/intoClose.ts. The live numbers come from the map the Signals card
 * already fetches (same react-query key, no second request); the saved row and the record come from
 * /api/odte/into-close. The card never says where the close is: it shows the magnet and the priced band.
 * Used on the Signals tab and on the Trade Desk.
 */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import DefineLevel from "@/components/DefineLevel";
import type { OdteMap } from "@shared/odteMap";
import { etDate } from "@shared/exchangeCalendar";
import { preopenIsLastSession } from "@shared/todayPlan";
import { lastGoodText } from "@shared/snipr";
import { closeClock, intoClose, CLOSE_MAGNET_NAME, type IntoCloseRecord, type IntoCloseRow } from "@shared/intoClose";

type MapResp = OdteMap & { dataFacts?: { fetchedAtMs?: number | null } | null };
type View = { today: IntoCloseRow | null; previous: IntoCloseRow | null; record: IntoCloseRecord; kept: boolean };

export default function IntoCloseCard({ symbol = "$SPX", active = true, only, testId = "into-close" }: {
  symbol?: string;
  active?: boolean;
  /** Draw only the card, or only the quiet line. Left out, whichever applies is drawn. */
  only?: "card" | "line";
  testId?: string;
}) {
  // The state turns on the clock (the card's hour, the close), so the card re-reads it twice a minute.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNowMs(Date.now());
    const t = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, [active]);

  const phase = closeClock(nowMs).phase;
  const needsMap = phase === "live" || phase === "closed";
  const q = useQuery<MapResp>({
    queryKey: ["/api/odte/map", symbol],
    queryFn: async () => (await apiRequest("GET", `/api/odte/map?symbol=${encodeURIComponent(symbol)}`)).json(),
    enabled: active && needsMap,
    refetchInterval: active && phase === "live" ? 60_000 : false,
    staleTime: 30_000,
    retry: false,
  });
  const v = useQuery<View>({
    queryKey: ["/api/odte/into-close"],
    queryFn: async () => (await apiRequest("GET", "/api/odte/into-close")).json(),
    enabled: active,
    refetchInterval: active && phase !== "before" ? 5 * 60_000 : false,
    staleTime: 60_000,
    retry: false,
  });

  const m = q.data;
  // The same test the Signals card uses for "current", plus: the expiry must be today's.
  const fetchedAt = m?.dataFacts?.fetchedAtMs ?? m?.chainAsOfMs ?? null;
  const staleWhy = !m ? (q.isError ? "the option map could not be read" : "the option map has not been read yet")
    : m.dataState === "no_gex" ? "the option map is not priced"
    : m.dataState === "stale" ? "the last refresh failed"
    : m.dataState === "stale_session" || preopenIsLastSession(m.session?.state, fetchedAt, nowMs) ? "it is from the last session"
    : m.expiry !== etDate(nowMs) ? "the nearest expiry is not today's"
    : null;

  const r = intoClose({
    nowMs,
    price: m?.spot ?? null, pin: m?.landmarks?.pin ?? null, move: m?.range?.straddle ?? null,
    current: staleWhy == null, staleWhy, lastGood: m ? lastGoodText(fetchedAt) : null,
    today: v.data?.today ?? null, previous: v.data?.previous ?? null, record: v.data?.record ?? null,
  });

  if (r.show === "line") {
    if (only === "card") return null;
    return <p className="px-1 text-xs text-muted-foreground" data-testid={`${testId}-line`} data-state={r.state}>{r.read}</p>;
  }
  if (only === "line") return null;

  // While the first read is on its way (the map before the close, the saved row after it) the card holds about
  // the height it is going to have (so the Signals card under it moves little when the read lands) and says so; it names no level. A saved row that could not be read is said as that, never as "no row".
  const waiting = r.state === "closed" ? v.isLoading : q.isLoading;
  const read = r.state === "closed" && v.isError ? "The session has closed. Today's saved row could not be read, so the close is not set against the magnet here." : r.read;
  const record = v.isLoading ? "Record: being read." : v.isError ? "Record: could not be read." : v.data && !v.data.kept ? "Record: none is kept in this edition." : r.record;
  return (
    <section className="bc-surface bc-card bc-close" data-testid={`${testId}-card`} data-state={waiting ? "loading" : r.state} aria-label="Into the close">
      <div className="bc-snipr-head">
        <span className="bc-poster bc-snipr-tag">Into the close</span>
        <p className="bc-snipr-line" data-testid={`${testId}-clock`}>{r.clock}</p>
      </div>
      {waiting ? (
        <p className={`bc-close-read ${r.state === "closed" ? "min-h-[118px]" : "min-h-[190px]"}`} data-testid={`${testId}-read`}>{r.state === "closed" ? "Reading today's saved row." : "Reading today's option map."}</p>
      ) : (
        <>
          <div className="bc-close-main">
            <div className="bc-close-name">
              {r.numberIsMagnet ? (
                // The name and its note are one tap target: what the magnet is, where the number comes from, what it is not.
                <DefineLevel wrap label={CLOSE_MAGNET_NAME} value={r.number}>
                  <span className="bc-poster bc-row-name" data-testid={`${testId}-headline`}>{r.headline}</span>
                  {r.sub && <span className="bc-row-note" data-testid={`${testId}-sub`}>{r.sub}</span>}
                </DefineLevel>
              ) : (
                <>
                  <span className="bc-poster bc-close-title" data-testid={`${testId}-headline`}>{r.headline}</span>
                  {r.sub && <span className="bc-row-note" data-testid={`${testId}-sub`}>{r.sub}</span>}
                </>
              )}
            </div>
            {r.number && <span className={`bc-poster bc-close-number${r.inside === false || r.state === "closed" ? " bc-close-number--quiet" : ""}`} data-testid={`${testId}-number`}>{r.number}</span>}
          </div>
          {r.band && (
            <div className="bc-bar" data-testid={`${testId}-band`} aria-label={r.band}>
              {/* "Options price A to B for the close": what option prices imply, not where the close is. */}
              <span className="bc-poster bc-bar-name">Options price</span>
              <span className="bc-bar-level">
                <span className="bc-poster bc-bar-price">{r.bandLow} to {r.bandHigh}</span>
                <span className="bc-poster bc-bar-name">for the close</span>
              </span>
            </div>
          )}
          <p className="bc-close-read" data-testid={`${testId}-read`}>{read}</p>
          {r.bandNote && <p className="bc-snipr-limit" data-testid={`${testId}-band-note`}>{r.bandNote}</p>}
          {r.limit && <p className="bc-snipr-limit" data-testid={`${testId}-limit`}>{r.limit}</p>}
          {r.caveat && <p className="bc-snipr-limit" data-testid={`${testId}-caveat`}>{r.caveat}</p>}
        </>
      )}
      <p className="bc-snipr-limit" data-testid={`${testId}-record`}>{record}</p>
    </section>
  );
}
