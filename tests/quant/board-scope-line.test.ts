// The level board says which rows include option levels.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { boardScopeLine } from "../../shared/levelBoard";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("with option levels read, the line names SPX as the only row with them, and every name they carry", () => {
  for (const st of ["ok", "stale"] as const) {
    const l = boardScopeLine(st);
    assert.match(l, /^Only the SPX row includes option levels \(close magnet, ceiling, floor, turning point, and the top and bottom of the priced move\)/);
    assert.match(l, /ES and NQ: only their quote's previous close and the day's open, high and low; VIX has no pivots/);
    assert.match(l, /Chart tab/);
  }
});

test("with option levels unread, the line does not say the SPX row has them", () => {
  const l = boardScopeLine("unavailable");
  assert.match(l, /^No row includes option levels just now/);
  assert.doesNotMatch(l, /Only the SPX row includes/);
});

test("it is still true of the server: option levels are added to the $SPX row and no other", () => {
  const s = read("server/deskBoard.ts");
  const adds = s.match(/levels = levels\.concat\(opt\.levels\)/g) ?? [];
  assert.equal(adds.length, 1);
  assert.match(s, /if \(t\.symbol === "\$SPX"\) \{ spxNoOptions = mergeLevels\(levels, price\); levels = levels\.concat\(opt\.levels\);/);
});

test("the board renders the line under the rows", () => {
  assert.match(read("client/src/components/DeskBoard.tsx"), /data-testid="desk-board-scope">\{boardScopeLine\(b\.cases\.optionsState\)\}</);
  const s = read("server/deskBoard.ts");
  assert.match(s, /pivots: t\.kind !== "vol"/, "VIX has no pivots");
  assert.match(s, /const wantsBars = \(t: \(typeof BOARD_TICKERS\)\[number\]\) => t\.kind !== "future";/, "futures rows come from the quote only");
});
