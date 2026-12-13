// server/demoClock.ts
//
// The demo edition's clock (BATCAVE_DEMO_CLOCK), for reproducing in-session behaviour at any hour.
//
// The simulated market (server/demoMarket.ts) moves prices only inside a regular session: sessionState(t) reads the
// Eastern wall clock of `t` against the exchange calendar, and every engine, cache and poller (the 0DTE tracker's
// session window, server/odteTracker.ts inTrackerSession) reads the same wall clock. So a CI run outside market hours
// never sees a page whose data changes on every poll, and a slowdown that only shows in the session (the Heatseeker
// tab, 2026-12-08) cannot be measured then.
//
// BATCAVE_DEMO_CLOCK="HH:MM" (Eastern wall time inside the regular session, e.g. "10:30") moves this process's clock
// so that, when the server starts, it is that time on the latest trading day (today when today is one, else the
// trading day before). The clock then runs at the normal rate. Only the demo edition reads it
// (editionFromEnv() === "demo"); the personal and investor editions never shift their clock, whatever the variable
// says. It is read once, when this module is first imported (server/index.ts imports it first, so every other module
// already sees the moved clock), from the process environment (not from .env files, which load later).
//
// The browser keeps its own clock: a test that wants the page in the session too reads the offset from
// GET /api/demo/clock and moves the page's Date by the same amount (tests/ux/phone-layout-scan.mjs, Part E).
import { editionFromEnv } from "../shared/edition";
import { etDate, isTradingDay, prevTradingDay, REGULAR_OPEN_MIN, sessionCloseMinutes, etWallToEpochMs, type IsoDate } from "./exchangeCalendar";

export interface DemoClockInfo {
  /** Milliseconds added to the real clock. */
  offsetMs: number;
  /** The requested Eastern wall time ("10:30") and the session date it was placed on. */
  wall: string;
  date: IsoDate;
  /** The moved clock when the server started (epoch ms). */
  startedAt: number;
}

/** Where "HH:MM" Eastern lands: on the latest trading day at or before the real date, inside its regular session. */
export function demoClockTarget(spec: string | undefined | null, realNow: number): { at: number; date: IsoDate; wall: string } | null {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(String(spec ?? ""));
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  let date = etDate(realNow);
  if (!isTradingDay(date)) date = prevTradingDay(date);
  const close = sessionCloseMinutes(date);
  if (close == null || minutes < REGULAR_OPEN_MIN || minutes >= close) return null;
  const wall = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  return { at: etWallToEpochMs(date, minutes), date, wall };
}

let installed: DemoClockInfo | null = null;

/** The clock shift in force, or null (no shift: every edition but demo, or no BATCAVE_DEMO_CLOCK). */
export function demoClockInfo(): DemoClockInfo | null {
  return installed;
}

/**
 * Moves the process clock (Date.now() and new Date()) by a fixed offset. Demo edition only; a no-op otherwise.
 * Dates built from a value (new Date(ms), Date.parse, Date.UTC) are unchanged; only "now" moves.
 */
export function installDemoClock(env: Record<string, string | undefined> = process.env, realNow: number = Date.now()): DemoClockInfo | null {
  if (installed) return installed;
  const spec = env.BATCAVE_DEMO_CLOCK;
  if (!spec || editionFromEnv(env) !== "demo") return null;
  const target = demoClockTarget(spec, realNow);
  if (!target) {
    console.warn(`[demoClock] BATCAVE_DEMO_CLOCK="${spec}" ignored: give an Eastern wall time inside the regular session, e.g. "10:30"`);
    return null;
  }
  const offsetMs = target.at - realNow;
  const Real = Date;
  const shifted = function Date(this: unknown, ...args: unknown[]) {
    if (!new.target) return new Real(Real.now() + offsetMs).toString();
    return args.length ? new (Real as any)(...args) : new Real(Real.now() + offsetMs);
  } as unknown as DateConstructor;
  shifted.prototype = Real.prototype;
  (shifted as any).now = () => Real.now() + offsetMs;
  (shifted as any).parse = Real.parse;
  (shifted as any).UTC = Real.UTC;
  (globalThis as any).Date = shifted;
  installed = { offsetMs, wall: target.wall, date: target.date, startedAt: target.at };
  console.log(`[demoClock] demo clock moved to ${target.date} ${target.wall} ET (offset ${Math.round(offsetMs / 1000)} s); sample data only`);
  return installed;
}

installDemoClock();
