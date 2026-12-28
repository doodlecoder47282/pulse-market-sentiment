/**
 * IntoCloseCard.tsx: "Into the close" (owner, 2026-12-07: "We need to see the magnet and where MOC will
 * close at so pin"). From 60 minutes before the close on a session day: today's magnet (the pin level of
 * today's expiry), how far it is from the price, whether it is inside the move options still price for the
 * time left, and that move as a band around the price. After the close: the close against the magnet saved
 * 30 minutes before it. Before the card's hour, and on a day with no session: one quiet line.
 *
 * The words and every state are shared/intoClose.ts. The live numbers come from the map the Signals card
 * already fetches (same react-query key, no second request: the one read in tradedesk/deskData.tsx, which on the
 * Trade Desk also keeps this card, the 0DTE map and the chart-levels card on one poll); the saved row and the record come from
 * /api/odte/into-close. The card never says where the close is: it shows the magnet and the priced band.
 * Used on the Signals tab and on the Trade Desk.
 */
import LevelSetChip from "@/components/levels/LevelSetChip";
import { levelCalcWord, levelCalcShort } from "@shared/levelPlainName";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useOdteMapRead } from "@/components/tradedesk/deskData";
import DefineLevel from "@/components/DefineLevel";
import type { OdteMap } from "@shared/odteMap";
import { etDate } from "@shared/exchangeCalendar";
import { preopenIsLastSession } from "@shared/todayPlan";
import { lastGoodText } from "@shared/snipr";
import { closeClock, intoClose, CLOSE_MAGNET_NAME, MAGNET_IS, magnetSourceLine, pinReadAt, type IntoCloseRecord, type IntoCloseRow } from "@shared/intoClose";
import { intoCloseLineChip, intoCloseStateChip } from "@shared/signalsCompact";
import { etTimeLabel } from "@shared/etTime";
import CardDetails from "@/components/CardDetails";

/** The first sentence of a read: "The session has closed." from "The session has closed. The close is not saved yet; ..." */
const firstSentence = (t: string): string => { const m = /^.+?\.(?=\s+[A-Z]|$)/.exec(t.trim()); return m ? m[0] : t; };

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
  const q = useOdteMapRead<MapResp>(symbol, { enabled: active && needsMap, poll: active && phase === "live" });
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

  // Straight alpha (owner, 2026-12-08): before the card's hour the line is one chip ("Into-close read at 3:00 PM");
  // the sentence, with the last session's result, is in its Details, word for word.
  if (r.show === "line") {
    if (only === "card") return null;
    return (
      <div className="flex flex-wrap items-center gap-x-2 px-1 text-xs text-muted-foreground" data-testid={`${testId}-line`} data-state={r.state} data-card={`${testId}-line`}>
        <span className="rounded border border-border/50 px-1.5 py-0.5 text-[11px]" data-testid={`${testId}-line-chip`}>{intoCloseLineChip(r)}</span>
        <CardDetails id={`${testId}-line`} className="!border-t-0 !pt-0 data-[open=1]:basis-full [&>button]:w-auto" lines={[r.read]} ai={{ title: "Into the close", order: 20, read: intoCloseLineChip(r), readAt: etTimeLabel(nowMs), states: [r.state === "no_session" ? "no session today" : "before the card's hour"] }} />
      </div>
    );
  }
  if (only === "line") return null;

  // While the first read is on its way (the map before the close, the saved row after it) the card holds about
  // the height it is going to have (so the Signals card under it moves little when the read lands) and says so; it names no level. A saved row that could not be read is said as that, never as "no row".
  const waiting = r.state === "closed" ? v.isLoading : q.isLoading;
  const read = r.state === "closed" && v.isError ? `The session has closed. Today's saved row could not be read, so the close is not set against the ${levelCalcWord("pin-near-price")} here.` : r.read;
  const stateChip = intoCloseStateChip(r, r.state === "closed" && v.isError);
  const pinAt = pinReadAt(r, fetchedAt, v.data?.today);
  const record = v.isLoading ? "Record: being read." : v.isError ? "Record: could not be read." : v.data && !v.data.kept ? "Record: none is kept in this edition." : r.record;
  return (
    <section className="bc-surface bc-card bc-close" data-testid={`${testId}-card`} data-card={`${testId}-card`} data-state={waiting ? "loading" : r.state} aria-label="Into the close">
      <div className="bc-snipr-head">
        <span className="bc-poster bc-snipr-tag">Into the close</span>
        <p className="bc-snipr-line" data-testid={`${testId}-clock`}>{r.clock}</p>
      </div>
      {waiting ? (
        <p className={`bc-close-read ${r.state === "closed" ? "min-h-[118px]" : "min-h-[228px]"}`} data-testid={`${testId}-read`}>{r.state === "closed" ? "Reading today's saved row." : "Reading today's option map."}</p>
      ) : (
        <>
          {/* No number beside the headline (after the close with no saved close): the row is as tall as its words. */}
          <div className={`bc-close-main${r.number ? "" : " !min-h-0"}`}>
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
          {/* The read repeats the headline and the line under it when there is one; then only its first sentence
              stands here when there is none. After the close it is not drawn: the headline, the clock and the chip say
              it, and the card stays short above the Today card. The whole read is in the Details. */}
          {!r.sub && r.state !== "closed" && <p className="bc-close-read" data-testid={`${testId}-read`} title={read}>{firstSentence(read)}</p>}
          {/* What a magnet is, on the face in every state (owner review, December 20, 2026, R-S1). The word is the tap for
              the whole definition: where the number comes from and what it is not. */}
          {r.what && (
            <p className="m-0 text-[13px] font-medium leading-[1.4] text-[#D8CFC0]" data-testid={`${testId}-what`}>
              <DefineLevel label={CLOSE_MAGNET_NAME} value={r.numberIsMagnet ? r.number : undefined}>{levelCalcShort("pin-near-price")}</DefineLevel>{r.what.slice(levelCalcShort("pin-near-price").length)}
            </p>
          )}
          {pinAt != null && <div className="mt-1.5" data-testid={`${testId}-set`}><LevelSetChip set="session" takenAtMs={pinAt} nameOnly testId={`${testId}-set-chip`} /></div>}
          {stateChip && <p className="mt-1"><span className="rounded border border-amber-500/40 px-1.5 py-0.5 text-[11px] text-amber-300" data-testid={`${testId}-state-chip`}>{stateChip}</span></p>}
        </>
      )}
      {/* Straight alpha (owner, 2026-12-08): the full read, the band's note, the limit, the caveat and the record
          are in the card's one Details, word for word. */}
      <CardDetails id={`${testId}-card`} className="mt-2" lines={waiting ? [record] : [read, r.what && !read.includes(MAGNET_IS) ? MAGNET_IS : null, r.what ? magnetSourceLine(m?.levelCheck ?? null, r.state === "live") : null, r.bandNote, r.limit, r.caveat, record]} ai={{
        title: "Into the close", order: 5, read: waiting ? "being read" : [r.headline, r.number, r.sub, r.band, r.what].filter(Boolean).join(" · "),
        readAt: etTimeLabel(nowMs), states: [r.clock, waiting ? "loading" : r.state === "live_not_current" ? "data not current" : r.state === "closed" ? "closed" : null, waiting ? null : stateChip].filter((x): x is string => !!x),
      }} />
    </section>
  );
}
