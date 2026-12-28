// shared/cryptoRecordWords.ts
//
// The new-coin scanner's record in words. One line stays on the card's face: not for real money, how far the count has
// come and how the graded coins ended, losses first. The method is behind Details (owner review, December 20, 2026, R-X3).
// Counts only; the sample size and the missing-data limit are the rule book's own (shared/cryptoRules.ts grading).
import { CRYPTO_RULES } from "./cryptoRules";

export interface CryptoRecordCounts { graded: number; hit5m: number; doubled: number; rugged: number; dead: number; /** Past the horizon and not priceable. */ noData?: number | null }
/** The record's read: still on its way, failed, or answered (`counts` null: the answer held none; `stale`: a later refresh failed). */
export type CryptoRecordRead = { state: "loading" } | { state: "failed" } | { state: "ok"; counts: CryptoRecordCounts | null; stale?: boolean };

const { minSample: NEED, maxNoDataShare: LIMIT } = CRYPTO_RULES.grading;
const MARK = `$${(CRYPTO_RULES.universe.targetMcapUsd / 1e6).toLocaleString("en-US")}M`;
const LIMIT_PCT = `${Math.round(LIMIT * 100)}%`;
const coins = (n: number) => `${n} coin${n === 1 ? "" : "s"}`;
/** A share just over the limit keeps a decimal, so it never reads as the limit itself. */
const pct = (x: number) => { const p = x * 100, whole = `${Math.round(p)}%`; return x > LIMIT && whole === LIMIT_PCT ? `${Math.max(p, LIMIT * 100 + 0.1).toFixed(1)}%` : whole; };

/** The share of finished coins that could not be priced (server/cryptoStats.ts survivorship); null when it was not sent. */
export const missingShare = (r: CryptoRecordCounts): number | null =>
  typeof r.noData !== "number" ? null : r.graded + r.noData > 0 ? r.noData / (r.graded + r.noData) : 0;

/** The line on the card's face. */
export function cryptoRecordFace(read: CryptoRecordRead): string {
  if (read.state === "loading") return "Not for real money. The record is still being read.";
  if (read.state === "failed") return "Not for real money. Record not read: the request failed.";
  const r = read.counts;
  if (!r) return "Not for real money. Record not read: the reply held no count.";
  const ends = r.graded > 0 ? `: ${r.rugged} rug pull${r.rugged === 1 ? "" : "s"}, ${r.dead} dead, ${r.doubled} doubled, ${r.hit5m} reached ${MARK}` : "";
  const old = read.stale ? " Not current: the last refresh failed." : "";
  const share = missingShare(r), over = share != null && share > LIMIT;
  const head = r.graded < NEED ? `Not for real money yet. ${r.graded} of ${NEED} coins graded`
    : over || share == null ? `Not for real money yet. ${coins(r.graded)} graded`
    : `Enough coins to count, not proof of profit. ${coins(r.graded)} graded`;
  const missing = over ? ` Too many results missing: ${pct(share)}, limit ${LIMIT_PCT}.` : share == null && r.graded >= NEED ? " Share of missing results not read." : "";
  return `${head}${ends}.${missing}${old}`;
}

/** The Details lines. */
export const CRYPTO_RECORD_METHOD: readonly string[] = [
  `Every Enter and Watch is saved and graded; the count above is the first Enter on each coin. No hit rate is claimed until ${NEED} different coins have been graded with ${LIMIT_PCT} or less of the data missing.`,
  "The desk's own caution, not a count: more than 90% of coins under a $1M market cap lose money.",
  "Scores follow fixed rules; they are not measured odds. The desk never places orders.",
];
