// The ML lab says plainly when it is not running, instead of drawing an empty frame (master list V9).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("with no band and the service unavailable the panel is one plain statement, the empty frame one tap away", () => {
  const p = readFileSync(new URL("../../client/src/components/MLProjectionPanel.tsx", import.meta.url), "utf8");
  assert.match(p, /import \{ useMemo, useState \} from "react";/);
  assert.match(p, /const notRunning = !hasBands && served\?\.source === "unavailable" && \/ML sidecar \(not installed\|unreachable\)\/i\.test\(served\?\.reason \?\? ""\);/, "said only when the service itself is down, not off-hours or with no promoted model");
  assert.match(p, /show the SPY intraday tape and the empty panels/, "real data behind the control is named on it");
  assert.ok(!/The path to the close for SPX is in the Today card/.test(p), "the Today card has a priced range and levels, not a projected path");
  assert.match(p, /The ML lab is not running\. Nothing here is a model output\./);
  assert.match(p, /none is estimated in its place/);
  assert.match(p, /data-testid="ml-lab-show-empty"/);
  // The state hook sits with the other hooks, before any early return.
  assert.ok(p.indexOf("const [showEmpty, setShowEmpty] = useState(false);") < p.indexOf("if (isLoading) {", p.indexOf("function MLProjectionPanel")) || p.indexOf("const [showEmpty, setShowEmpty] = useState(false);") < p.lastIndexOf("if (isLoading) {"));
});

test("a failed request says the lab could not be read, under no title that promises a path", () => {
  const p = readFileSync(new URL("../../client/src/components/MLProjectionPanel.tsx", import.meta.url), "utf8");
  const branch = p.slice(p.indexOf("if (error || !data) {"), p.indexOf("const notRunning ="));
  assert.match(branch, /The ML lab could not be read\. Nothing here is a model output\./);
  assert.ok(!/Projected Path|ML service unreachable/.test(branch.slice(0, branch.indexOf("  }\n\n"))), "no path title and no claim about the service on a failed request");
});
