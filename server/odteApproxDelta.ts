// server/odteApproxDelta.ts
//
// Rough delta from |strike - spot| and the daily expected move, for a 0DTE alert whose contract carries none. Not a
// Black-Scholes delta. With no expected move read there is no delta: null. (Fixed 0.7, 0.5 and 0.3 used to stand in, and
// a contract was then picked and its gain worked out from them.) Pure.

export function approxDelta(strike: number, spot: number, oneDayEM: number, side: "call" | "put"): number | null {
  if (!Number.isFinite(oneDayEM) || oneDayEM <= 0) return null;
  // Standard 1 sigma = the expected move. Rough cumulative-normal-style mapping, clamped to [0.05, 0.95].
  const z = side === "call" ? (spot - strike) / oneDayEM : (strike - spot) / oneDayEM;
  return Math.max(0.05, Math.min(0.95, 0.5 + 0.5 * Math.tanh(z)));
}
