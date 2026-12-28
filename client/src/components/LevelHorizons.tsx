// Option levels for one ticker over the set of expiries the reader picks: same day, 1 week, 1 month, 1 year (owner review,
// Dec 20, 2026, R-C6), or one expiry of their own (R-C23: "they should be able to see levels for the date that they
// want"). The three levels of the Chart tab's outlook card. A horizon comes from /api/level-horizons, one expiry from the
// shared level book (/api/level-book?expiry=); each carries its own set chip. Later dates and the year are read only when
// asked for (one wider Schwab read, held).
import { readState } from "@/lib/readState";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { etDayTimeLabel } from "@shared/etTime";
import { fullDate } from "@shared/fullDate";
import { wordCount } from "@shared/aiContext";
import { levelSetChip } from "@shared/levelBook";
import { levelCalcName, levelCalcWord } from "@shared/levelPlainName";
import { useHorizonRecord } from "@/components/useMorningRecord";
import LevelSetChip from "@/components/levels/LevelSetChip";
import { horizonBasis, levelsBlockText, thinNote, tileDistance, LEVELS_BASIS, LEVELS_NOT_READ, THIN_CHIP, TILE_CALCS, HORIZON_DTE, HORIZON_KEYS, HORIZON_LABEL, HORIZON_NOTES, LATER_EXPIRIES, PICK_EXPIRY, type HorizonKey, type HorizonLevels, type LevelHorizonsResponse, type PickedExpiryResponse } from "@shared/levelHorizons";

const px = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: n >= 1000 ? 0 : 2, maximumFractionDigits: 2 });
const LATER = "later";

/** The levels on the tiles now, for a card that draws them again (the outlook card's range bar). */
export interface ShownLevels { /** The words this block shows with its Details closed: they count in the card's budget. */ words: number; spot: number | null; above: number | null; turn: number | null; below: number | null }

export default function LevelHorizons({ ticker, onShown }: { ticker: string; onShown?: (l: ShownLevels) => void }) {
  const record = useHorizonRecord(ticker);
  const [key, setKey] = useState<HorizonKey | "expiry">("month");
  const [expiry, setExpiry] = useState<string | null>(null);
  const [later, setLater] = useState(false);
  // Another ticker lists other dates: back to the 1 month set, and no wider read for it until asked.
  useEffect(() => { setKey("month"); setExpiry(null); setLater(false); }, [ticker]);
  const year = key === "year" || later;
  const q = useQuery<LevelHorizonsResponse>({
    queryKey: ["/api/level-horizons", ticker, year],
    queryFn: async () => (await apiRequest("GET", `/api/level-horizons?symbol=${encodeURIComponent(ticker)}${year ? "&year=1" : ""}`)).json(),
    // The month view stays up while the year is read; never another ticker's levels.
    placeholderData: (prev) => (prev && prev.symbol === ticker.replace(/^\$/, "").toUpperCase() ? prev : undefined),
    staleTime: 2 * 60_000,
    refetchInterval: 5 * 60_000,
    retry: false,
  });
  const one = useQuery<PickedExpiryResponse>({
    queryKey: ["/api/level-book", ticker, "expiry", expiry],
    queryFn: async () => (await apiRequest("GET", `/api/level-book?symbol=${encodeURIComponent(ticker)}&expiry=${expiry}`)).json(),
    enabled: key === "expiry" && expiry != null,
    staleTime: 2 * 60_000,
    refetchInterval: 5 * 60_000,
    retry: false,
  });
  const picked = key === "expiry", d = q.data;
  const h: HorizonLevels | null = picked ? one.data?.levels ?? null : d?.horizons.find((x) => x.key === key) ?? null;
  const spot = picked ? one.data?.set.spot ?? d?.spot ?? null : d?.spot ?? null;
  const failed = picked ? one.isError : q.isError, waiting = picked ? !one.data : !d || (!h && q.isFetching);
  const ok = !failed && h?.state === "ok";
  const above = ok ? h!.ceiling : null, turn = ok ? h!.turningPoint : null, below = ok ? h!.floor : null;
  // The 1 month set is the Chart banner's 45-day set; every other pick is a set of its own, and the year has its own read.
  const chip = { set: picked ? "pickedExpiry" as const : key === "month" ? "month45" as const : "horizon" as const,
    at: picked ? one.data?.set.takenAtMs ?? null : key === "year" ? d?.yearReadAtMs ?? d?.readAtMs ?? null : d?.readAtMs ?? null,
    state: (picked ? one.data?.set.state : key === "year" && d?.yearReadAtMs !== undefined ? d?.yearState : d?.readState) ?? "ok" as const };
  const note = ok ? thinNote(h!) : null, value = (v: number | null) => (v != null ? px(v) : "none");
  const words = wordCount(levelsBlockText({ picked: picked ? expiry : null, state: waiting && !failed ? "reading" : ok ? "ok" : "not_read", values: [below, turn, above].map(value), distances: [below, turn, above].map((v) => tileDistance(v, spot, px)?.text ?? ""), chip: levelSetChip(chip.set, chip.at, chip.state), thin: !!note }));
  useEffect(() => { onShown?.(ok ? { words, spot, above, turn, below } : { words, spot: null, above: null, turn: null, below: null }); }, [words, ok, spot, above, turn, below]); // eslint-disable-line react-hooks/exhaustive-deps
  const tiles: Array<{ name: string; v: number | null; ink: string; ring: string; dot: string }> = [
    { name: levelCalcName(TILE_CALCS[0]), v: below, ink: "text-[rgb(var(--bc-put))]", ring: "border-[rgb(var(--bc-put)/0.35)]", dot: "bg-[rgb(var(--bc-put))]" },
    { name: levelCalcName(TILE_CALCS[1]), v: turn, ink: "text-foreground", ring: "border-border/50", dot: "bg-foreground/80" },
    { name: levelCalcName(TILE_CALCS[2]), v: above, ink: "text-[rgb(var(--bc-call))]", ring: "border-[rgb(var(--bc-call)/0.35)]", dot: "bg-[rgb(var(--bc-call))]" },
  ];
  // The dates inside 45 days come with every read; the later ones once the wider read was asked for.
  const dates = d?.expiries ?? [], cut = new Date(Date.now() + HORIZON_DTE.month * 86_400_000).toISOString().slice(0, 10);
  const near = dates.filter((e) => e <= cut), far = dates.filter((e) => e > cut), reading = later && q.isFetching && !far.length;
  const pick = (v: string) => {
    if (v === LATER) { setLater(true); return; }
    if (!v) return;
    setExpiry(v); setKey("expiry");
  };
  const notRead = failed ? "Not read: the request to this server failed." : !picked && d && d.state !== "ok" ? `Not read: ${d.reason ?? "this horizon was not returned"}.` : h ? horizonBasis(h) : "Not read: this set was not returned.";
  return (
    <div className="min-w-0" data-testid="level-horizons" data-horizon={key} data-expiry={picked ? expiry ?? undefined : undefined} data-state={readState({ data: h, isError: failed, isLoading: waiting })}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-lg border border-border/50" role="group" aria-label="Which expiries the levels count" data-testid="level-horizons-switch">
          {HORIZON_KEYS.map((k) => (
            <button key={k} type="button" aria-pressed={key === k} onClick={() => setKey(k)} data-testid={`level-horizons-${k}`}
              className={`min-h-[44px] whitespace-nowrap px-2.5 text-[12px] font-semibold lg:min-h-[32px] ${key === k ? "bg-foreground/15 text-foreground" : "text-muted-foreground hover:text-foreground"}`}>{HORIZON_LABEL[k]}</button>
          ))}
        </div>
        <select value={picked ? expiry ?? "" : ""} onChange={(e) => pick(e.target.value)} aria-label={PICK_EXPIRY} data-testid="level-horizons-expiry" disabled={!dates.length}
          className={`min-h-[44px] min-w-0 max-w-full rounded-lg border bg-background/60 px-2.5 text-[13px] font-semibold disabled:opacity-60 lg:min-h-[32px] ${picked ? "border-foreground/40 text-foreground" : "border-border/50 text-muted-foreground"}`}>
          <option value="">{PICK_EXPIRY}</option>
          {near.map((e) => <option key={e} value={e}>{fullDate(e)}</option>)}
          {far.map((e) => <option key={e} value={e}>{fullDate(e)}</option>)}
          {!far.length && <option value={LATER} disabled={later}>{reading ? "Reading later dates" : later ? "No later date read" : LATER_EXPIRIES}</option>}
        </select>
      </div>
      {waiting && !failed ? (
        <div className="mt-3 h-[86px] animate-pulse rounded-xl bg-muted/20" aria-hidden="true" />
      ) : !ok ? (
        <p className="mt-3 text-[13px] text-muted-foreground" data-testid="level-horizons-not-read">{LEVELS_NOT_READ}</p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-3 gap-2" data-testid="level-horizons-tiles">
            {tiles.map((t) => (
              <div key={t.name} className={`min-w-0 rounded-xl border bg-background/40 px-1.5 py-2.5 text-center shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] ${t.ring}`}>
                <div className="flex items-center justify-center gap-1 whitespace-nowrap text-[11px] tracking-tight text-muted-foreground"><span className={`h-1.5 w-1.5 shrink-0 rounded-full ${t.dot}`} aria-hidden="true" />{t.name}</div>
                <div className={`bc-poster mt-0.5 truncate text-[1.2rem] leading-tight tabular-nums sm:text-[1.5rem] ${t.ink}`}>{value(t.v)}</div>
                <div className="text-[11px] leading-tight tabular-nums text-muted-foreground">{((q) => (q ? <span role="img" aria-label={q.said}>{q.text}</span> : null))(tileDistance(t.v, spot, px))}</div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span data-testid="level-horizons-set"><LevelSetChip set={chip.set} expiry={picked ? expiry : null} takenAtMs={chip.at} state={chip.state} testId="level-horizons-set-chip" /></span>
            {note && <span className="text-[12px] text-amber-200" data-testid="level-horizons-thin" title={note}>{THIN_CHIP}</span>}
          </div>
        </>
      )}
      <details className="mt-1 text-[12px] text-muted-foreground" data-testid="level-horizons-details">
        <summary className="bc-sum flex min-h-[44px] cursor-pointer items-center lg:min-h-[24px]">{LEVELS_BASIS}</summary>
        <div className="mt-1 space-y-1">
          {!waiting && !ok && <p data-testid="level-horizons-why">{notRead}</p>}
          {note && <p>{note}</p>}
          {ok && <p data-testid="level-horizons-basis">{horizonBasis(h!)}{h!.openInterest != null ? ` ${h!.openInterest.toLocaleString("en-US")} contracts open.` : ""}</p>}
          {d?.readAtMs ? <p>Option chain read {etDayTimeLabel(d.readAtMs)}{d.spot ? `, with the price at ${px(d.spot)}` : ""}. Distances are from that price.</p> : null}
          {d?.horizons.filter((x) => x.key !== "expiry").map((x) => <p key={x.key}>{HORIZON_LABEL[x.key as HorizonKey]}: {x.state === "ok" ? `${levelCalcWord("call-side-above")} ${x.ceiling != null ? px(x.ceiling) : "none found"}, ${levelCalcWord("net-zero")} ${x.turningPoint != null ? px(x.turningPoint) : "none found"}, ${levelCalcWord("put-side-below")} ${x.floor != null ? px(x.floor) : "none found"}. ` : ""}{horizonBasis(x)}</p>)}
          {!year && <p>1 year and later dates: not read until picked.</p>}
          {record.map((l) => <p key={l} data-testid="level-horizons-record">{l}</p>)}
          {HORIZON_NOTES.map((n) => <p key={n}>{n}</p>)}
        </div>
      </details>
    </div>
  );
}
