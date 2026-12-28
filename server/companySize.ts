// Company size from Schwab, for the unusual-activity scanner's thresholds (server/uoaScanner.ts).
//
// Source: marketdata/v1/instruments with projection=fundamental, whose reply is
//   { instruments: [{ symbol, assetType, ..., fundamental: { marketCap, sharesOutstanding, ... } }] }.
// Schwab does not say whether marketCap is in dollars or in millions of dollars, so the unit is settled from the reply
// itself: shares outstanding times the price is the company's value in dollars, and the unit that lands within 20 times of
// it is the one (the two differ by a million times). No shares, no price, or neither unit fitting: size is not read.
// Nothing is typed in and nothing is assumed. One read a name a day; a read that never reached Schwab may be tried again.
export type SizeKind = "company" | "fund";
export interface SizeRead { kind: SizeKind; cap: number | null; readAtMs: number }
export type SizeResult = { ok: true; read: SizeRead } | { ok: false; why: string };

const pos = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : null);
const UNIT_SLACK = 20;

/** Pure: one instruments reply for one symbol. */
export function parseCompanySize(symbol: string, data: any, price: number | null, nowMs: number): SizeResult {
  const list: any[] = Array.isArray(data?.instruments) ? data.instruments : Array.isArray(data) ? data : [];
  const inst = list.find((i) => String(i?.symbol ?? "").toUpperCase() === symbol.toUpperCase());
  if (!inst) return { ok: false, why: "Schwab has no instrument with this symbol" };
  if (/^(ETF|INDEX|MUTUAL_FUND|COLLECTIVE_INVESTMENT)$/i.test(String(inst.assetType ?? ""))) return { ok: true, read: { kind: "fund", cap: null, readAtMs: nowMs } };
  const cap = pos(inst.fundamental?.marketCap), shares = pos(inst.fundamental?.sharesOutstanding), px = pos(price);
  if (cap == null) return { ok: false, why: "Schwab's reply has no market value" };
  if (shares == null || px == null) return { ok: false, why: "the market value's unit could not be checked: no shares outstanding or no price" };
  const worth = shares * px, fits = [cap, cap * 1e6].filter((v) => v / worth < UNIT_SLACK && worth / v < UNIT_SLACK);
  return fits.length === 1 ? { ok: true, read: { kind: "company", cap: fits[0], readAtMs: nowMs } } : { ok: false, why: "the market value does not fit the shares outstanding and the price" };
}

/** A failure that made no request: the desk was not connected, or its own request limit stood in the way. */
export const noRequestMade = (reason: string | null | undefined): boolean => /not connected|budget|throttle/i.test(String(reason ?? ""));
export const DAY_MS = 86_400_000;
export const RETRY_MS = 30 * 60_000;
export interface SizeStore { load(): Array<{ symbol: string } & SizeRead>; save(symbol: string, r: SizeRead): void }
type Fetch = (symbol: string) => Promise<{ data: unknown; reason: string | null }>;

/** The day's sizes. `ask` starts at most one read at a time and never more than one a day for a name. */
export class SizeBook {
  private reads = new Map<string, SizeRead>();
  private next = new Map<string, number>();
  private why = new Map<string, string>();
  private busy = false;
  private store: SizeStore | null;
  private fetch: Fetch;
  constructor(fetch: Fetch, store: SizeStore | null = null) {
    this.fetch = fetch; this.store = store;
    try { for (const { symbol, ...r } of store?.load() ?? []) { this.reads.set(symbol, r); this.next.set(symbol, r.readAtMs + DAY_MS); } } catch { /* no saved sizes: read again */ }
  }
  /** The last read size with its date (kept while a newer read is due), or why there is none. */
  get(symbol: string): SizeResult {
    const r = this.reads.get(symbol);
    return r ? { ok: true, read: r } : { ok: false, why: this.why.get(symbol) ?? "not asked for yet" };
  }
  async ask(symbol: string, price: number | null, nowMs: number): Promise<boolean> {
    if (this.busy || pos(price) == null || nowMs < (this.next.get(symbol) ?? 0)) return false;
    this.busy = true;
    this.next.set(symbol, nowMs + DAY_MS);
    try {
      const r = await this.fetch(symbol);
      if (r.data == null) {
        this.why.set(symbol, r.reason ?? "Schwab did not answer");
        if (noRequestMade(r.reason)) this.next.set(symbol, nowMs + RETRY_MS);
        return true;
      }
      const s = parseCompanySize(symbol, r.data, price, nowMs);
      if (s.ok) { this.reads.set(symbol, s.read); try { this.store?.save(symbol, s.read); } catch { /* kept in memory */ } }
      else this.why.set(symbol, s.why);
    } catch (e: any) { this.why.set(symbol, e?.message ?? "Schwab did not answer"); }
    finally { this.busy = false; }
    return true;
  }
}
