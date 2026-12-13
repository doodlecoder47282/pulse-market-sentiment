// server/insiderRoute.ts
//
// GET /api/insiders?symbol=NVDA&months=12|24: insider filings (SEC Form 4) for the Chart tab card and the chart's
// markers. The read can take seconds for an issuer with many filings (10 requests a second at most), so a read still
// running after a few seconds answers state "reading" with its progress and the page asks again; the read goes on.
//
// Sample edition (BATCAVE_EDITION=demo): the same reader runs on the written fixtures in server/fixtures/sec (no
// network), for any stock symbol, labelled as sample filings; dates are moved forward by whole weeks so the rows sit
// in the last months. ETFs, indexes and crypto answer "not a filer" there too.
import type { Express } from "express";
import { etDate } from "../shared/exchangeCalendar";
import { windowStartFor, type InsiderResponse } from "../shared/insiders";
import { editionFromEnv } from "../shared/edition";
import { createInsiderReader, secContact, type FetchLike } from "./secEdgar";
import { readSample } from "./insiderSample";

const SYMBOL_RE = /^[A-Z0-9.$^\/-]{1,15}$/;
const READ_WAIT_MS = 8_000;

type Months = 12 | 24;
interface Running { promise: Promise<InsiderResponse>; progress: { done: number; total: number } }
const running = new Map<string, Running>();
const answered = new Map<string, { atMs: number; resp: InsiderResponse }>();
const keepMs = (r: InsiderResponse) => (r.state === "not_read" || r.state === "partial" ? 30_000 : r.state === "not_connected" ? 0 : 60_000);

let liveReader: ReturnType<typeof createInsiderReader> | null = null;
async function reader() {
  if (liveReader) return liveReader;
  const { sqliteInsiderStore } = await import("./insiderStore");
  liveReader = createInsiderReader({ fetch: fetch as unknown as FetchLike, contact: () => secContact(), store: sqliteInsiderStore() });
  return liveReader;
}

// ── Route ──────────────────────────────────────────────────────────────────

export function registerInsiderRoutes(app: Express): void {
  app.get("/api/insiders", async (req, res) => {
    const symbol = String(req.query.symbol ?? "").trim().toUpperCase();
    const months: Months = String(req.query.months ?? "12") === "24" ? 24 : 12;
    if (!symbol || !SYMBOL_RE.test(symbol)) return res.status(400).json({ message: "symbol required (letters, digits, . - / $ ^; up to 15)" });
    try {
      if (editionFromEnv() === "demo") return res.json(await readSample(symbol, months));
      const key = `${symbol}|${months}`;
      const hit = answered.get(key);
      if (hit && Date.now() - hit.atMs < keepMs(hit.resp)) return res.json(hit.resp);
      let run = running.get(key);
      if (!run) {
        const rd = await reader();
        const progress = { done: 0, total: 0 };
        const promise = rd.read(symbol, months, (d, t) => { progress.done = d; progress.total = t; })
          .then((r) => { answered.set(key, { atMs: Date.now(), resp: r }); return r; })
          .finally(() => { running.delete(key); });
        run = { promise, progress };
        running.set(key, run);
      }
      const r = await Promise.race([run.promise, new Promise<null>((ok) => setTimeout(() => ok(null), READ_WAIT_MS))]);
      if (r) return res.json(r);
      const p = run.progress;
      return res.json({
        symbol, state: "reading", reason: null, months, windowStart: windowStartFor(etDate(), months), issuer: null, readAtMs: null,
        filingsInWindow: p.total, filingsRead: p.done, failed: [], trades: [], derivatives: [], footnotes: [], amendments: [],
        totals: { P: { count: 0, shares: 0, value: null, n: 0, unpriced: 0 }, S: { count: 0, shares: 0, value: null, n: 0, unpriced: 0 } },
        byCode: {}, plan: { sales: 0, checked: 0, unchecked: 0, notStated: 0 }, lastFiled: null, progress: { ...p }, capped: null,
      } satisfies InsiderResponse);
    } catch (e: any) {
      console.warn("[insiders] read failed:", String(e?.message ?? e).slice(0, 200));
      res.status(500).json({ message: "insider filings read failed" });
    }
  });
}
