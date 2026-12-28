// server/pricedPathsReader.ts
//
// When each of the six priced paths is read (server/pricedPaths.ts reads them): every symbol on its own clock, one read
// at a time, shared by every screen. A symbol that was read is due again after its hold; one that failed is due again,
// alone, after PATH_HOLD_MS. No read is started, the first after a restart included, while the screens are using more than
// PATH_YIELD_AT of the minute's requests; that is checked before each symbol, not once for the six. No Schwab import, so
// the schedule is tested with a clock and a counter of its own (tests/quant/priced-paths.test.ts).
import { NO_OPTIONS_WHY, PATHS_COST, PATH_HOLD_MS, PATH_SYMBOLS, PATH_YIELD_AT, READING_WHY, WAIT_WHY, notReadPath, type PathName, type PricedPath, type PricedPathsReply } from "../shared/pricedPaths";

export interface PathsReaderDeps {
  read: (s: { key: string; name: PathName }, nowMs: number) => Promise<PricedPath>;
  /** Schwab requests sent in the last minute. */
  used: () => number;
  /** How long a symbol that was read is kept. */
  holdMs: (nowMs: number) => number;
  now: () => number;
  /** Runs the refresh as a background request (server/schwab.ts). */
  background?: (run: () => Promise<void>) => Promise<void>;
  /** How long a first reader waits for the six; what is not in by then says so and arrives on the next ask. */
  firstWaitMs?: number;
}

export function createPathsReader(d: PathsReaderDeps): (nowMs?: number) => Promise<PricedPathsReply> {
  const held = new Map<string, { at: number; path: PricedPath }>();
  let running: Promise<void> | null = null, putOff = false;
  const due = (s: { name: string }, nowMs: number): boolean => {
    const h = held.get(s.name);
    return !h || nowMs - h.at >= (h.path.state === "ok" ? d.holdMs(nowMs) : PATH_HOLD_MS);
  };
  const refresh = async (): Promise<void> => {
    for (const s of PATH_SYMBOLS) {
      if (!due(s, d.now())) continue;
      if (d.used() > PATH_YIELD_AT) { putOff = true; return; }
      let path: PricedPath;
      try { path = await d.read(s, d.now()); }
      catch (e: any) { path = notReadPath(s.name, String(e?.reason ?? e?.message ?? NO_OPTIONS_WHY).slice(0, 160)); }
      held.set(s.name, { at: d.now(), path });
      await new Promise<void>((r) => { setImmediate(r); });
    }
  };
  return async (nowMs = d.now()) => {
    const none = PATH_SYMBOLS.some((s) => !held.has(s.name));
    if (!running) {
      putOff = false;
      if (PATH_SYMBOLS.some((s) => due(s, nowMs))) {
        if (d.used() > PATH_YIELD_AT) putOff = true;
        else running = (d.background ?? ((run) => run()))(refresh).finally(() => { running = null; });
      }
    }
    const run: Promise<void> | null = running;
    if (run) {
      if (none) await Promise.race([run, new Promise<void>((r) => { setTimeout(r, d.firstWaitMs ?? 12_000).unref?.(); })]);
      else run.catch(() => {});
    }
    const ats = [...held.values()].map((h) => h.at);
    return { asOfMs: ats.length ? Math.max(...ats) : nowMs, paths: PATH_SYMBOLS.map((s) => held.get(s.name)?.path ?? notReadPath(s.name, putOff ? WAIT_WHY : READING_WHY)), putOff, cost: PATHS_COST };
  };
}
