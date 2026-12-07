// Trade Desk, master list V5: one line per ticker; a caveat shared by several tickers is said once.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { boardNotes } from "../../shared/levelBoard.ts";

const T = (label: string, o: Partial<{ quoteState: string; quoteReason: string | null; levelsState: string; levelsReason: string | null }> = {}) =>
  ({ label, quoteState: "ok", quoteReason: null, levelsState: "ok", levelsReason: null, ...o });

test("each distinct caveat is listed once with its tickers, in board order", () => {
  const bar = "Schwab's daily bar is not posted yet";
  const notes = boardNotes([
    T("SPX", { levelsState: "partial", levelsReason: bar }), T("SPY", { levelsState: "partial", levelsReason: bar }),
    T("VIX", { levelsState: "partial", levelsReason: bar + "; VIX runs to 16:15" }),
    T("ES", { quoteReason: "from the quote only" }), T("NQ", { quoteReason: "from the quote only", levelsState: "partial", levelsReason: "from the quote only" }),
    T("QQQ"),
  ]);
  assert.deepEqual(notes, [
    { text: bar, tickers: ["SPX", "SPY"] },
    { text: bar + "; VIX runs to 16:15", tickers: ["VIX"] },
    { text: "from the quote only", tickers: ["ES", "NQ"] },
  ]);
});

test("a reason on levels marked ok is not a caveat; a dead ticker keeps its reason on its own row", () => {
  assert.deepEqual(boardNotes([T("SPX", { levelsReason: "informational" })]), []);
  assert.deepEqual(boardNotes([T("IWM", { quoteState: "unavailable", quoteReason: "Schwab did not answer" }), T("DIA", { levelsState: "unavailable", levelsReason: "no bars" })]), []);
  assert.deepEqual(boardNotes([]), []);
});

test("the row is one line: no level name and no caveat sentence until it is opened; nothing is dropped", () => {
  const p = readFileSync(new URL("../../client/src/components/DeskBoard.tsx", import.meta.url), "utf8");
  const row = p.slice(p.indexOf('data-testid="desk-board-rows"'), p.indexOf("{isOpen && ("));
  // Level names are drawn by LevelNames (plain words, with a tap for the definition where the glossary has one).
  assert.ok(!/plainLevelName\(t\.(above|below)\.label\)|plainLevelName\(l\.label\)|<LevelNames\b/.test(row), "level names are not in the closed row");
  assert.ok(!/<DefineLevel\b/.test(row), "no definition button inside the row's own button");
  assert.ok(!/\{t\.quoteReason\}<\/p>|\{t\.levelsReason\}<\/p>/.test(row), "the caveat sentence is not in the closed row");
  assert.match(row, /dead \? \(/, "a ticker with no price or no levels still says why on its row");
  const detail = p.slice(p.indexOf("{isOpen && ("), p.indexOf('data-testid="desk-board-notes"'));
  for (const kept of ["<LevelNames label={t.above.label}", "<LevelNames label={t.below.label}", "<LevelNames label={l.label}", "{t.quoteReason}</p>", "{t.levelsReason}</p>", "t.levels.map((l) =>"]) assert.ok(detail.includes(kept), `${kept} is in the opened row`);
  assert.match(p, /const notes = boardNotes\(b\.tickers\);/);
  assert.match(p, /data-testid="desk-board-notes"/);
});
