// The squeeze dial's points in words (server/playbook.ts computeSqueezeIndicator). Pure.
export interface SqueezePoint { up: number; down: number }

/** "+25", "-6", or "+15 -15" for a rule that adds to both sides. */
export function squeezePoints(c: SqueezePoint): string {
  return [c.up ? `+${c.up}` : "", c.down ? `-${c.down}` : ""].filter(Boolean).join(" ") || "0";
}

/** The sum behind the score, so a reader can check it. */
export function squeezeSum(cs: readonly SqueezePoint[], score: number): string {
  const up = cs.reduce((s, c) => s + c.up, 0), down = cs.reduce((s, c) => s + c.down, 0);
  const held = up - down !== score ? ", held to the range -100 to +100" : "";
  return `Up ${up} less down ${down} = ${score > 0 ? "+" : ""}${score}${held}. The points are set by hand.`;
}
