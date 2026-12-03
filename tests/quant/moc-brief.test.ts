// The Trade Desk brief: targets beyond the entry only, and no new entry after its own cutoff.
import { test } from "node:test";
import assert from "node:assert/strict";
import { targetsBeyond, cutoffLine } from "../../shared/mocBrief";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";

test("a long from 7394 is never given a target below it (the brief seen live offered zero-gamma 7392)", () => {
  const L = [{ name: "zero-γ", price: 7392 }, { name: "call wall", price: 7414 }, { name: "HVL", price: 7464 }];
  assert.equal(targetsBeyond(7394, "long", L), "call wall 7414 / HVL 7464");
  assert.equal(targetsBeyond(7414, "short", L), "zero-γ 7392");
  assert.equal(targetsBeyond(7470, "long", L), "no named level above the entry: manage by the stop and the time limit");
  assert.equal(targetsBeyond(7394, "long", [{ name: "zero-γ", price: 7394.6 }, { name: "gamma flip", price: 7400.2 }, { name: "T1", price: 7400.4 }, { name: "T2", price: 7432 }]), "gamma flip 7400 / T2 7432", "within a point of the entry is not a target; two names on one price count once");
});

test("from 3:45 PM ET to the close the brief says no new entry; not before, not after, not on a weekend", () => {
  const at = (d: string, m: number) => etWallToEpochMs(d, m);
  assert.equal(cutoffLine(at("2026-12-03", 15 * 60 + 44)), null);
  assert.match(cutoffLine(at("2026-12-03", 15 * 60 + 48)) ?? "", /^- PAST THE CUTOFF: 12 minutes to the close\. No new entry from this brief/);
  assert.match(cutoffLine(at("2026-12-03", 15 * 60 + 45)) ?? "", /15 minutes to the close/);
  assert.equal(cutoffLine(at("2026-12-03", 16 * 60 + 1)), null);
  assert.equal(cutoffLine(at("2026-12-05", 15 * 60 + 50)), null);
});
