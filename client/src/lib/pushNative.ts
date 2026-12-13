/**
 * pushNative.ts: iPhone push from inside the Capacitor app (owner, 2026-12-12: "iPhone push from the start").
 *
 * The app loads the live site (capacitor.config.json server.url); Capacitor injects its native bridge into that
 * page, so the PushNotifications plugin (@capacitor/push-notifications, installed in the iOS project; see
 * docs/PUSH_SETUP.md) is reached through registerPlugin from @capacitor/core. No push package is bundled into the
 * website: in a plain browser nothing here loads, and an app build without the native plugin reports
 * "plugin_missing" instead of crashing.
 *
 * The APNs device token is kept in this browser's storage so the sheet can tell the server which iPhone it is
 * (turn off, send a test). It is not a credential: nothing can be sent to it without the server's own APNs key.
 */
import { isNativeApp } from "./queryClient";

type Receive = "prompt" | "prompt-with-rationale" | "granted" | "denied";
interface Listener { remove: () => Promise<void> }
interface PushPlugin {
  checkPermissions(): Promise<{ receive: Receive }>;
  requestPermissions(): Promise<{ receive: Receive }>;
  register(): Promise<void>;
  addListener(event: "registration", cb: (t: { value: string }) => void): Promise<Listener>;
  addListener(event: "registrationError", cb: (e: { error: string }) => void): Promise<Listener>;
}

const TOKEN_KEY = "batcave.push.token";
let plugin: PushPlugin | null = null;

async function getPlugin(): Promise<PushPlugin | "missing" | null> {
  if (!isNativeApp()) return null;
  try {
    const { Capacitor, registerPlugin } = await import("@capacitor/core");
    if (!Capacitor.isPluginAvailable("PushNotifications")) return "missing";
    plugin ??= registerPlugin<PushPlugin>("PushNotifications");
    return plugin;
  } catch {
    return "missing";
  }
}

export type PushPermission = "browser" | "plugin_missing" | "prompt" | "denied" | "granted";

/** Where this device stands, without asking the user anything. */
export async function pushPermission(): Promise<PushPermission> {
  const p = await getPlugin();
  if (p === null) return "browser";
  if (p === "missing") return "plugin_missing";
  try {
    const { receive } = await p.checkPermissions();
    return receive === "granted" ? "granted" : receive === "denied" ? "denied" : "prompt";
  } catch {
    return "plugin_missing";
  }
}

/** Asks iOS for permission (only the first time does iOS show its prompt) and waits for the APNs token. */
export async function obtainPushToken(timeoutMs = 20_000): Promise<{ token: string } | { denied: true } | { error: string }> {
  const p = await getPlugin();
  if (p === null) return { error: "push works in the iPhone app" };
  if (p === "missing") return { error: "this app build has no push plugin" };
  try {
    const { receive } = await p.requestPermissions();
    if (receive === "denied") return { denied: true };
    if (receive !== "granted") return { error: "permission was not given" };
  } catch (e: any) {
    return { error: String(e?.message ?? e).slice(0, 120) };
  }
  const subs: Listener[] = [];
  let done: (r: { token: string } | { error: string }) => void = () => {};
  const result = new Promise<{ token: string } | { error: string }>((resolve) => { done = resolve; });
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    // Listen first, then register: iOS can answer quickly.
    subs.push(await p.addListener("registration", (t) => done({ token: t.value })));
    subs.push(await p.addListener("registrationError", (e) => done({ error: String(e?.error ?? "registration failed").slice(0, 120) })));
    timer = setTimeout(() => done({ error: "iOS gave no push token in time (is the Push Notifications capability on?)" }), timeoutMs);
    p.register().catch((e: any) => done({ error: String(e?.message ?? e).slice(0, 120) }));
    return await result;
  } catch (e: any) {
    return { error: String(e?.message ?? e).slice(0, 120) };
  } finally {
    if (timer) clearTimeout(timer);
    for (const s of subs) void s.remove();
  }
}

export function savedPushToken(): string | null {
  try { return window.localStorage.getItem(TOKEN_KEY); } catch { return null; }
}
export function savePushToken(token: string | null): void {
  try { if (token) window.localStorage.setItem(TOKEN_KEY, token); else window.localStorage.removeItem(TOKEN_KEY); } catch { /* this session only */ }
}
