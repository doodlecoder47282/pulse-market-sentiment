// shared/bookLines.ts
//
// The level book's lines on a price chart, the Workspace's and the Chart tab's (owner review, December 20, 2026, R-W18 and R-W19). Pure:
//   - On the S&P 500 index: the Session set's ceiling, floor, turning point and close magnet, the same numbers Signals and
//     the Models 0DTE view show. They are read from S&P 500 options, in index points; no SPY level is drawn on the index
//     and nothing is converted (shared/chartLevels.ts).
//   - Level bands, on any ticker, when switched on: the nearest line above the price and the nearest below, and the band
//     the price sits in, as the Level bands card groups them (shared/bandGroups.ts).
// A book for another ticker draws nothing.
import { groupBands } from "./bandGroups";
import { chartUnderlying, levelsMatchChart } from "./chartLevels";
import type { SourceState } from "./chartOverlays";
import { bookSet, levelSetChip, type LevelBook, type LevelSetState } from "./levelBook";
import { LEVEL_CALCS, LEVEL_SETS, levelCalcName, levelCalcWord, type LevelCalcId } from "./levelPlainName";

export interface BookLine { price: number; title: string; color: string; width: 1 | 2; /** Every level on this line, under its own set and the book's own name. */ levels: Array<{ set: "session" | "expiryMap"; name: string }> }

const COLOR: Partial<Record<LevelCalcId, string>> = { "net-calming-above": "#f43f5e", "net-calming-below": "#10b981", "net-zero": "#f59e0b", "pin-near-price": "#38bdf8" };
const SESSION_CALCS: readonly LevelCalcId[] = ["net-calming-above", "net-calming-below", "net-zero", "pin-near-price"];
const BAND_COLOR = "#a78bfa";
const num = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });

export const isIndexChart = (symbol: string): boolean => chartUnderlying(symbol) === "SPX";

export function bookLines(book: LevelBook | null | undefined, symbol: string, on: { bands: boolean }): BookLine[] {
  if (!book || !levelsMatchChart(book.symbol, symbol)) return [];
  const out: BookLine[] = [];
  const add = (set: "session" | "expiryMap", name: string, price: number, color: string) => {
    const same = out.find((l) => l.price === price);
    if (same) { same.levels.push({ set, name }); return; }
    out.push({ price, title: "", color, width: set === "session" ? 2 : 1, levels: [{ set, name }] });
  };
  if (isIndexChart(symbol)) for (const l of bookSet(book, "session")?.levels ?? []) if (COLOR[l.calc]) add("session", l.name, l.value, COLOR[l.calc]!);
  const map = bookSet(book, "expiryMap");
  if (on.bands && map?.spot != null) {
    const spot = map.spot;
    const groups = groupBands(map.levels.filter((l) => l.calc.startsWith("band-")), spot, { center: (l) => l.value, kind: (l) => l.calc });
    const above = groups.filter((g) => g.side === "above").pop(), below = groups.find((g) => g.side === "below");
    for (const g of [above, below]) if (g) add("expiryMap", g.nearest.name, g.nearest.value, BAND_COLOR);
  }
  return out.map((l) => ({ ...l, title: `${l.levels.map((x) => x.name).join(" · ")} ${num(l.price)}` }));
}

/** The bands switch's state, in the overlay switches' own words (shared/chartOverlays.ts SourceState); "off" is the switch's. */
export function bandsState(book: LevelBook | null | undefined, symbol: string, failed: boolean): SourceState {
  const s = levelsMatchChart(book?.symbol, symbol) ? bookSet(book, "expiryMap") : null;
  const name = "Level bands";
  if (!s) return failed ? { kind: "not_read", chip: "not read", text: `${name}: not read (the level book did not answer).` } : { kind: "reading", chip: "reading", text: `${name}: reading.` };
  if (s.state === "not_read") return { kind: "not_read", chip: "not read", text: `${name}: not read (${s.reason ?? "no reason given"}).` };
  const n = bookLines(book, symbol, { bands: true }).filter((l) => l.levels.some((x) => x.set === "expiryMap")).length;
  return n === 0 ? { kind: "none", chip: "none", text: `${name}: none on this read.` } : { kind: "drawn", chip: null, text: `${name}: the nearest above the price and the nearest below it.` };
}

/** What is drawn and why, for the chart's Details; one sentence a set, with its read time or the reason it was not read. */
export function bookLinesDetails(book: LevelBook | null | undefined, symbol: string, on: { bands: boolean }, failed: boolean): string[] {
  const out: string[] = [];
  const set = (id: "session" | "expiryMap", what: string) => {
    const s = bookSet(book, id);
    if (!s) return out.push(`${what}: ${failed ? "not read (the level book did not answer)" : "reading"}.`);
    if (s.state === "not_read" || !s.levels.length) return out.push(`${what}: not drawn; ${s.reason ?? "the set names no level right now"}.`);
    return out.push(`${what}: ${levelSetChip(s.set, s.takenAtMs, s.state)}.`);
  };
  if (isIndexChart(symbol)) {
    set("session", `${SESSION_CALCS.map(levelCalcName).join(", ")}, from S&P 500 options in index points, as on Signals`);
    out.push("No SPY level is drawn on the index and none is converted to it.");
  }
  if (on.bands) {
    set("expiryMap", "Level bands, the nearest above the price and the nearest below");
    out.push(`A band's line is its weighted centre and moves with each read. A ${levelCalcName("band-pin")} only says where the price sits now; it is not the ${levelCalcWord("pin-near-price")}.`);
  } else out.push("Level bands: switched off.");
  return out;
}

/** What the Chart tab's strip above the S&P 500 chart shows: the Session set's levels, or why there are none. */
export interface SessionBanner { state: LevelSetState; takenAtMs: number | null; expiry: string | null; spot: number | null; pills: Array<{ id: LevelCalcId; name: string; value: number }>; reason: string | null; about: string[] }
export function sessionBanner(book: LevelBook | null | undefined, symbol: string, price: number | null): SessionBanner {
  const s = isIndexChart(symbol) && levelsMatchChart(book?.symbol, symbol) ? bookSet(book, "session") : null;
  const pills = SESSION_CALCS.flatMap((c) => (s?.state === "not_read" ? [] : s?.levels.filter((l) => l.calc === c) ?? []).map((l) => ({ id: c, name: l.name, value: l.value }))).sort((a, b) => b.value - a.value);
  const spot = price ?? s?.spot ?? null;
  const reason = !s ? "Levels not read: the level book did not answer." : !pills.length ? `${s.state === "not_read" ? "Levels not read" : "No level named"}: ${s.reason ?? "the set names no level right now"}.` : spot == null ? "Levels not placed: the index price was not read." : null;
  return {
    state: s?.state ?? "not_read", takenAtMs: s?.takenAtMs ?? null, expiry: s?.expiry ?? null, spot, pills, reason,
    about: [
      ...pills.map((p) => `${p.name}: ${LEVEL_CALCS[p.id].basis}.`),
      "Read from S&P 500 options, in index points: the same numbers as Signals, the Trade Desk's 0DTE map and the Models 0DTE view.",
      `Other tickers show their own ${LEVEL_SETS.month45.label}, which counts other expiries another way, so its levels carry other names.`,
    ],
  };
}
