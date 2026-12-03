import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { refreshExpiryAfterRefresh, REFRESH_TOKEN_LIFE_MS } from "../../shared/refreshClock";

test("the refresh token's seven days restart only when a different token comes back", () => {
  const now = 1_800_000_000_000, old = now + 3_600_000;
  assert.equal(refreshExpiryAfterRefresh("abc", old, "abc", now), old);
  assert.equal(refreshExpiryAfterRefresh("abc", old, undefined, now), old);
  assert.equal(refreshExpiryAfterRefresh("abc", old, "", now), old);
  assert.equal(refreshExpiryAfterRefresh("abc", old, "xyz", now), now + REFRESH_TOKEN_LIFE_MS);
});

test("the token refresh uses that rule and no longer restarts the clock on every refresh", () => {
  const src = readFileSync(new URL("../../server/schwab.ts", import.meta.url), "utf8");
  assert.match(src, /refreshExpiryAfterRefresh\(row\.refreshToken, row\.refreshExpiresAt, data\.refresh_token, now\)/);
  assert.doesNotMatch(src, /data\.refresh_token\s*\?\s*now \+ 7 \* 24/);
});
