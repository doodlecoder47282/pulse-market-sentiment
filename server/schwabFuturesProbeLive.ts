// server/schwabFuturesProbeLive.ts
//
// The one live futures probe of this process (GET /api/schwab/futures-probe). It hands the probe the existing
// token handling, the platform fetch and a READ of the cooldown, and nothing that can write Schwab state
// (server/schwabFuturesProbe.ts states the isolation).

import { getAccessToken, isDemoEdition, schwabCooldownRemainingMs } from "./schwab";
import { createFuturesProbe, type FuturesProbeReply } from "./schwabFuturesProbe";

const probe = createFuturesProbe({
  isDemo: isDemoEdition,
  getToken: () => getAccessToken(),
  fetch: (url, init) => fetch(url, init),
  cooldownRemainingMs: schwabCooldownRemainingMs,
});

export function runFuturesProbe(rawRoot: unknown): Promise<FuturesProbeReply> {
  return probe.run(rawRoot);
}
