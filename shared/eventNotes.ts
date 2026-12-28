// shared/eventNotes.ts
//
// What a kind of release or expiry IS, in one or two plain sentences, for the News calendar's cards (R-X3). These notes
// used to say how the market would react ("Cool print: risk-on pop"): nobody has measured that here, so no note names a
// reaction or a direction. Facts about the release only. Pure.

export interface EventNoteIn { kind: string; title: string }

/** First match wins; the order matters (a regional survey and a running GDP estimate are not the national release). */
const ECON: Array<[RegExp, string]> = [
  [/nowcast|gdp ?now/, "A running estimate of economic growth, updated as data comes in. It is not the official GDP figure."],
  [/empire|philly|philadelphia|richmond|kansas|dallas fed|\bregional\b/, "A Federal Reserve bank's survey of firms in its own part of the country. It is not a national figure."],
  [/\bcpi\b|consumer price/, "The Consumer Price Index: how fast the prices households pay are changing. The core figure leaves out food and energy."],
  [/\bppi\b|producer price/, "The Producer Price Index: how fast the prices US producers receive are changing."],
  [/\bpce\b|personal consumption|personal income/, "Household income and spending, with the PCE price index. The Fed's 2% inflation goal is set on that index."],
  [/jobless|initial claims|continuing claims/, "How many people asked for unemployment benefits, counted every week."],
  [/nonfarm|payroll|\bnfp\b/, "The change in the number of paid jobs. The monthly government report also carries the unemployment rate and hourly pay."],
  [/unemployment/, "The share of people in the labor force who have no job and are looking for one."],
  [/\bjolts\b|job openings/, "Job openings, hires and people leaving jobs. It covers the month before last."],
  [/\bism\b|\bpmi\b/, "A survey of company purchasing managers. Above 50, more of them report growth than decline; below 50, fewer do."],
  [/retail sales/, "What stores, restaurants and online shops sold in the month. It is not adjusted for price changes."],
  [/\bgdp\b/, "The value of everything the economy produced in a quarter that has already ended. The first figure is revised later."],
  [/housing|building permits|new home|existing home|home sales/, "Home building or home sales in the month."],
  [/consumer confidence|michigan|umich|sentiment/, "A survey of how households feel about the economy. The University of Michigan's also asks what inflation they expect."],
  [/durable goods/, "New orders for goods built to last three years or more, from cars to machines. Aircraft orders can swing the total."],
];

/** The note for an event, or null when there is nothing specific to say (a company's earnings, an unknown event). */
export function eventNote(e: EventNoteIn): string | null {
  const t = e.title.toLowerCase();
  if (e.kind === "ECON") return ECON.find(([re]) => re.test(t))?.[1] ?? null;
  if (e.kind === "FED") {
    if (/minute/.test(t)) return "The written account of the Fed's last rate meeting, published three weeks after it.";
    if (/speech|speaks|remarks|testi/.test(t)) return "A Federal Reserve official speaks in public.";
    if (/decision|rate|statement|meeting|fomc/.test(t)) return "The Fed announces its interest rate at 2:00 PM ET, and the Chair answers questions from 2:30 PM. Officials' own rate projections come out in March, June, September and December.";
    return null;
  }
  if (e.kind === "TREASURY") return /\bbill\b|\b\d+-?w(ee)?k?\b/.test(t)
    ? "An auction of Treasury bills, government debt repaid within a year. The result shows how many dollars were bid for each dollar offered."
    : "An auction of longer Treasury debt. The result shows how many dollars were bid for each dollar offered, and the yield it was priced at.";
  if (e.kind === "OPEX") return "The month's stock and index options expire. Contracts that end leave the option maps, so the levels drawn from them can change by the next session.";
  if (e.kind === "VIX_EXP") return "The month's VIX options and futures settle in the morning, on a price worked out from the opening trades in S&P 500 options.";
  if (e.kind === "WITCH") return "Stock options, index options and index futures all expire on the same day. It happens four times a year: March, June, September and December.";
  return null;
}
