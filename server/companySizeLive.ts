// The live company sizes: Schwab's instruments endpoint through the desk's own request budget, kept over a restart.
import { sqlite } from "./storage";
import { getQuotes, schwabFetchMeta } from "./schwab";
import { SizeBook, type SizeKind, type SizeStore } from "./companySize";
import { setSizeLookup } from "./uoaScanner";

const store: SizeStore = {
  // Only sizes read after the unit was proved are in this table (server/companySize.ts).
  load() {
    sqlite.exec("CREATE TABLE IF NOT EXISTS company_size_proved (symbol TEXT PRIMARY KEY, kind TEXT NOT NULL, cap REAL, read_ms INTEGER NOT NULL)");
    return (sqlite.prepare("SELECT symbol, kind, cap, read_ms FROM company_size_proved").all() as Array<{ symbol: string; kind: SizeKind; cap: number | null; read_ms: number }>)
      .map((r) => ({ symbol: r.symbol, kind: r.kind, cap: r.cap, readAtMs: r.read_ms }));
  },
  save(symbol, r) { sqlite.prepare("INSERT OR REPLACE INTO company_size_proved (symbol, kind, cap, read_ms) VALUES (?,?,?,?)").run(symbol, r.kind, r.cap, r.readAtMs); },
};

let book: SizeBook | null = null;
function live(): SizeBook {
  if (!book) {
    const b = new SizeBook(async (symbol) => { const r = await schwabFetchMeta("marketdata/v1/instruments", { symbol, projection: "fundamental" }); return r.freshness?.stale ? { data: null, reason: r.reason ?? "Schwab did not answer" } : { data: r.data, reason: r.reason }; },
      async (symbol) => (await getQuotes([symbol]))[0]?.last ?? null, store);
    book = b;
    setSizeLookup((s) => b.get(s));
  }
  return book;
}
/** Asked from the flow scan after a chain read; does not hold the scan up. */
export function askCompanySize(symbol: string, price: number | null, nowMs = Date.now()): void { void live().ask(symbol.toUpperCase(), price, nowMs); }
