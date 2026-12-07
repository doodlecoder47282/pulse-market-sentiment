// ModelLeadBanner: the first thing the Models tab says (owner, 2026-12-07): the level nearest the price and
// how far away it is, then the next level on the other side. "2 points under FASTER ABOVE 7,212. Floor
// 7,161 sits 48 below."
//
// The parts and the words come from shared/modelLead.ts (tested); this file only draws them, in the look of
// the Signals headline (the "Batcave pro heat" block in index.css: poster capitals on the heat, small text
// on a plate). Each level name is a tap target for its definition. It states where the price is; it never
// tells the reader what to do. The price is the freshest one already on the page: the intraday tape's when
// that is shown and newer than the model's read, else the model's own. It always says when each was read.
import DefineLevel from "@/components/DefineLevel";
import { chartPrice } from "@shared/modelChartWords";
import { leadPoints, leadStatus, leadWords, type LeadStatusIn, type ModelLead } from "@shared/modelLead";

export interface ModelLeadBannerProps {
  /** "SPX" or "SPY". */
  symbolLabel: string;
  /** "day", "week", "month" or "3 months": which view's levels these are. */
  viewLabel: string;
  lead: ModelLead;
  status: Omit<LeadStatusIn, "hasLevels">;
}

const pctText = (pct: number): string => `${pct < 0.1 ? pct.toFixed(2) : pct.toFixed(1)}% away`;

export default function ModelLeadBanner({ symbolLabel, viewLabel, lead, status }: ModelLeadBannerProps) {
  const w = leadWords(lead);
  const st = leadStatus({ ...status, hasLevels: lead.state === "ok" });
  const n = lead.nearest;
  const otherLevels = lead.onIt ? [lead.above, lead.below] : [lead.other];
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
        </div>
        {n && w.nearest ? (
          <>
            <div>
              <span className="bc-plate bc-lead-pre" data-testid="models-lead-distance">
                {lead.onIt ? "On it" : `${w.lead}`}{!lead.onIt ? <span className="bc-lead-pct"> · {pctText(n.pct)}</span> : null}
              </span>
            </div>
            {/* The gradient sits on each piece of text itself, not on the heading: the name is inside a button. */}
            <h2 className="bc-poster bc-lead-headline" data-testid="models-lead-headline">
              <DefineLevel label={w.nearest.name} value={w.nearest.price} sub={lead.onIt ? undefined : `${leadPoints(n.distance)} points`}><span className="bc-fire">{w.nearest.name}</span></DefineLevel>{" "}
              <span className="bc-fire bc-lead-number">{w.nearest.price}</span>
            </h2>
            {w.others.map((o, i) => {
              const lv = otherLevels.filter(Boolean)[i];
              return (
                <div className="bc-bar" key={o.kind} data-testid={`models-lead-other-${lv?.side ?? i}`}>
                  <span className="bc-bar-level">
                    <span className="bc-poster bc-bar-price">{o.price}</span>
                    <span className="bc-poster bc-bar-name"><DefineLevel label={o.name} value={o.price} sub={lv ? `${leadPoints(lv.distance)} points` : undefined}>{o.name}</DefineLevel></span>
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
        {w.means && <p className="bc-lead-means" data-testid="models-lead-means">{w.means}</p>}
        <p className="bc-lead-read" data-testid="models-lead-read">{st.line}</p>
      </div>
    </section>
  );
}
