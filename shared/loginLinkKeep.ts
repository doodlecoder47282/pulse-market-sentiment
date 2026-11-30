// The Schwab login link, kept for the life of the browser tab.
//
// The link carries a one-time state value the server keeps for 15 minutes; the callback must be pasted into
// a panel holding that same link. The panel kept the link in memory only, so a full page reload lost it.
// Seen 2026-11-29: a browser that opens the Schwab sign-in in the SAME tab reloads Batcave on the way back,
// the panel shows a new link, and the callback from the sign-in just completed is refused ("does not match
// this sign-in"). Keeping the link in the tab's session storage lets the reloaded panel show the same one.
//
// What is kept is the login address only (its state value is a one-time anti-forgery number, not a
// credential). The callback's authorization code is never stored anywhere. No server check changes.

export interface KeptLoginLink { url: string; automatic?: boolean; returnTo?: "web" | "app"; at: number }

/** Minimal storage shape (sessionStorage in the browser; a plain object in tests). */
export interface KeyValueStore { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

export const LOGIN_LINK_KEY = "batcave.schwabLoginLink";

/** The kept link when it is still inside its window and was made for the same return target; otherwise null. */
export function readKeptLoginLink(store: KeyValueStore | null | undefined, returnTo: "web" | "app", nowMs: number, keepMs: number): KeptLoginLink | null {
  if (!store) return null;
  let raw: string | null = null;
  try { raw = store.getItem(LOGIN_LINK_KEY); } catch { return null; }
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as KeptLoginLink;
    if (!v || typeof v.url !== "string" || typeof v.at !== "number") return null;
    if (!/^https:\/\//.test(v.url) || !new URL(v.url).searchParams.get("state")) return null;
    if ((v.returnTo ?? "web") !== returnTo) return null;
    if (!(nowMs - v.at >= 0) || nowMs - v.at >= keepMs) return null;
    return v;
  } catch { return null; }
}

export function keepLoginLink(store: KeyValueStore | null | undefined, link: { url: string; automatic?: boolean; returnTo?: "web" | "app" }, nowMs: number): void {
  if (!store || !link?.url) return;
  try { store.setItem(LOGIN_LINK_KEY, JSON.stringify({ url: link.url, automatic: link.automatic, returnTo: link.returnTo ?? "web", at: nowMs })); } catch { /* storage unavailable: the link lives in memory only */ }
}

export function forgetLoginLink(store: KeyValueStore | null | undefined): void {
  if (!store) return;
  try { store.removeItem(LOGIN_LINK_KEY); } catch { /* storage unavailable */ }
}
