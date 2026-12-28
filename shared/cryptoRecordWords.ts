// shared/cryptoRecordWords.ts
//
// The new-coin scanner's record and tracking rule in words (owner review, December 20, 2026, R-X3): one short chip on the
// card, the rest behind its Details. Counts only, every one with its n; no rate until the sample the rules ask for.
export interface CryptoRecordCounts { graded: number; minGradedForSample: number; sampleReady: boolean; hit5m: number; doubled: number; rugged: number; dead: number }

/** The state on the card's face: the scanner is being tracked, and how far the count has come. */
export const cryptoTrackingChip = (r: CryptoRecordCounts | null): string =>
  r ? `Tracking only: ${r.graded} of ${r.minGradedForSample} coins graded` : "Tracking only: record not read yet";

/** The Details lines. */
export function cryptoRecordLines(r: CryptoRecordCounts | null, markCapUsd: number): string[] {
  return [
    r ? `Record so far, of the first Enter on each coin: ${r.graded} graded (n=${r.graded}), ${r.minGradedForSample} needed${r.sampleReady ? ", so the sample is reached" : ""}. Of those, ${r.hit5m} reached a $${(markCapUsd / 1e6).toLocaleString("en-US")}M market cap, ${r.doubled} doubled, ${r.rugged} were rug pulls and ${r.dead} went dead.`
      : "Record so far: not read yet.",
    "Every Enter and Watch is saved and graded. No hit rate is claimed until 50 different coins have been graded with 20% or less of the data missing.",
    "The desk's own caution, not a count: more than 90% of coins under a $1M market cap lose money.",
    "Scores follow fixed rules; they are not measured odds. The desk never places orders.",
  ];
}
