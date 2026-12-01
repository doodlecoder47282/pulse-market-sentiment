// The level board says which rows include option levels.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BOARD_SCOPE_LINE } from "../../shared/levelBoard";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("the scope line names SPX as the only row with option levels and points to the Chart tab", () => {
  assert.match(BOARD_SCOPE_LINE, /^Only the SPX row includes option levels/);
  assert.match(BOARD_SCOPE_LINE, /price-history levels alone/);
  assert.match(BOARD_SCOPE_LINE, /Chart tab/);
});

test("it is still true of the server: option levels are added to the $SPX row and no other", () => {
  const s = read("server/deskBoard.ts");
  const adds = s.match(/levels = levels\.concat\(opt\.levels\)/g) ?? [];
  assert.equal(adds.length, 1);
  assert.match(s, /if \(t\.symbol === "\$SPX"\) \{ spxNoOptions = mergeLevels\(levels, price\); levels = levels\.concat\(opt\.levels\);/);
});

test("the board renders the line under the rows", () => {
  assert.match(read("client/src/components/DeskBoard.tsx"), /data-testid="desk-board-scope">\{BOARD_SCOPE_LINE\}</);
});
