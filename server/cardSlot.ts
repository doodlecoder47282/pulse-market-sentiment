// server/cardSlot.ts
//
// One scheduled card and its slot. The slot is held while the card is being built, so two ticks never post it twice. A
// card that was not sent, because something it needs was not read, gives the slot back for the next tick until the
// window closes; the reason is logged each time. A card that was handed to Discord is never tried again. Pure.

export const SLOT_WINDOW_MIN = 15;

/** `notSent`: why nothing was sent, set only when the card stopped before any request to Discord. */
export interface CardResult { ok: boolean; preview: string; notSent?: string }

export async function postInSlot(o: {
  fired: Set<string>; key: string; minutesIn: number; label: string;
  post: () => Promise<CardResult>; save: () => void; log: (line: string) => void;
}): Promise<"skipped" | "done" | "retry" | "gave up"> {
  if (o.fired.has(o.key)) return "skipped";
  o.fired.add(o.key);
  o.save();
  const r = await o.post();
  if (!r?.notSent) return "done";
  if (o.minutesIn >= SLOT_WINDOW_MIN) { o.log(`${o.label} ${o.key}: not posted, ${r.notSent}. Its ${SLOT_WINDOW_MIN}-minute window is over`); return "gave up"; }
  o.fired.delete(o.key);
  o.save();
  o.log(`${o.label} ${o.key}: not posted, ${r.notSent}. Trying again on the next tick`);
  return "retry";
}
