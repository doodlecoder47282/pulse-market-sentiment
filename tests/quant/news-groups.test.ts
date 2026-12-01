// News, master list V12: the default view groups headlines by topic, three per topic, nothing dropped.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { groupHeadlines, NEWS_PER_TOPIC } from "../../shared/newsGroups.ts";

const h = (id: string, ...topics: string[]) => ({ id, topics });

test("each headline appears once, under its first-ranked topic; groups follow the server's topic order", () => {
  const list = [h("a", "FED"), h("b", "EARNINGS", "FED"), h("c", "FED"), h("d", "FED"), h("e", "FED"), h("f", "OTHER"), h("g"), h("i", "CRYPTO", "OTHER")];
  const g = groupHeadlines(list, ["FED", "EARNINGS", "CRYPTO"]);
  assert.deepEqual(g.map((x) => x.topic), ["FED", "CRYPTO", "OTHER"]);
  const fed = g[0];
  assert.equal(NEWS_PER_TOPIC, 3);
  assert.deepEqual(fed.shown.map((x) => x.id), ["a", "b", "c"], "feed order kept; b sits under FED because FED ranks first");
  assert.equal(fed.total, 5); assert.equal(fed.more, 2);
  assert.deepEqual(g[2].all.map((x) => x.id), ["f", "g"], "no named topic goes under OTHER, last");
  // Nothing dropped, nothing doubled.
  assert.deepEqual(g.flatMap((x) => x.all.map((y) => y.id)).sort(), list.map((x) => x.id).sort());
  for (const x of g) assert.equal(x.shown.length + x.more, x.total);
});

test("a topic the server did not list still gets a group, after the listed ones and before OTHER", () => {
  const g = groupHeadlines([h("a", "NEW"), h("b", "FED"), h("c", "OTHER")], ["FED"]);
  assert.deepEqual(g.map((x) => x.topic), ["FED", "NEW", "OTHER"]);
  assert.deepEqual(groupHeadlines([], ["FED"]), []);
});

test("the panel groups only the unfiltered view, and every group can be opened in full", () => {
  const p = readFileSync(new URL("../../client/src/components/NewsPanel.tsx", import.meta.url), "utf8");
  assert.match(p, /!topicFilter && !query\.trim\(\) \? \(\s*groupHeadlines\(filtered, data\.topics\.map\(\(t\) => t\.topic\)\)/);
  assert.match(p, /\(open \? g\.all : g\.shown\)\.map\(\(h\) => <HeadlineRow key=\{h\.id\} h=\{h\} \/>\)/);
  assert.match(p, /`show \$\{g\.more\} more`/);
  assert.match(p, /filtered\.map\(\(h\) => <HeadlineRow key=\{h\.id\} h=\{h\} \/>\)/, "a topic filter or a search shows the plain list");
});
