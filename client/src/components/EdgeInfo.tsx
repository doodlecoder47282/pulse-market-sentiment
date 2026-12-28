/**
 * EdgeInfo — tap-friendly "how to read this" button for every data panel.
 * Renders a small info trigger; tapping opens a field-manual dialog: what
 * you're looking at, how to read it, and what it does and does not show.
 * Copy is descriptive. It never claims an edge, a hit rate or a forecast the
 * app has not measured, and it says so where nothing has been measured.
 * Copy is written for a normal person — no quant jargon walls.
 */
import { levelCalcWord } from "@shared/levelPlainName";
import { useState } from "react";
import { Info, Eye, Crosshair, Scale, AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

type InfoEntry = {
  title: string;
  what: string;
  how: string;
  edge: string;
  risk?: string;
};

const INFO: Record<string, InfoEntry> = {
  "whale-flow": {
    title: "Whale Flow",
    what: "A live detector for heavy contracts: $2.5M+ of cumulative day premium (volume x mid) on one contract, 15x volume vs open interest or a brand-new strike, last print at or above the ask, 1\u20133 days to expiry. The chain snapshot has no trade sizes, so a heavy contract can be thousands of small trades \u2014 it is not a block print.",
    how: "Each contract is one row that says why it is listed: large today, volume rising again and again, or flagged on an earlier day. Tap it for its strike, last-print side and premium. Direction comes from the basis the gate passed the contract on: the day's ask-side share once prints have been attributed across scans, or the latest print vs the quote on a first scan. An ask-side call is labelled bullish and an ask-side put bearish; whether the trade opened or closed a position is not known.",
    edge: "Large same-direction premium in contracts that expire in days is worth a look. Treat it as a lead to check against price and positioning, not as proof of informed money.",
    risk: "On a first scan the side is one print against the current quote, which can be from different moments; the expanded row says which basis was used. A heavy contract can be one leg of a spread or a closing trade. Never size off one contract.",
  },
  "tracked-signals": {
    title: "Tracked Signals",
    what: "Every signal you chose to track, grouped per ticker, with live progress against where it triggered.",
    how: "Track a whale or flow hit when it fires, then watch whether it follows through. Close what's done \u2014 keep the list honest.",
    edge: "A written record lets you compare outcomes with what you remember. Batcave shows each tracked signal's progress but has not measured whether any signal type pays; your own log is how you would find out.",
  },
  "pc-flow": {
    title: "Put / Call Flow Ratio",
    what: "Put volume divided by call volume (total day volume from the Schwab chain), for the index ETFs and the MAG7 names. Each tile is coloured by a z-score against that symbol's own last 60 sessions at the same time of day, not a fixed level: index puts are bought as hedges, so SPY normally runs higher than a single stock.",
    how: "z of +1 or more = put-heavy for this symbol, -1 or less = call-heavy, in between = normal for it. NO BASELINE YET means fewer than 20 completed sessions are recorded for the symbol, so no colour is shown. Today's ratio so far is compared with each past session's ratio at the same time of day, since hedging puts tend to trade early.",
    edge: "None claimed. Research that found predictive power in put/call ratios used volume opened by buyers (Pan and Poteshman 2006); this feed only has total volume, which mixes opening, closing and hedging trades. Use the read as context on positioning.",
    risk: "Total volume cannot tell opening from closing trades or hedges from bets. Expiration days and index rebalances distort a single session.",
  },
  "mag7": {
    title: "MAG 7 Basket",
    what: "An equal-weight basket of the seven mega caps versus SPY, with a breadth count of how many are up or down.",
    how: "Use breadth to see if a move is broad or one name dragging the tape. Compare the basket line against SPY's move.",
    edge: "These seven names carry a large share of the index's weight, so their moves explain much of its day. A gap between the basket and SPX is a difference worth looking at; Batcave has not measured which way such gaps resolve.",
  },
  "spx-chart": {
    title: "SPX Chart + Dealer Levels",
    what: `Live SPX candles with three option levels over them: the ${levelCalcWord("call-side-above")}, the ${levelCalcWord("put-side-below")} and the ${levelCalcWord("net-zero")}, from SPY options within 45 days.`,
    how: "Above the flip the model describes dealer hedging as damping moves toward the walls; below the flip, as amplifying them. The chart marks where that description changes; it does not say what to do about it.",
    edge: "The flip marks where the model says dealer hedging changes from damping moves to amplifying them. That is how the model describes hedging; this chart does not measure whether either side of it changes any outcome.",
  },
  "order-flow": {
    title: "Signed Tick Volume (1m, SPY)",
    what: "Each 1-minute SPY bar's whole volume signed by its close-to-close change (tick rule): green if the bar closed up, red if down, with a cumulative line. It does not see individual trades or the bid/ask, so it is not Lee-Ready and not order-book imbalance.",
    how: "Read the cumulative slope against price. Rising price + rising cumulative = healthy. Rising price + falling cumulative = the move is running on fumes.",
    edge: "A divergence between the cumulative line and price is a prompt to look closer. Because the sign comes from price itself, this read partly restates price.",
    risk: "Overnight and lunch hours print thin \u2014 don't read conviction into low-volume bars.",
  },
  "thermal-heatmap": {
    title: "Thermal \u00b7 Dealer Gamma Map",
    what: "Estimated dealer gamma at every strike and expiry: for each contract, Black-Scholes gamma from Schwab's implied vol, times open interest, times 100, times spot squared, times 1%. That is the dollar delta hedge dealers would need per 1% move. Calls count as dealer-long (green), puts as dealer-short (red): the SqueezeMetrics convention, an assumption about who holds what, not observed positioning. Open interest is the prior close's (OCC posts it once a day), so positions opened today are not in the map. Volume is never blended in.",
    how: "Green near spot: dealers who are long gamma hedge against the move (selling as price rises, buying as it falls), which tends to damp moves. Red: short gamma, hedging goes with the move and tends to amplify it. Each date is shaded to its own max by default; the max is printed under the date so a dim far column is not mistaken for a heavy one. Switch to one scale to compare dates. Tap a cell for the exact dollars, open interest and today's volume.",
    edge: "Published evidence is about volatility, not direction: large negative dealer gamma goes with intraday momentum and bigger moves (Barbon and Buraschi, Gamma Fragility; Baltussen, Da, Lammers and Martens, J. Financial Economics 2021), and hedging clusters closes near heavy strikes on expiry days (Ni, Pearson and Poteshman 2005). After controlling for VIX, GEX adds little next-day volatility information. Batcave claims no edge from this map and grades no trades off it.",
    risk: "The dealer-side assumption can be wrong for a given strike (Cboe's tagged 0DTE data found market-maker flow close to balanced). Open interest lags a day. A headline moves price through any wall.",
  },
  "heatseeker-map": {
    title: "0DTE Greek Heatmap",
    what: "Live per-strike exposures for today's expiry: gamma, delta, vanna, and charm, refreshed all session.",
    how: "Hide zero-volume strikes to focus. Tap any strike to drill into that contract's live tape and quotes.",
    edge: "The model treats dealer hedging at the heaviest 0DTE gamma strike as pulling price toward it into the close. Closes clustering near heavy strikes on expiry days is documented for stock options (Ni, Pearson and Poteshman 2005), not for SPX 0DTE; how often it happens on a given day, and which way price travels, is not measured here.",
    risk: "Before the session prints, the chain is empty and every score reads zero \u2014 the panel says so instead of faking a rank.",
  },
  "greek-profile": {
    title: "Greek Profile",
    what: "Exposures across strikes drawn as curves: GEX bars, with delta, vanna, and charm overlaid. Dashed lines are your saved levels, solid is the price.",
    how: "Find where GEX flips sign \u2014 that's the battle line. Vanna and charm show the modelled drift when IV moves or time passes with nothing else happening.",
    edge: "The flip point and charm drift sketch where hedging flows would push if nothing else happened. Real days have news and other flows, so this is a model's default path, not a forecast.",
  },
  "sticky-zones": {
    title: "Sticky Zones",
    what: "The top five strikes ranked by magnet strength: 50% gamma size, 30% open-interest density, 20% charm acceleration.",
    how: "The model expects hedging to concentrate around ranks #1\u2013#2. They are reference levels, not entry signals, and Batcave has not measured how often price respects them.",
    edge: "Heavy open-interest strikes are where hedging concentrates into expiry. Whether price stays near them is something to watch; Batcave does not measure how reliably it does, and open interest does not show who holds the other side.",
  },
  "odte-tracker": {
    title: "Live 0DTE Tracker",
    what: "Live quotes, session volume, and which side of the quote each trade sat on (at ask, at bid, between) for strikes within \u00b120 of the money on today's SPX expiry.",
    how: "Tap a row to open that contract's full tape. \"Last trade\" shows exactly when real money last printed \u2014 not just a stale quote.",
    edge: "Yesterday's open interest cannot show what was added today. This tracker shows where 0DTE volume and open interest are building intraday; it does not show who is on which side or why.",
  },
  "depth-skew-flow": {
    title: "Depth \u00b7 Skew \u00b7 Flow",
    what: "Three synchronized views: where size sits in the book, what downside protection costs versus upside, and which way net flow leans.",
    how: "Read them together, never alone. Depth = the walls, skew = the fear price, flow = the lean.",
    edge: "Steeper skew while flow stays call-heavy is a combination worth noticing: demand for protection and call buying at once. Both can be hedging, so it does not show what any trader expects.",
  },
  "ml-accuracy": {
    title: "MM Matrix Scorecard",
    what: "Grades every MM-matrix prediction it ever logged (hand-set priors, not a trained ML model) against what actually happened: hit rate, Brier score, skill vs the base rate, a reliability curve, and trend.",
    how: "Skill is measured against always forecasting the base rate (climatology), on one call per session. The red banner fires when that skill is significantly negative (Diebold-Mariano statistic of +2 or more); the amber one when skill is not demonstrated (DM above -2). Brier mixes calibration with sharpness, so \"calibrated\" appears only when the reliability curve passes its stated test (100+ graded forecasts, Spiegelhalter Z, every bin with 10+ forecasts inside its Wilson interval).",
    edge: "This panel reports when the model's graded results have worsened or never beat the base rate. It informs; it does not stop anyone acting on a weak signal.",
  },
  backtest: {
    title: "Volatility-Band Backtest \u00b7 5Y",
    what: "How often price touched or reversed at volatility bands (ATR x VIX, sigma bands) and a 20-day EMA over five years. These are stand-ins named after dealer levels: the test contains no options data, so it does not measure the live walls or flip.",
    how: "Read the rates as base rates for volatility bands, and compare each row with the baseline rows. Real dealer-level history needs historical option chains, which are not connected.",
    edge: "Base rates keep you honest, but only for what was tested. A band that holds 60% of the time says nothing yet about today's gamma wall.",
  },
  regime: {
    title: "Regime Panel",
    what: "The current market state condensed into one read: gamma sign, VIX term structure, breadth, and what they add up to.",
    how: "The regime describes how dealer hedging moves price. In the model, long gamma damps moves and short gamma amplifies them. Batcave has not measured how often price follows that.",
    edge: "The regime summarises current conditions (gamma sign, VIX term structure, breadth). Signals were graded under particular conditions, so a different regime means less supporting record. It is context, not a guarantee.",
  },
  canary: {
    title: "Canary Strip",
    what: "An early-warning monitor that compares market internals against price and flags divergences before they resolve.",
    how: "An alarm means internals and price disagree right now. It is a flag to look closer, not a reversal call.",
    edge: "Divergences between internals and price have sometimes preceded larger moves and often have not. Batcave logs the alarms but has not shown that they improve any outcome.",
  },
  "pivot-bands": {
    title: "Pivot Bands",
    what: "Tight, machine-computed pivot zones for the selected expiry \u2014 each band is a weighted center of gamma notional, today's option volume, open interest, and charm, with sub-strike precision instead of a wide strike-to-strike range.",
    how: "Each band carries a model label. EXHAUST marks where the model sees hedging absorbing a rally or flush. ACCELERANT marks short-gamma zones where the model sees hedging adding to a move through them. PIN marks where the model sees hedging pulling price back. FLIP is the line where the model switches between damping and amplifying. FRESH is today's contracts traded at the band's strike divided by its open interest, times 50, capped at 100: 50 means as many traded today as were open, 100 means twice as many or more. It does not say whether those trades opened or closed positions. These are model labels; Batcave has not measured how often price behaves that way.",
    edge: "The bands are narrower than strike-to-strike walls, which makes them easier to compare with price. They are model output from the current chain; Batcave has not measured whether narrower levels improve any entry or exit.",
    risk: "Bands move as flow updates \u2014 a band that was exhaust in the morning can flip to accelerant after a big print. The label is as of the last flow update, and volume expansion through a band is not part of it.",
  },
  "trade-environment": {
    title: "Trade Environment",
    what: "A 0\u2013100 heuristic composite: hand-set points for seven driver reads (dealer gamma posture, the VIX term structure, realized range expansion, signed tick volume, cross-asset canaries, heavy-contract clustering, wall proximity), summed into five states. The reads overlap \u2014 short gamma, range expansion and an inverted VIX curve tend to arrive together \u2014 so they are not independent votes. The points have not been fitted to outcomes.",
    how: "Read the state as a description of current conditions: STRIKE = short gamma, expanding range and directional tick volume at once; LOADED = several of those present; NORMAL = nothing unusual; CHOP = long gamma, quiet flow, calm vol; STAND DOWN = few drivers active. A driver marked n/a failed to load, scores 0 and makes the index read low. It gives no entry, exit or size.",
    edge: "None claimed. Each 30-minute bucket is logged and graded against the SPY range that followed; the strip shows that fit's status, which needs 120 sessions and 1,000 graded windows before any weight is reviewed.",
    risk: "A quiet score can jump inside one bar on a headline. Hand-set thresholds can label a normal day LOADED and miss a real one.",
  },
  "ml-forecast": {
    title: "Projected Path",
    what: "The forward 10\u201390% range for SPY over the next hour, extended (lighter, not scored) to the close. A quantile model is drawn only if it was trained on real Schwab data and beat a baseline volatility cone on out-of-sample days (the promotion gate). Until one does, the chart shows the baseline volatility cone itself: zero drift, width from today's realized SPX volatility. The label above the chart names every component of the band.",
    how: "Read band width as the expected range. The baseline cone has no direction by design, so the verdict strip stays grey unless a promoted model is drawn. The coverage table under the chart shows how often real SPX moves landed inside the drawn band (nominal 80%), per horizon.",
    edge: "None claimed. A promoted model beat the baseline cone on past out-of-sample days; that is not a trading edge. Use the dealer levels and your own read for direction.",
    risk: "Forecasts decay fast after news or a regime break. If price rips through a wall the whole projection re-anchors \u2014 never hold a trade just because the old path said so.",
  },
  "trade-desk": {
    title: "Trade Desk",
    what: "Position sizing, exit rules, and risk gates in one place, driven by the same data feeding every other panel.",
    how: "The 0DTE sizer only sizes grades of 72 (B-) or better, the same floor at which the alert engine fires (FIRE_GATE). Below 72 it returns no size. Grades 72\u201379 get 50% of the computed size, 80\u201384 70%, 85\u201394 85%, 95+ 100%. The computed size is the smallest of: the risk budget (default 1%, at most 5% of the account, loss at the stop incl. fees), the cash you have, the gap cap (full premium loss at most 5% of the account), and a fractional Kelly cap from the realized option win rate of that grade's bucket (its Wilson 95% lower bound until the bucket has 385 graded fires). Whole contracts, rounded down. Enter your all-in fee per contract for index options.",
    edge: "The desk computes the size the stated risk rules allow; it does not enforce anything and does not show that the rules produce a profit. Grades are heuristic until the ledger has enough graded fires.",
    risk: "Grades are heuristic scores until the grade-to-win-rate fit has enough graded fires; the Kelly cap sizes zero when the ledger does not yet show an edge at the lower bound.",
  },
  "gex-chart": {
    title: "GEX by Strike",
    what: "Net gamma exposure at each strike \u2014 the same force field behind the thermal map, viewed as a single expiry cross-section.",
    how: "Big positive bars are strikes where modelled dealer hedging damps moves; big negative bars are strikes where it amplifies them. The zero crossing is the turning point.",
    edge: "The bars are modelled dealer hedging at each strike, built from open interest and an assumption about which side dealers hold. Whether price respects them more than other levels is not measured here.",
  },
};

const SECTIONS: Array<{
  key: keyof Pick<InfoEntry, "what" | "how" | "edge">;
  label: string;
  icon: typeof Eye;
  tone: string;
}> = [
  { key: "what", label: "What you're looking at", icon: Eye, tone: "text-sky-400" },
  { key: "how", label: "How to use it", icon: Crosshair, tone: "text-amber-400" },
  { key: "edge", label: "What it does and doesn't show", icon: Scale, tone: "text-slate-300" },
];

/** The field manual for one panel as plain lines, for the copied AI context (AiContext.tsx). Empty when unknown. */
export function edgeInfoLines(id: string): string[] {
  const info = INFO[id];
  if (!info) return [];
  return [
    `Field manual, what it is: ${info.what}`,
    `Field manual, how to use it: ${info.how}`,
    `Field manual, what it does and does not show: ${info.edge}`,
    ...(info.risk ? [`Field manual, what breaks it: ${info.risk}`] : []),
  ];
}

export default function EdgeInfo({ id, className = "" }: { id: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const info = INFO[id];
  if (!info) return null;
  return (
    <>
      <button
        type="button"
        aria-label={`How to read ${info.title}`}
        data-testid={`edgeinfo-${id}`}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setOpen(true);
        }}
        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border/40 text-muted-foreground transition hover:border-border hover:text-foreground active:scale-95 ${className}`}
      >
        <Info className="h-3.5 w-3.5" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md gap-0 overflow-hidden border-slate-700/70 bg-slate-950 p-0 sm:rounded-xl">
          {/* Header band */}
          <div className="border-b border-slate-800 bg-slate-900/60 px-5 py-4">
            <div className="font-mono text-[11px] uppercase tracking-[0.25em] text-slate-500">
              Field Manual
            </div>
            <DialogTitle className="mt-1 text-base font-semibold tracking-tight text-slate-100">
              {info.title}
            </DialogTitle>
          </div>
          {/* Sections */}
          <div className="space-y-4 px-5 py-4">
            {SECTIONS.map((s) => {
              const IconComponent = s.icon;
              return (
                <div key={s.key}>
                  <div className={`mb-1 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest ${s.tone}`}>
                    <IconComponent className="h-3 w-3" />
                    {s.label}
                  </div>
                  <p className="text-[13px] leading-relaxed text-slate-300">{info[s.key]}</p>
                </div>
              );
            })}
            {info.risk && (
              <div>
                <div className="mb-1 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-rose-400">
                  <AlertTriangle className="h-3 w-3" />
                  What breaks it
                </div>
                <p className="text-[13px] leading-relaxed text-slate-300">{info.risk}</p>
              </div>
            )}
          </div>
          {/* Footer */}
          <div className="border-t border-slate-800 bg-slate-900/40 px-5 py-2.5 text-center font-mono text-[11px] uppercase tracking-widest text-slate-400">
            every read is probabilistic · not a forecast or advice
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
