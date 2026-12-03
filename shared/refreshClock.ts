// When the Schwab refresh token's seven-day clock restarts.
//
// A refresh token lasts seven days from the sign-in that issued it. Schwab's answer to an access-token
// refresh carries a refresh_token field every time; when it is the same token as before, its seven days
// have not restarted. Restarting the clock on every refresh made the settings panel show "6 days 23 hours"
// right up to the moment the token expired (seen 2026-12-03: 6d 23h at 2:58 PM ET, rejected at 4:31 PM).
// The clock restarts only when a different token comes back. Pure, no I/O.

export const REFRESH_TOKEN_LIFE_MS = 7 * 24 * 60 * 60 * 1000;

export function refreshExpiryAfterRefresh(prevToken: string, prevExpiresAt: number, returnedToken: string | null | undefined, nowMs: number): number {
  return returnedToken && returnedToken !== prevToken ? nowMs + REFRESH_TOKEN_LIFE_MS : prevExpiresAt;
}
