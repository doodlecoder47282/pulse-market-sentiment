import { useEffect, useState } from "react";

/** The phone layout's width: under Tailwind's `sm`, so a class with `sm:` and this hook change at the same pixel. */
export const PHONE_QUERY = "(max-width: 639px)";

/** Narrower than any screen the app is read on. */
const NARROWEST_PX = 240;

/** True on a phone. Read at first render, so a phone never draws the wide layout first. */
export function usePhone(): boolean {
  const [phone, setPhone] = useState(() => { try { return window.matchMedia(PHONE_QUERY).matches; } catch { return false; } });
  useEffect(() => {
    let mql: MediaQueryList;
    try { mql = window.matchMedia(PHONE_QUERY); } catch { return; }
    // A window narrower than any screen is not a phone: a full-page picture makes the window 1 px wide for a moment, and
    // the switch to the phone's layout and back drew the side cards again (CI at 1920 px, December 28, 2026).
    const on = () => { if (window.innerWidth >= NARROWEST_PX) setPhone(mql.matches); };
    on();
    mql.addEventListener("change", on);
    return () => mql.removeEventListener("change", on);
  }, []);
  return phone;
}
