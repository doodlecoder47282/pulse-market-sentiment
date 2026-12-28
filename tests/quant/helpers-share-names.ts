// Every level name a Models share picture can draw, from the name table and the chart's own levels, and a canvas that
// measures as Inter does, for the tests that hold the names inside the picture's panels.
import { LEVEL_CALCS, levelCalcName, type LevelCalcId } from "../../shared/levelPlainName";
import { MODEL_LEVEL_WORDS, modelLevelName } from "../../shared/modelLevelWords";
import { fractalTag } from "../../shared/fractalLevels";
import { interWidth } from "./helpers-inter-widths";

const cap = (s: string) => { const w = s.toLowerCase().replace(/\b([rs])([12])\b/g, (_m, a, b) => `${a.toUpperCase()}${b}`); return w.charAt(0).toUpperCase() + w.slice(1); };
const FRACTAL = [...["day", "week", "month"].flatMap((p) => ["p", "r1", "s1", "r2", "s2"].map((k) => `pivot:${p}:${k}`)), ...["pdh", "pdl", "pwh", "pwl", "pmh", "pml", "h20", "l20"].map((k) => `recent:${k}`), "area:1"];
export const SHARE_LEVEL_NAMES = Array.from(new Set([
  ...Object.values(LEVEL_CALCS).map((w) => w.name),
  ...Object.keys(MODEL_LEVEL_WORDS).map((k) => modelLevelName(k)),
  ...FRACTAL.map((k) => cap(fractalTag(k)!)),
  "Hold line", "Unusual-volume area",
  ...(["map-calming-above", "map-swing-below", "max-pain-expiry", "call-side-above", "put-side-below", "max-pain"] as LevelCalcId[]).flatMap((c) => [`${levelCalcName(c)} Sep 30, 2026`, `${levelCalcName(c)} Dec 24`]),
]));

/** A canvas that measures as Inter does. */
export function interDoc() {
  const canvas = () => {
    const ctx: any = new Proxy({ font: "", measureText: (t: string) => { const m = /^(\d+) ([\d.]+)px/.exec(ctx.font); return { width: interWidth(String(t), Number(m?.[2] ?? 12), Number(m?.[1] ?? 400) >= 600 ? 600 : 400) }; } } as any, {
      get: (o, k) => (k in o ? o[k] : String(k).startsWith("create") ? () => ({ addColorStop() {} }) : () => undefined), set: (o, k, v) => { o[k] = v; return true; } });
    return { width: 0, height: 0, getContext: () => ctx };
  };
  return { createElement: canvas } as unknown as Document;
}
