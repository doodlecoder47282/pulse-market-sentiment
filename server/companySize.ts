// Company size from Schwab, for the unusual-activity scanner's thresholds (server/uoaScanner.ts).
//
// Source: marketdata/v1/instruments with projection=fundamental, whose reply is
//   { instruments: [{ symbol, assetType, ..., fundamental: { marketCap, sharesOutstanding, ... } }] }.
// Schwab does not say whether marketCap is in dollars or in millions of dollars. Two checks settle it, and both must hold:
//   1. For one name, shares outstanding times the price is the company's value; the unit that lands within 20 times of it
//      is the one (the two differ by a million times). Alone this passes wrongly when Schwab scales the value and the
//      shares the same way: both in millions reads a $4.6 trillion company as $4.6 million, both in thousands as $4.6 billion.
//   2. So the unit is proved first on two very large companies (PROOF_NAMES): each must read above $500 billion, in the
//      same unit. Until that holds, and whenever it stops holding, every company's size is not read.
// Nothing is typed in and nothing is assumed. One good read a name a day; a failed one is tried again after 30 minutes.
import { isIndexName } from "./uoaScanner";

export type SizeKind = "company" | "fund";
export interface SizeRead { kind: SizeKind; cap: number | null; readAtMs: number }
export type SizeResult = { ok: true; read: SizeRead } | { ok: false; why: string };

const pos = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : null);
const UNIT_SLACK = 20;
/** Dollars for one of Schwab's units of market value. */
export type CapUnit = 1 | 1_000_000;
/** Two companies far above the line: a fall in one's price cannot fail the proof, a wrong unit always does. */
export const PROOF_NAMES = ["AAPL", "MSFT"] as const;
export const PROOF_FLOOR = 500e9;
export type UnitProof = { ok: true; unit: CapUnit } | { ok: false; why: string };
type Fitted = { ok: true; read: SizeRead; unit: CapUnit | null } | { ok: false; why: string };

/** One reply with the unit its own shares and price point to; not yet proved (see rule 2 above). */
function fitted(symbol: string, data: any, price: number | null, nowMs: number): Fitted {
  const list: any[] = Array.isArray(data?.instruments) ? data.instruments : Array.isArray(data) ? data : [];
  const inst = list.find((i) => String(i?.symbol ?? "").toUpperCase() === symbol.toUpperCase());
  if (!inst) return { ok: false, why: "Schwab has no instrument with this symbol" };
  if (/^(ETF|INDEX|MUTUAL_FUND|COLLECTIVE_INVESTMENT)$/i.test(String(inst.assetType ?? ""))) return { ok: true, read: { kind: "fund", cap: null, readAtMs: nowMs }, unit: null };
  const cap = pos(inst.fundamental?.marketCap), shares = pos(inst.fundamental?.sharesOutstanding), px = pos(price);
  if (cap == null) return { ok: false, why: "Schwab's reply has no market value" };
  if (shares == null || px == null) return { ok: false, why: "the market value's unit could not be checked: no shares outstanding or no price" };
  const worth = shares * px, fits = ([1, 1_000_000] as const).filter((u) => (cap * u) / worth < UNIT_SLACK && worth / (cap * u) < UNIT_SLACK);
  return fits.length === 1 ? { ok: true, read: { kind: "company", cap: cap * fits[0], readAtMs: nowMs }, unit: fits[0] } : { ok: false, why: "the market value does not fit the shares outstanding and the price" };
}

/** Pure: the unit, from the replies for the two very large companies. */
export function proveUnit(answers: ReadonlyArray<{ symbol: string; data: unknown; price: number | null }>): UnitProof {
  const no = (why: string): UnitProof => ({ ok: false, why: `the unit of Schwab's market values is not proved: ${why}` });
  const units = new Set<CapUnit>();
  for (const name of PROOF_NAMES) {
    const a = answers.find((x) => x.symbol === name);
    if (!a) return no(`${name} was not read`);
    const r = fitted(name, a.data, a.price, 0);
    if (!r.ok) return no(`${name}, ${r.why}`);
    if (r.unit == null || r.read.cap == null || r.read.cap <= PROOF_FLOOR) return no(`${name} does not read above $500 billion`);
    units.add(r.unit);
  }
  return units.size === 1 ? { ok: true, unit: [...units][0] } : no("the two companies read in different units");
}

/** Pure: one instruments reply for one symbol, in the proved unit. A fund needs no unit; a company without one is not read. */
export function parseCompanySize(symbol: string, data: any, price: number | null, nowMs: number, proof: UnitProof): SizeResult {
  const r = fitted(symbol, data, price, nowMs);
  if (!r.ok || r.read.kind === "fund") return r.ok ? { ok: true, read: r.read } : r;
  if (!proof.ok) return proof;
  return r.unit === proof.unit ? { ok: true, read: r.read } : { ok: false, why: "the market value is not in the unit the two largest checks were in" };
}

export const DAY_MS = 86_400_000;
export const RETRY_MS = 30 * 60_000;
export interface SizeStore { load(): Array<{ symbol: string } & SizeRead>; save(symbol: string, r: SizeRead): void }
type Fetch = (symbol: string) => Promise<{ data: unknown; reason: string | null }>;
type Price = (symbol: string) => Promise<number | null>;
const NOT_PROVED: UnitProof = { ok: false, why: "the unit of Schwab's market values has not been checked yet" };

/** The day's sizes. `ask` runs one at a time: the unit's proof when it is due, then the name. */
export class SizeBook {
  private reads = new Map<string, SizeRead>();
  private next = new Map<string, number>();
  private why = new Map<string, string>();
  private busy = false;
  private proof: UnitProof = NOT_PROVED;
  private proofNext = 0;
  /** Set when the two companies were read and did not pass: no size stands, the saved ones included. */
  private refuted: string | null = null;
  private store: SizeStore | null;
  private fetch: Fetch;
  private price: Price;
  constructor(fetch: Fetch, price: Price, store: SizeStore | null = null) {
    this.fetch = fetch; this.price = price; this.store = store;
    try { for (const { symbol, ...r } of store?.load() ?? []) { this.reads.set(symbol, r); this.next.set(symbol, r.readAtMs + DAY_MS); } } catch { /* no saved sizes: read again */ }
  }
  /** The last read size with its date (kept while a newer read is due), or why there is none. */
  get(symbol: string): SizeResult {
    const r = this.reads.get(symbol);
    if (r?.kind === "company" && this.refuted) return { ok: false, why: this.refuted };
    return r ? { ok: true, read: r } : { ok: false, why: this.why.get(symbol) ?? "not asked for yet" };
  }
  private async prove(nowMs: number): Promise<void> {
    this.proofNext = nowMs + RETRY_MS;
    this.proof = NOT_PROVED;
    const answers: Array<{ symbol: string; data: unknown; price: number | null }> = [];
    for (const symbol of PROOF_NAMES) {
      const r = await this.fetch(symbol), price = r.data == null ? null : await this.price(symbol);
      if (r.data == null || pos(price) == null) {
        this.proof = { ok: false, why: `the unit of Schwab's market values could not be checked: ${symbol}, ${r.data == null ? r.reason ?? "Schwab did not answer" : "no price"}` };
        return;
      }
      answers.push({ symbol, data: r.data, price });
    }
    this.proof = proveUnit(answers);
    this.refuted = this.proof.ok ? null : this.proof.why;
    if (this.proof.ok) this.proofNext = nowMs + DAY_MS;
  }
  async ask(symbol: string, price: number | null, nowMs: number): Promise<boolean> {
    if (isIndexName(symbol) || this.busy || pos(price) == null || nowMs < (this.next.get(symbol) ?? 0)) return false;
    this.busy = true;
    this.next.set(symbol, nowMs + RETRY_MS);
    try {
      if (nowMs >= this.proofNext) await this.prove(nowMs);
      const r = await this.fetch(symbol);
      const s: SizeResult = r.data == null ? { ok: false, why: r.reason ?? "Schwab did not answer" } : parseCompanySize(symbol, r.data, price, nowMs, this.proof);
      if (!s.ok) { this.why.set(symbol, s.why); return true; }
      this.reads.set(symbol, s.read); this.next.set(symbol, nowMs + DAY_MS);
      try { this.store?.save(symbol, s.read); } catch { /* kept in memory */ }
    } catch (e: any) { this.why.set(symbol, e?.message ?? "Schwab did not answer"); }
    finally { this.busy = false; }
    return true;
  }
}
