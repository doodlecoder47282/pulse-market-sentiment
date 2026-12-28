// server/geckoTerminal.ts
//
// The only door to GeckoTerminal (tests/quant/gecko-budget.test.ts checks that no other running server file fetches it):
// every call asks the one allowance in shared/geckoBudget.ts first. A refusal is not a failed read; it carries its reason.
import { GeckoBudget, type GeckoUse } from "../shared/geckoBudget";

const GT_BASE = "https://api.geckoterminal.com/api/v2";
const budget = new GeckoBudget();

export class GeckoNotRead extends Error {
  readonly reason: string;
  readonly retryAfterMs: number;
  constructor(reason: string, retryAfterMs: number) { super(`not read: ${reason}`); this.reason = reason; this.retryAfterMs = retryAfterMs; }
}

/** GET a GeckoTerminal path. `waitMs`: how long the caller can wait for its turn (the pool search waits; the rest do not). */
export async function geckoJson(path: string, use: GeckoUse, waitMs = 0, timeoutMs = 12_000): Promise<any> {
  const giveUpAt = Date.now() + waitMs;
  for (;;) {
    const now = Date.now(), a = budget.ask(use, now);
    if (a.ok) break;
    if (now + a.retryAfterMs > giveUpAt) throw new GeckoNotRead(a.reason, a.retryAfterMs);
    await new Promise((r) => setTimeout(r, a.retryAfterMs + 5));
  }
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(`${GT_BASE}${path}`, { signal: ctl.signal, headers: { accept: "application/json", "user-agent": "batcave-terminal/1.0" } });
    if (r.status === 429) budget.tooMany(Date.now());
    if (!r.ok) throw new Error(`${r.status} GeckoTerminal ${path.slice(0, 70)}`);
    budget.answered(Date.now());
    return await r.json();
  } finally { clearTimeout(t); }
}
