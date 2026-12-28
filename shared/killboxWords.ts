// The Killbox's with-volume line (master list X15). The card's levels count open interest alone; the same three levels
// with a quarter of the volume added are a second reading, named here for the Details and Copy for AI and never drawn.
import { HYBRID_VOLUME_WEIGHT } from "./gammaBasis";
import { levelCalcWord } from "./levelPlainName";

type Three = { callWall: number | null; putWall: number | null; gammaFlip: number | null };
const n = (v: number | null) => (v == null ? "none" : v.toLocaleString("en-US", { maximumFractionDigits: 1 }));
const near = (a: number | null, b: number | null) => (a == null || b == null ? a === b : Math.round(a) === Math.round(b));

export function killboxVolumeLine(served: Three, withVolume: Three | null, openInterest: number | null | undefined): string {
  if (!(typeof openInterest === "number" && openInterest > 0)) return "Open interest not read: there are no levels, with volume or without.";
  const basis = "These levels count open interest alone: positions as of the last close.";
  if (!withVolume) return `${basis} The chain reports no trading volume right now, so there is no with-volume reading.`;
  if (near(served.callWall, withVolume.callWall) && near(served.putWall, withVolume.putWall) && near(served.gammaFlip, withVolume.gammaFlip)) return `${basis} Adding ${HYBRID_VOLUME_WEIGHT * 100}% of the day's volume does not move them.`;
  return `${basis} With ${HYBRID_VOLUME_WEIGHT * 100}% of the day's volume added: ${levelCalcWord("map-calming-above")} ${n(withVolume.callWall)}, ${levelCalcWord("map-swing-below")} ${n(withVolume.putWall)}, ${levelCalcWord("net-zero")} ${n(withVolume.gammaFlip)}. Volume is not position: a contract traded twice counts twice.`;
}
