// ModelLeadBanner: the first thing the Models tab says (owner, 2026-12-07): the level nearest the price and
// how far away it is, then the next level on the other side. "2 points under FASTER ABOVE 7,212. Floor
// 7,161 sits 48 below."
//
// The parts and the words come from shared/modelLead.ts (tested); this file only draws them, in the look of
// the Signals headline (the "Batcave pro heat" block in index.css: poster capitals on the heat, small text
// on a plate). Each level name is a tap target for its definition. It states where the price is; it never
// tells the reader what to do. The price is the freshest one already on the page: the intraday tape's when
// that is shown and newer than the model's read, else the model's own. It always says when each was read.
import LevelSetChip from "@/components/levels/LevelSetChip";
import DefineLevel from "@/components/DefineLevel";
import { chartPrice } from "@shared/modelChartWords";
import { leadPoints, leadStatus, leadWords, type LeadStatusIn, type ModelLead } from "@shared/modelLead";
import { MODEL_OWN_MARK, MODEL_OWN_TAG, modelLevelIsOwn, modelLevelSet, modelLevelTagFor, type LevelSourceLike } from "@shared/modelLevelWords";
import { defineLevel } from "@shared/levelGlossary";

export interface ModelLeadBannerProps {
  /** "SPX" or "SPY". */
  symbolLabel: string;
  /** "day", "week", "month" or "3 months": which view's levels these are. */
  viewLabel: string;
  /** The view's key ("daily"), for the set chip. */
  viewKey?: string;
  lead: ModelLead;
  status: Omit<LeadStatusIn, "hasLevels">;
  /**
   * Where this view's ceiling and floor come from. A ceiling or floor that is the model's own fallback (the
   * Signals card named none) is a different count: the banner says so and opens that count's own definition.
   */
  levelSource?: LevelSourceLike | null;
}

const pctText = (pct: number): string => `${pct < 0.1 ? pct.toFixed(2) : pct.toFixed(1)}% away`;

export default function ModelLeadBanner({ symbolLabel, viewLabel, viewKey, lead, status, levelSource }: ModelLeadBannerProps) {
  const w = leadWords(lead, levelSource);
  const st = leadStatus({ ...status, hasLevels: lead.state === "ok" });
  const n = lead.nearest;
  const otherLevels = lead.onIt ? [lead.above, lead.below] : [lead.other];
  const nOwn = !!n && modelLevelIsOwn(n.kind, levelSource);
  const means = n && nOwn ? defineLevel(modelLevelTagFor(n.kind, levelSource))?.means ?? w.means : w.means;
  // The set this one level was read from: the map's, or the model's own count with its own chain's time.
  const nearSet = n && viewKey ? modelLevelSet(viewKey, n.kind, levelSource) : null;
  return (
    <section className="bc-surface bc-lead" data-testid="models-lead" data-state={st.state} data-nearest={n?.kind ?? ""} aria-label={`Nearest level. ${w.text}`}>
      <div className="bc-heat bc-lead-heat">
        <div className="bc-heat-pool bc-heat-pool--a" aria-hidden="true" />
        <div className="bc-heat-pool bc-heat-pool--b" aria-hidden="true" />
        <div className="bc-heat-fade" aria-hidden="true" />
        <div className="bc-head">
          <div className="bc-head-main">
            <span className="bc-poster bc-spot" data-testid="models-lead-price">{symbolLabel} {lead.price != null ? chartPrice(lead.price) : "n/a"}</span>
            <span className={`bc-plate bc-plate--text${st.state === "live" ? "" : " bc-lead-warn"}`} data-testid="models-lead-state">{st.pill}</span>
          </div>
          <span className="bc-plate bc-plate--text">nearest level · {viewLabel} view</span>
          {n && nearSet && <LevelSetChip set={nearSet} takenAtMs={nearSet === "session" || nearSet === "week" ? (levelSource as any)?.readAtMs ?? null : status.chainAtMs ?? null} nameOnly onBright testId="models-lead-set-chip" />}
        </div>
        {n && w.nearest ? (
          <>
            <div className="bc-lead-row">
              <span className="bc-plate bc-lead-pre" data-testid="models-lead-distance">
                {lead.onIt ? "On it" : `${w.lead}`}{!lead.onIt ? <span className="bc-lead-pct"> · {pctText(n.pct)}</span> : null}
              </span>
              {nOwn && <span className="bc-plate bc-plate--text bc-lead-own" data-testid="models-lead-own">{MODEL_OWN_TAG}, not the Signals level</span>}
            </div>
            {/* The gradient sits on each piece of text itself, not on the heading: the name is inside a button. */}
            <h2 className="bc-poster bc-lead-headline" data-testid="models-lead-headline">
              <DefineLevel label={modelLevelTagFor(n.kind, levelSource)} value={w.nearest.price} sub={lead.onIt ? undefined : `${leadPoints(n.distance)} points`}><span className="bc-fire">{w.nearest.name}</span></DefineLevel>{" "}
              <span className="bc-fire bc-lead-number">{w.nearest.price}</span>
            </h2>
            {w.others.map((o, i) => {
              const lv = otherLevels.filter(Boolean)[i];
              return (
                <div className="bc-bar" key={o.kind} data-testid={`models-lead-other-${lv?.side ?? i}`}>
                  <span className="bc-bar-level">
                    <span className="bc-poster bc-bar-price">{o.price}</span>
                    <span className="bc-poster bc-bar-name"><DefineLevel label={modelLevelTagFor(o.kind, levelSource)} value={o.price} sub={lv ? `${leadPoints(lv.distance)} points` : undefined}>{o.name}{modelLevelIsOwn(o.kind, levelSource) ? ` · ${MODEL_OWN_MARK}` : ""}</DefineLevel></span>
                  </span>
                  <span className="bc-bar-phrase">{o.tail}</span>
                </div>
              );
            })}
            {w.gap && <div><span className="bc-plate bc-plate--text" data-testid="models-lead-gap">{w.gap}</span></div>}
          </>
        ) : (
          <h2 className="bc-poster bc-fire bc-lead-headline" data-testid="models-lead-headline">No levels read</h2>
        )}
      </div>
      <div className="bc-lead-foot">
        {means && <p className="bc-lead-means" data-testid="models-lead-means">{means}</p>}
        <p className="bc-lead-read" data-testid="models-lead-read">{st.line}</p>
      </div>
    </section>
  );
}
