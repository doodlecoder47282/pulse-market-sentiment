// A Models card whose reply never comes: the read ends at its deadline with a reason, and the card asks again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { paceOrRetry, readModelsCard } from "../../client/src/components/models/modelsReads";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("a reply that never comes ends at 25 s with a reason, and the request is dropped", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let sent: AbortSignal | undefined;
  t.mock.method(globalThis, "fetch", (_u: unknown, init: RequestInit) => { sent = init.signal ?? undefined; return new Promise(() => {}); });
  (globalThis as any).window ??= { localStorage: { getItem: () => null }, location: {} };
  let ended: Error | null = null;
  const done = readModelsCard("/api/models/opening-read")({}).catch((e) => { ended = e; });
  await Promise.resolve();
  t.mock.timers.tick(24_999); await new Promise((r) => setImmediate(r));
  assert.equal(ended, null);
  t.mock.timers.tick(1); await done;
  assert.match(String((ended as unknown as Error).message), /^no answer in 25 seconds/);
  assert.equal(sent?.aborted, true);
});

test("after a failed read a card asks again within 30 s; a good read keeps the session's pace", () => {
  for (const live of [60_000, 5 * 60_000, 10 * 60_000]) {
    const pace = paceOrRetry(live);
    assert.equal(pace({ state: { status: "error" } } as any), 30_000);
    assert.ok(pace({ state: { status: "success" } } as any) >= 60_000);
  }
});

test("the three cards all read through the bounded read", () => {
  const data = src("client/src/components/models/modelsData.tsx"), plan = src("client/src/components/models/useGamePlan.ts");
  assert.match(data, /readModelsCard<OpeningView>\("\/api\/models\/opening-read"\)/);
  assert.match(data, /readModelsCard<ScorecardView>\(`\/api\/models\/plan-scorecard\?view=/);
  assert.match(plan, /readModelsCard<GamePlan>\(`\/api\/models\/game-plan\?view=/);
  assert.doesNotMatch(data + plan, /apiRequest\("GET", [`"]\/api\/models\/(opening-read|plan-scorecard|game-plan)/);
});
