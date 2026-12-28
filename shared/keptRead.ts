// shared/keptRead.ts
//
// A card that keeps its last good data after a newer read failed says so: a small chip with the time of the data shown,
// and in Details the reason. The chip carries the time only where the face has room for it under the word budget; the
// Details always do.
import { CARD_WORD_BUDGET, wordCount } from "./aiContext";
import { readAtText } from "./signalsCompact";

export interface KeptRead { chip: string; line: string }

export function keptRead(i: { failed: string | null | undefined; readAtMs: number | null | undefined; nowMs: number; faceText: string }): KeptRead | null {
  if (!i.failed) return null;
  const at = readAtText(i.readAtMs, i.nowMs);
  const long = at ? `update failed, shows ${at}` : "update failed";
  // The closed "Details" toggle counts too, as the phone scan counts it.
  const chip = wordCount(`${i.faceText} Details ${long}`) <= CARD_WORD_BUDGET ? long : "update failed";
  const why = i.failed.trim().replace(/\.$/, "");
  return { chip, line: `The newest read failed: ${why}. The data shown is ${at ? `from ${at}` : "from an earlier read"}.${/asked again/.test(why) ? "" : " It is asked again by itself."}` };
}
