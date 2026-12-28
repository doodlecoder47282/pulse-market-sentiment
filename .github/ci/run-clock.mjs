// The one stated clock of a CI run (coordinator, December 28, 2026).
//
// The sample market follows the wall clock, so a run that crossed 9:30 AM Eastern failed on branches that could not
// cause it: checks that need a few hours of session found a few minutes of it, and a page of the base build was
// compared with a page of head opened on the other side of a minute, a phase or the open. So a run states one moment,
// and every sample server, every script that asks about "now" and every page of the run count from it.
//
//   MOMENTS         the moments, one per run in turn (the run number), so time-of-day faults are still met. All of them
//                   are on real dates near today: the latest full session, or the latest Saturday.
//   as a preload    node --import ./.github/ci/run-clock.mjs <script>: moves Date in that process. It works on any build
//                   (the base build is older than this file), and changes nothing unless RUN_CLOCK_AT is set.
//   as a module     clockBrowser(browser): the pages opened by it count from the same clock.
//   as a command    node .github/ci/run-clock.mjs --moment <name> [--held 1]: prints the environment lines for a shard;
//                   node --import <this file> <this file> --check <server> ...: says each server's time, and fails when one
//                   is not at the run's clock (as a preload the caller's own clock is the one to match).
//
// Two ways to run:
//   running   the clock starts at the moment and runs on. Every shard that looks at one build.
//   held      the servers stay at the moment, so the base build and head read the same market however far apart their
//             pages are opened. The servers first run for the 45 minutes before it (RUN_CLOCK_LEAD_MIN) while they are
//             warmed; when the file RUN_CLOCK_HOLD_FILE appears both step to the moment and stay. Every cache filled
//             while warming is older than it may be by then, so the second warm-up fills them all at the moment. A page
//             starts at the moment each time it loads and runs on, so its ages and polls work as ever.
// The moved clock changes Date only: timers and performance.now() are the real ones.
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Not covered by any of them: a half day (the moments take a full session) and a weekday evening after 8:00 PM or before
// 4:00 AM Eastern, when stocks trade overnight. Part D of the scan reads fixed examples of the closed states on every run.
export const MOMENTS = {
  "pre-market": { wall: "8:15", day: "session", say: "before the open" },
  open: { wall: "9:31", day: "session", say: "the open: a minute of session" },
  midday: { wall: "12:10", day: "session", say: "midday" },
  "last-hour": { wall: "15:05", day: "session", say: "the last hour" },
  "after-close": { wall: "16:25", day: "session", say: "after the close" },
  weekend: { wall: "11:00", day: "saturday", say: "a Saturday" },
};
export const LEAD_MIN = 45;

/** The run's moment: the one asked for, else the run number's turn. */
export function momentOf(asked, runNumber) {
  const names = Object.keys(MOMENTS);
  if (asked) { if (!names.includes(asked)) throw new Error(`no such moment: ${asked} (one of ${names.join(", ")})`); return asked; }
  const n = Number(runNumber);
  return names[(Number.isFinite(n) ? Math.abs(Math.trunc(n)) : 0) % names.length];
}

/** The epoch ms of a moment near `realNow`. `cal` is server/exchangeCalendar.ts. */
export function momentMs(name, realNow, cal) {
  const m = MOMENTS[name];
  let date = cal.etDate(realNow);
  const back = (d) => new Date(Date.parse(`${d}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const fits = (d) => (m.day === "saturday" ? new Date(`${d}T12:00:00Z`).getUTCDay() === 6 : cal.isTradingDay(d) && cal.sessionCloseMinutes(d) === 960);
  for (let i = 0; i < 15 && !fits(date); i++) date = back(date);
  const [h, min] = m.wall.split(":").map(Number);
  return cal.etWallToEpochMs(date, h * 60 + min);
}

const env = process.env;
// Never on a deployed server. Nothing the app builds or starts names this file or its variables, so it can only be loaded
// by a command that asks for it; and on a host that says it is one, it does nothing even then
// (tests/quant/run-clock.test.ts holds both).
const deployed = !!(env.RAILWAY_ENVIRONMENT || env.RAILWAY_PUBLIC_DOMAIN || env.RENDER || env.FLY_APP_NAME);
const on = !!env.RUN_CLOCK_AT && !deployed;
const AT = Number(env.RUN_CLOCK_AT), REAL0 = Number(env.RUN_CLOCK_REAL0), HELD = env.RUN_CLOCK_HELD === "1";
// Only a server is held (it is told where the hold file is); a script of a held run counts from the moment and runs on.
const HOLD_FILE = HELD ? env.RUN_CLOCK_HOLD_FILE || "" : "";

const Real = Date;
let offset = 0, heldAt = null;
export const realNow = () => Real.now();
/** A held run's script starts again at the moment (as its next page does), so its fixtures are never dated after the page. */
export function restartScriptClock() { if (on && HELD && !HOLD_FILE) offset = AT - Real.now(); }

if (on && !globalThis.__runClock) {
  const now = () => (heldAt != null ? heldAt : Real.now() + offset);
  const Shifted = function Date(...a) {
    if (!new.target) return new Real(now()).toString();
    return a.length ? Reflect.construct(Real, a, new.target) : Reflect.construct(Real, [now()], new.target);
  };
  Shifted.prototype = Real.prototype;
  Shifted.now = now; Shifted.parse = Real.parse; Shifted.UTC = Real.UTC;
  globalThis.Date = Shifted;
  globalThis.__runClock = { at: AT, held: HELD };
  if (HOLD_FILE) {
    offset = AT - LEAD_MIN * 60_000 - REAL0;
    const look = setInterval(() => { if (existsSync(HOLD_FILE)) { heldAt = AT; clearInterval(look); console.log(`[run clock] held at ${new Real(AT).toISOString()}`); } }, 100);
    look.unref();
  } else offset = AT - (HELD ? Real.now() : REAL0);
}

// Runs in the page before its own scripts. A held run's page starts at the moment on every load.
function pageClock({ at, off }) {
  const R = Date, o = at != null ? at - R.now() : off;
  const D = function Date(...a) {
    if (!new.target) return new R(R.now() + o).toString();
    return a.length ? Reflect.construct(R, a, new.target) : Reflect.construct(R, [R.now() + o], new.target);
  };
  D.prototype = R.prototype; D.now = () => R.now() + o; D.parse = R.parse; D.UTC = R.UTC;
  window.Date = D;
}
/** Every page of this browser counts from the run's clock. */
export function clockBrowser(browser) {
  if (!on) return browser;
  const make = browser.newContext.bind(browser);
  browser.newContext = async (o) => {
    restartScriptClock();
    const ctx = await make(o);
    await ctx.addInitScript(pageClock, HELD ? { at: AT, off: 0 } : { at: null, off: offset });
    return ctx;
  };
  return browser;
}
const et = (ms) => new Real(ms).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "full", timeStyle: "medium" });
/** The clock in words, for the log. */
export const clockWords = () => (on ? `${env.RUN_CLOCK_MOMENT || "stated"} (${et(AT)} ET), ${HELD ? "held there" : "running from there"}` : "the real clock");

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = process.argv.indexOf("--check");
  if (at > 0) {
    let off = 0;
    for (const url of process.argv.slice(at + 1).filter(Boolean)) {
      const now = await fetch(`${url}/api/demo/clock`).then((r) => r.json()).then((j) => Number(j.now)).catch(() => NaN);
      // A held server stands exactly at the moment; a running one is with this process, give or take the request.
      const ok = HELD ? now === AT : Math.abs(now - Date.now()) < 5_000;
      if (!ok) off++;
      console.log(`${ok ? "PASS" : "FAIL"} run clock: ${url} is at ${Number.isFinite(now) ? `${et(now)} ET` : "no time given"}, ${HELD ? "held" : "running"}${ok ? "" : `; the run is at ${et(HELD ? AT : Date.now())} ET`}`);
    }
    process.exit(off ? 1 : 0);
  }
  const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : ""; };
  const name = momentOf(arg("moment"), "");
  const cal = await import("../../server/exchangeCalendar.ts");
  const real = Real.now(), held = arg("held") === "1";
  console.log([`RUN_CLOCK_MOMENT=${name}`, `RUN_CLOCK_AT=${momentMs(name, real, cal)}`, `RUN_CLOCK_REAL0=${real}`, `RUN_CLOCK_HELD=${held ? "1" : ""}`].join("\n"));
}
