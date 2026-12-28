// shared/morningReads.ts
//
// One read a morning of the cards whose option and pivot levels no record kept (X7, C7, R-X4): the Chart banner, the
// 12-expiry map, the Heatseeker strike map and the Models pivot card. Rules and words, pure; the store and its timer are
// server/morningReads.ts, and the rows go into the one weekly record (shared/weeklyRecord.ts).
//
// Saved: from the replies the cards themselves draw, at 9:45 AM ET on a trading day, once for each card. A read that is
// not ready is asked for again until 10:00 AM ET; after that the morning is missed, and counted as missed. A saved
// morning is never written again. A reply must carry option data from this session and from before the save: a chain
// from the last session, a stale copy or a time after the save is refused, with the reason.
// Graded: one rule for all four cards, from 1-minute bars that start after the save (gradeFirstTouch in
// shared/levelRecord.ts, the rule the calendar levels and the morning option levels use), with the distance as a share
// of the level so SPY and the index are measured alike.
import { addDays, etClock, etDate, etWallToEpochMs, isCovered, isTradingDay, nextTradingDay, prevTradingDay, sessionCloseMs, sessionOpenMs } from "./exchangeCalendar";
import { etTimeLabel } from "./etTime";
import { fullDate } from "./fullDate";
import { dailyBarEtDate } from "./macroCalendar";
import type { IntraBar } from "./levelBoard";
import type { DarkPoolView } from "./activeFlow";
import type { HorizonLevels } from "./levelHorizons";
import { LEVEL_RECORD_RULES, MORNING_DISTANCE, type LevelRecordRules } from "./levelRecord";
import { levelCalcName, levelCalcWord, type LevelCalcId } from "./levelPlainName";
import { namedSessionTouches } from "./optionLevelRecord";
import { pivotName } from "./pivotNames";
import { SETTLE_MARGIN_MS } from "./outlookWindowRecord";
import { setLine, type LevelOutcome, type LevelRow, type RecordTab } from "./weeklyRecord";

/** The save's fixed time, and the last minute a read not ready at that time is still asked for (minutes after midnight ET). */
export const MORNING_SAVE_MIN = 9 * 60 + 45;
export const MORNING_LAST_MIN = 10 * 60;
/** A level is held or broken by a 1-minute close this share of the level away from it (shared/levelRecord.ts). */
export { MORNING_DISTANCE };
/** A session whose bars are not whole is graded with what is stored once this old: the bars request reaches ten sessions back. */
export const MORNING_FINAL_MS = 10 * 86_400_000;

export type MorningCardId = "banner" | "hday" | "hweek" | "hyear" | "dark" | "map12" | "heat" | "pivot";
export interface MorningCard { id: MorningCardId; tab: RecordTab; /** The source's name in the weekly record. */ set: string; symbol: string; name: string; /** The symbol its minute bars are stored under. */ bars: string; /** The card's own route, or "held:" and what is read from copies already held, with no request. */ path: string }
export const MORNING_CARDS: readonly MorningCard[] = [
  { id: "banner", tab: "Chart", set: "level banner, SPY", symbol: "SPY", name: "SPY", bars: "SPY", path: "/api/gamma-levels?symbol=SPY" },
  // Chart's levels by horizon, from the chain the banner above was just counted from. The 1 month set IS the banner's (one
  // function, one chain, every expiry within 45 days), so it is not saved a second time: its count is the banner's.
  { id: "hday", tab: "Chart", set: "levels by horizon, same day, SPY", symbol: "SPY", name: "SPY, same day", bars: "SPY", path: "held:day" },
  { id: "hweek", tab: "Chart", set: "levels by horizon, 1 week, SPY", symbol: "SPY", name: "SPY, 1 week", bars: "SPY", path: "held:week" },
  { id: "hyear", tab: "Chart", set: "levels by horizon, 1 year, SPY", symbol: "SPY", name: "SPY, 1 year", bars: "SPY", path: "held:year" },
  { id: "dark", tab: "Chart", set: "dark pool levels, SPY", symbol: "SPY", name: "SPY", bars: "SPY", path: "held:dark" },
  { id: "map12", tab: "Regime", set: "12-expiry map", symbol: "SPX", name: "the S&P 500", bars: "$SPX", path: "/api/heatmap/thermal?symbol=%24SPX&greek=gex&dte=45" },
  { id: "heat", tab: "Heatseeker", set: "strike map, nearest expiry", symbol: "SPX", name: "the S&P 500's nearest expiry", bars: "$SPX", path: "/api/heatseeker?symbol=%24SPX" },
  { id: "pivot", tab: "Models", set: "pivot card", symbol: "SPX", name: "the S&P 500", bars: "$SPX", path: "/api/pivot-projection?symbol=%5EGSPC" },
];
export const morningCard = (id: MorningCardId): MorningCard => MORNING_CARDS.find((c) => c.id === id)!;

/** `key`: a calculation id from shared/levelPlainName.ts, "dark:" and the level's rank by dollars, or "pivot:" and the pivot card's code. Names are looked up when read. */
export interface MorningLevel { key: string; price: number }
export interface MorningSave { spot: number; /** When the option data behind it was produced; for the dark pool levels, when FINRA's file was read here. */ dataMs: number; /** The dark pool levels only: the trade date of FINRA's newest file in them. */ fileDay?: string; levels: MorningLevel[] }
export type MorningTry = { ok: true; save: MorningSave } | { ok: false; why: string };

const pos = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const ms = (t: unknown): number | null => (pos(t) ? (t < 1e12 ? t * 1000 : t) : null);

export type MorningWindow = "early" | "open" | "late" | "closed";
/** Where `nowMs` stands against the save time of its day. */
export function morningWindow(nowMs: number): MorningWindow {
  if (!isTradingDay(etDate(nowMs))) return "closed";
  const m = etClock(nowMs).minutes;
  return m < MORNING_SAVE_MIN ? "early" : m < MORNING_LAST_MIN ? "open" : "late";
}

const STALE_CHAIN = "its option chain is a stale copy";
/** A prior month or quarter that is not a range of prices: the price itself with a fixed share either way (a stand-in for bars that were missing). */
const madeUp = (p: any, spot: unknown): boolean => pos(spot) && !!p && p.o === spot && p.c === spot && pos(p.h) && pos(p.l) && Math.abs(p.h + p.l - 2 * spot) < spot * 1e-9;
/**
 * Why the pivot card's daily bars cannot be saved at `nowMs`, or null. The newest finished session in them must be the one
 * before today's (today's own running bar may stand after it), read fresh, and its months must be real ones.
 */
function oldPivots(r: any, nowMs: number): string | null {
  if (r?.barsStale) return "its daily bars are a held copy";
  // A month or quarter without its bars is left off the card. Saved like that, the morning would be short of those levels
  // for good and still count as whole, so it is asked for again until the save time ends.
  const out = (Array.isArray(r?.notRead) ? r.notRead : []).filter((x: any) => x?.family);
  if (out.length) return `its ${out.map((x: any) => `${x.family} levels`).join(" and ")} were not read (${out.map((x: any) => x.reason).join("; ")})`;
  const today = etDate(nowMs), want = prevTradingDay(today);
  const last = (Array.isArray(r?.chartBars) ? r.chartBars : []).map((b: any) => (pos(b?.t) ? dailyBarEtDate(b.t * 1000, etDate) : "")).filter((d: string) => d && d !== today).sort().pop();
  if (!last) return "its daily bars carry no dates";
  if (last !== want) return `its daily bars end on ${fullDate(last)}, not ${fullDate(want)}`;
  if (madeUp(r?.monthlyPriorOhlc, r?.spot)) return "its prior month is a stand-in, not prices";
  if (madeUp(r?.quarterlyPriorOhlc, r?.spot)) return "its prior quarter is a stand-in, not prices";
  return null;
}

/** What the server holds for the dark pool levels (server/activeFlow.ts heldDark). */
export interface HeldDark { view: DarkPoolView; /** Days FINRA's stored files give a volume for. */ filed: number; fileReadMs: number | null; barsReadMs: number | null }
/**
 * The dark pool levels at `nowMs`. They are kept under the date of FINRA's newest file, which must be the session before
 * today: it was published after that session's close, and today's session is the first one after it. Every price bar in
 * them must be a finished one, and every day in FINRA's files must have its bar, or they are not the levels on the card.
 */
function darkSaveOf(r: HeldDark | null, nowMs: number): MorningTry {
  const no = (why: string): MorningTry => ({ ok: false, why });
  const v = r?.view;
  if (!r || !v) return no("the stored files were not read");
  if (v.state !== "ok") return no(v.reason ?? `the block is ${v.state.replace("_", " ")}`);
  const file = v.through, before = prevTradingDay(etDate(nowMs));
  if (file !== before) return no(`FINRA's newest file is ${file ? fullDate(file) : "not dated"}, not ${fullDate(before)}`);
  const close = sessionCloseMs(before);
  if (close == null || r.fileReadMs == null || r.fileReadMs <= close || r.fileReadMs > nowMs) return no("when FINRA's file was read is not known, or does not fit its date");
  if (r.barsReadMs == null || r.barsReadMs < close + SETTLE_MARGIN_MS || r.barsReadMs > nowMs) return no(`the daily bars held were read before ${fullDate(before)} had settled`);
  if (v.lastDay !== before || v.daysUsed !== r.filed) return no("a day in FINRA's files has no price bar");
  if (!pos(v.lastClose?.close)) return no("no price came with it");
  const levels = v.levels.map((l, i) => ({ key: `dark:${i + 1}`, price: l.price })).filter((l) => pos(l.price));
  return levels.length ? { ok: true, save: { spot: v.lastClose!.close, dataMs: r.fileReadMs, fileDay: before, levels } } : no("it named no level");
}

/** Whether daily bars are the one thing missing from a morning's dark pool levels: FINRA's file is there, and finished prices for its days are not. */
export function darkNeedsBars(r: HeldDark | null, nowMs: number): boolean {
  const before = prevTradingDay(etDate(nowMs)), close = sessionCloseMs(before);
  if (morningWindow(nowMs) !== "open" || !r || !r.filed || r.view.through !== before || close == null || r.fileReadMs == null) return false;
  return r.barsReadMs == null || r.barsReadMs < close + SETTLE_MARGIN_MS || r.view.daysUsed !== r.filed;
}

/** The levels each card's reply draws, with its price, its data time and whether the reply calls itself old. */
function partsOf(id: MorningCardId, r: any, nowMs: number): { spot: unknown; dataMs: number | null; old: string | null; levels: Array<{ key: string; price: unknown }> } {
  const calc = (x: Array<[LevelCalcId, unknown]>) => x.map(([key, price]) => ({ key, price }));
  if (id === "banner") {
    const l = r?.levels ?? {};
    return { spot: r?.spot, dataMs: ms(r?.asOf), old: r?.chainStale ? STALE_CHAIN : null, levels: calc([["call-side-above", l.callWall], ["net-zero", l.zeroGamma], ["put-side-below", l.putWall], [l.maxPainScope === "nearest" ? "max-pain-expiry" : "max-pain", l.maxPain]]) };
  }
  if (id === "hday" || id === "hweek" || id === "hyear") {
    const h: HorizonLevels | undefined = r?.levels, ok = h?.state === "ok";
    return { spot: r?.spot, dataMs: ms(r?.readAtMs), old: h && !ok ? h.reason ?? "it was not read" : r?.readState === "stale" ? STALE_CHAIN : r?.readState === "last_session" ? "its option chain is the last session's" : null,
      levels: ok ? calc([["call-side-above", h!.ceiling], ["net-zero", h!.turningPoint], ["put-side-below", h!.floor]]) : [] };
  }
  if (id === "map12") {
    const l = r?.levels ?? {}, c = r?.chain ?? {};
    return { spot: r?.spot, dataMs: ms(c.asOfMs), old: c.stale ? STALE_CHAIN : c.lastSession ? "its option chain is the last session's" : null, levels: calc([["map-calming-above", l.callWall], ["net-zero", l.gammaFlip], ["map-swing-below", l.putWall]]) };
  }
  if (id === "heat") {
    const t = r?.totals ?? {}, shared = r?.sharedTurningPoint, open = sessionOpenMs(etDate(nowMs));
    // The header shows the Signals card's turning point, which has a read time of its own. An old one is left out: the
    // map's own figure is not what the card showed.
    const at = ms(shared?.readAtMs), turning = !shared ? t.zeroGamma : at != null && open != null && at >= open && at <= nowMs ? shared.value : null;
    return { spot: r?.spot, dataMs: ms(r?.chainAsOfMs), old: r?.chainStale ? STALE_CHAIN : r?.chainLastSession ? "its option chain is the last session's" : null, levels: calc([["map-calming-above", t.callWall], ["net-zero", turning], ["map-swing-below", t.putWall]]) };
  }
  // The pivots and averages come from finished months, quarters and closes; the walls carry the option data's time.
  return { spot: r?.spot, dataMs: ms(r?.gammaWallsAtMs), old: r?.gammaWallsState === "last_session" ? "its option chain is the last session's" : r?.chainStale ? STALE_CHAIN : oldPivots(r, nowMs) ?? (r?.gammaWallsReason && r?.gammaWallsAtMs == null ? `its option levels were not read: ${r.gammaWallsReason}` : null), levels: (Array.isArray(r?.levels) ? r.levels : []).map((l: any) => ({ key: `pivot:${l?.label}`, price: l?.price })) };
}

/**
 * What one card's reply saves at `nowMs`, or why it saves nothing. `nowMs` is the clock when the reply is in hand, so
 * nothing produced later can be in it; a reply that claims a later time is refused.
 */
export function morningSaveOf(id: MorningCardId, reply: unknown, nowMs: number): MorningTry {
  const no = (why: string): MorningTry => ({ ok: false, why });
  if (morningWindow(nowMs) !== "open") return no("outside the save time");
  if (!reply || typeof reply !== "object") return no("the card's read did not answer");
  if (id === "dark") return darkSaveOf(reply as HeldDark, nowMs);
  const p = partsOf(id, reply, nowMs), open = sessionOpenMs(etDate(nowMs));
  if (p.old) return no(p.old);
  if (p.dataMs == null) return no("its option data carries no time");
  if (p.dataMs > nowMs) return no("its option data is stamped after the save");
  if (open == null || p.dataMs < open) return no("its option data is from before this session's open");
  if (!pos(p.spot)) return no("no price came with it");
  const levels = p.levels.filter((l): l is MorningLevel => pos(l.price));
  return levels.length ? { ok: true, save: { spot: p.spot, dataMs: p.dataMs, levels } } : no("it named no level");
}

/** The yardstick for a level at `price`: the shared rule's times and coverage, with the distance as a share of the price. */
export const morningRules = (price: number): LevelRecordRules => ({ ...LEVEL_RECORD_RULES, awayPts: price * MORNING_DISTANCE, throughPts: price * MORNING_DISTANCE });

export interface MorningGrade { outcome: LevelOutcome; touchedMs: number | null; maybe: boolean; why: string | null }
/**
 * Every level of one saved morning graded from that session's 1-minute bars, by key; null while they are not all there
 * and may still come. Only bars that start after the save are looked at for a touch.
 */
export function gradeMorning(day: string, savedMs: number, levels: readonly MorningLevel[], bars: IntraBar[], nowMs: number): Map<string, MorningGrade> | null {
  const open = sessionOpenMs(day), close = sessionCloseMs(day);
  if (open == null || close == null || nowMs < close) return null;
  const whole = bars.length >= (close - open) / 60_000;
  if (!whole && nowMs - close < MORNING_FINAL_MS) return null;
  const t = namedSessionTouches(day, bars, levels.map((l) => ({ key: l.key, label: l.key, price: l.price })), savedMs, nowMs, morningRules, "it named no level");
  const out = new Map<string, MorningGrade>();
  for (const l of levels) {
    const none = (why: string, maybe = false): MorningGrade => ({ outcome: "not graded", touchedMs: null, maybe, why });
    if (t.skipped != null) { out.set(l.key, none(t.skipped.replace(/^\d+ of \d+ /, "too few "))); continue; }
    if (t.nearKeys?.includes(l.key)) { out.set(l.key, none("at the price when saved")); continue; }
    const hit = t.touches!.find((x) => x.keys.includes(l.key));
    if (hit) out.set(l.key, { outcome: hit.outcome === "held" ? "held" : hit.outcome === "broke" ? "broke" : "reached", touchedMs: hit.touchedAt, maybe: false, why: null });
    // No touch seen: the bars prove it only when every minute is there.
    else out.set(l.key, whole ? { outcome: "not reached", touchedMs: null, maybe: false, why: null } : none("some minutes of that session are missing, and it may have been reached in one", true));
  }
  return out;
}

/** A saved level's name, from the shared tables. */
export const morningLevelName = (key: string): string => (key.startsWith("dark:") ? `dark pool level ${key.slice(5)}` : key.startsWith("pivot:") ? pivotName(key.slice(6)) : levelCalcName(key as LevelCalcId)).toLowerCase();

export interface StoredMorning { day: string; card: MorningCardId; savedMs: number; key: string; price: number; outcome: LevelOutcome | null; maybe: boolean; why: string | null }
/** One stored level in the weekly record's row shape. */
export function morningRow(r: StoredMorning): LevelRow {
  const c = morningCard(r.card), reached = r.outcome === "reached" || r.outcome === "held" || r.outcome === "broke";
  return { kind: "level", tab: c.tab, set: c.set, symbol: c.symbol, name: morningLevelName(r.key), value: r.price, savedMs: r.savedMs, savedDay: r.day, outcome: r.outcome, reachedDay: reached ? r.day : null, maybe: r.maybe, why: r.why };
}

// ── What the cards say ──────────────────────────────────────────────────────────────────────────────────────────────
export const MORNING_RULE =
  `The rule: levels are saved once each trading day at 9:45 AM ET, or by 10:00 AM ET when the read was late, and never changed. Only 1-minute prices after the save, in that same session, are read. The first touch counts: held is a 1-minute close ${(MORNING_DISTANCE * 100).toFixed(2)}% of the level back from it, broke is one that far through it, whichever came first inside ${LEVEL_RECORD_RULES.horizonMin} minutes; neither is counted as reached only. A level within that distance when saved is not graded. Levels saved together are not independent.`;

/** What only the dark pool levels need said. */
export const DARK_RULE = "Dark pool levels are kept under the date of FINRA's newest file and graded only in the next session: the file is posted after its own session's close, so that session is never used. They are saved only when that file was read and finished daily prices for every day in it are held; when they are not, the record asks for them once that morning.";
const YEAR_RULE = "The 1 year levels are saved only on a morning when somebody had already picked 1 year: the record asks Schwab for nothing extra. The other mornings are counted as missed.";

/** Trading days from the first recorded morning to the last one whose save time is over, that hold no save. */
export function morningsMissed(since: string, saved: ReadonlySet<string>, nowMs: number): number {
  const today = etDate(nowMs), last = morningWindow(nowMs) === "late" ? today : addDays(today, -1);
  let n = 0;
  for (let d = isTradingDay(since) ? since : nextTradingDay(since); d <= last && isCovered(d); d = nextTradingDay(d)) if (!saved.has(d)) n++;
  return n;
}
/** The first morning a recorder started at `nowMs` can save. */
export const firstMorning = (nowMs: number): string => { const d = etDate(nowMs); return isTradingDay(d) && morningWindow(nowMs) !== "late" ? d : nextTradingDay(d); };

export interface MorningCardView { line: string; mornings: number }
/** The count behind one card's Details: none yet and since when, or the counts with their n. `rows` are that card's own. */
export function morningCardView(id: MorningCardId, rows: readonly LevelRow[], o: { since: string | null; nowMs: number; off?: string | null; /** The newest save, with the time of the option data in it. */ latest?: { savedMs: number; dataMs: number; fileDay?: string | null } | null }): MorningCardView {
  const c = morningCard(id), lead = `Record of these levels on ${c.name}`;
  if (o.off) return { mornings: 0, line: `${lead}: not kept, because ${o.off}.` };
  if (!o.since) return { mornings: 0, line: `${lead}: not read, because its start date is not stored.` };
  const days = new Set(rows.map((r) => r.savedDay)), mornings = days.size, missed = morningsMissed(o.since, days, o.nowMs);
  const miss = missed ? ` ${missed} ${missed === 1 ? "morning was" : "mornings were"} missed and ${missed === 1 ? "is" : "are"} in no count.` : "";
  if (!mornings) return { mornings, line: `${lead}: none yet. Mornings are saved from ${fullDate(o.since)}.${miss}` };
  return { mornings, line: `${lead}, ${mornings} ${mornings === 1 ? "morning" : "mornings"} since ${fullDate(o.since)}: ${setLine(rows)}${miss}${o.latest ? ` Latest save: ${fullDate(etDate(o.latest.savedMs))}, ${etTimeLabel(o.latest.savedMs)}, from ${o.latest.fileDay ? `FINRA's file of ${fullDate(o.latest.fileDay)}` : `option data of ${etTimeLabel(o.latest.dataMs)}`}.` : ""}` };
}
export interface MorningReply { state: "ok" | "off" | "not_read"; rule: string; cards: Partial<Record<MorningCardId, MorningCardView>>; /** The 13-week path's record (shared/modelsRecord.ts): one line, and its rule. */ weeks13?: { line: string; rule: string } | null; reason: string | null }
/** The lines a card's Details shows, in every state of the read. `shown`: the ticker on the card, when it can be another one. */
export function morningDetailLines(id: MorningCardId, r: MorningReply | null | undefined, failed = false, shown?: string | null): string[] {
  const c = morningCard(id), v = r?.cards[id];
  if (!v) return [failed || r ? `Record of these levels: not read (${r?.reason ?? "the request failed"}).` : "Record of these levels: being read."];
  const bare = (s: string) => s.replace(/^[$^]/, "").replace(/^GSPC$/, "SPX").toUpperCase();
  const other = shown && bare(shown) !== c.symbol ? `The record is kept on ${c.symbol === "SPY" ? "SPY" : c.name} only, not on ${bare(shown)}.` : null;
  return [other, v.line, r!.state === "ok" ? r!.rule : null, r!.state === "ok" && id === "dark" ? DARK_RULE : null].filter((x): x is string => !!x);
}
/** The levels by horizon: one line for each horizon, the rule once. */
export function horizonRecordLines(r: MorningReply | null | undefined, failed = false, shown?: string | null): string[] {
  const [first, ...rest] = morningDetailLines("hday", r, failed, shown);
  if (r?.state !== "ok" || !r.cards.hday || !r.cards.hweek || !r.cards.hyear) return [first];
  const lead = rest.length === 2 ? [first] : []; // the ticker shown is not SPY
  return [...lead, r.cards.hday.line, r.cards.hweek.line, r.cards.banner ? `1 month is the Chart banner's set, saved once, and this is the banner's count: it also holds the banner's ${levelCalcWord("max-pain-expiry")}, from the nearest expiry, which is not one of the three levels here. ${r.cards.banner.line}` : null, r.cards.hyear.line, YEAR_RULE, r.rule].filter((x): x is string => !!x);
}
/** The 13-week path's lines. `shown`: the symbol on the Models tab. */
export function weeksRecordLines(r: MorningReply | null | undefined, failed = false, shown?: string | null): string[] {
  if (!r) return [failed ? "Record of this path: not read (the request failed)." : "Record of this path: being read."];
  if (!r.weeks13) return [`Record of this path: not read (${r.reason ?? "no reason given"}).`];
  return [shown && shown !== "^GSPC" ? "The record is kept on the S&P 500 only." : null, r.weeks13.line, r.weeks13.rule].filter((x): x is string => !!x);
}

/** When the recorder looks next: at the save time, every minute while a card is still due, else within five minutes. */
export function nextMorningLookMs(nowMs: number, due: boolean): number {
  const w = morningWindow(nowMs);
  if (w === "open" && due) return 60_000;
  const at = etWallToEpochMs(etDate(nowMs), MORNING_SAVE_MIN) - nowMs;
  return w === "early" ? Math.max(250, Math.min(5 * 60_000, at)) : 5 * 60_000;
}
