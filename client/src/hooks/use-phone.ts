import { useEffect, useState } from "react";

/** The phone layout's width: under Tailwind's `sm`, so a class with `sm:` and this hook change at the same pixel. */
export const PHONE_QUERY = "(max-width: 639px)";

/** True on a phone. Read at first render, so a phone never draws the wide layout first. */
export function usePhone(): boolean {
  const [phone, setPhone] = useState(() => { try { return window.matchMedia(PHONE_QUERY).matches; } catch { return false; } });
  useEffect(() => {
    let mql: MediaQueryList;
    try { mql = window.matchMedia(PHONE_QUERY); } catch { return; }
    const on = () => setPhone(mql.matches);
    on();
    mql.addEventListener("change", on);
    return () => mql.removeEventListener("change", on);
  }, []);
  return phone;
}
