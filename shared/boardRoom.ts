// shared/boardRoom.ts
//
// The room a horizon board card (0DTE, Month, 3 Months) holds while its view is read, about 2 to 4 seconds the first time.
// On a phone the six side cards sit above the model's lower sections, and their loading cards were one line each: when the
// read landed the page under them grew by about 1,000 px at once and had to be drawn again. A card now holds the height it
// drew last on this device at this width, else on a phone its usual height on the sample. Pure.
export type RoomKind = "trend" | "levels" | "range" | "expiries" | "events" | "strip" | "periods";
export const BOARD_ROOM_KEY = "bc-board-room";
/** Usual heights at 390 px, read off CI's picture of the sample's 3 Months view (run 52221174057), to the nearest 5 px. The periods card is below everything: none held. */
export const BOARD_ROOM_PHONE: Record<RoomKind, number | null> = { trend: 195, levels: 320, range: 175, expiries: 240, events: 240, strip: 230, periods: null };
const PHONE_MAX = 640, MAX_ROOM = 4000;
export const roomKey = (card: string, width: number): string => `${card}@${Math.round(width)}`;
function parse(raw: string | null): Record<string, number> {
  try { const x = JSON.parse(raw ?? "{}"); return x && typeof x === "object" && !Array.isArray(x) ? x : {}; } catch { return {}; }
}
export function boardRoom(raw: string | null, card: string, kind: RoomKind, width: number): number | null {
  const h = parse(raw)[roomKey(card, width)];
  if (typeof h === "number" && h > 0 && h <= MAX_ROOM) return h;
  return width < PHONE_MAX ? BOARD_ROOM_PHONE[kind] : null;
}
/** The stored text with this card's height in it; the widths of the last few screens only. */
export function keepRoom(raw: string | null, card: string, width: number, height: number): string {
  const all = Object.entries(parse(raw)).filter(([k]) => k !== roomKey(card, width)).slice(-83);
  return JSON.stringify(Object.fromEntries([...all, [roomKey(card, width), Math.round(height)]]));
}
