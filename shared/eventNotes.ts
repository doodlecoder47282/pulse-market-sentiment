// shared/eventNotes.ts
//
// What a kind of release or expiry IS, in one or two plain sentences, for the News calendar's cards (R-X3). These notes
// used to say how the market would react ("Cool print: risk-on pop"): nobody has measured that here, so no note names a
// reaction or a direction. Facts about the release only. Pure.

export interface EventNoteIn { kind: string; title: string }

/**
 * The first match wins, so a specific title stands before the general one it contains ("ADP Nonfarm Employment Change"
 * before payrolls), and `null` means the desk has nothing it is sure of. A title on no line also gets null.
 */
const ECON: Array<[RegExp, string | null]> = [
  // Parts of the country, and running estimates: not the national release.
  [/\bby (state|county|metro\w*|industry)\b|^(state|metropolitan|county)\b|puerto rico|guam|samoa|virgin islands|mariana/, null],
  [/gdp ?now|gdp nowcast/, "A running estimate of economic growth, updated as data comes in. It is not the official GDP figure."],
  [/nowcast/, null],
  [/inflation expectations/, "A survey of how fast households expect prices to rise. It is not a measure of prices."],
  [/^dallas fed pce\b/, "An inflation measure the Dallas Fed works out from the PCE price index, leaving out the largest price rises and falls of the month."],
  [/^(ny |new york )?(fed )?empire state manufacturing|^(philadelphia|philly|richmond|dallas|kansas city)( fed)? (manufacturing|mfg|services|non-?manufacturing)( business)?( index| survey)?\s*$/, "A Federal Reserve bank's survey of firms in its own part of the country. It is not a national figure."],
  [/\b(atlanta|boston|chicago|cleveland|dallas|kansas city|minneapolis|new york|ny|philadelphia|philly|richmond|san francisco|st\.? louis)\b/, null],
  // Jobs and pay.
  [/\badp\b/, "A private company's estimate of the change in jobs at private employers, from the payrolls it runs. It is not the government's jobs report."],
  [/productivity/, "How much workers at businesses outside farming produce for each hour worked. It comes from the Labor Department each quarter."],
  [/unit labor cost/, "What employers pay workers for each unit they produce."],
  [/^employment situation\b|jobs report|\bnfp\b/, "The government's monthly jobs report: the change in the number of paid jobs, the unemployment rate and hourly pay."],
  [/^non-?farm payrolls\b/, "The change in the number of paid jobs outside farming in the month. It is part of the government's jobs report."],
  [/^unemployment rate\b/, "The share of people in the labor force who have no job and are looking for one."],
  [/^average hourly earnings\b/, "Average pay per hour at private employers. It is part of the government's jobs report."],
  [/^real earnings\b/, "Average hourly and weekly pay, adjusted for the change in consumer prices."],
  [/^employment cost index\b/, "What employers pay in wages and benefits, compared quarter by quarter."],
  [/continuing (jobless )?claims/, "How many people are still receiving unemployment benefits after their first week, counted every week."],
  [/claims 4-?week|4-?week average/, "The average of the last four weeks of first-time claims for unemployment benefits."],
  [/^(initial )?(jobless )?claims\b/, "How many people asked for unemployment benefits for the first time, counted every week."],
  [/^jolts job openings|^job openings/, "Job openings from the government's survey of employers, which also counts hires and people leaving jobs. It runs a month behind the jobs report."],
  // Prices.
  [/^gdp (price index|deflator)|^gross domestic product price index/, "How fast the prices of the goods and services the country produces are changing. It is published with GDP and is not a growth figure."],
  [/^(core )?pce\s*($|\()|^(core )?pce price/, "The PCE price index: how fast the prices of what households use are changing. The Fed's 2% inflation goal is set on it. The core figure leaves out food and energy."],
  [/^(core )?(cpi|consumer price index)\b/, "The Consumer Price Index: how fast the prices households pay are changing. The core figure leaves out food and energy."],
  [/^(core )?(ppi|producer price index)\b/, "The Producer Price Index: how fast the prices US producers receive are changing."],
  [/^(u\.?s\.? )?(import|export)( and export)? price/, "How fast the prices of goods brought into the country, or sent out of it, are changing."],
  // Output, spending, trade.
  [/^(u\.?s\.? |real )?(gdp|gross domestic product)\s*($|[(,])/, "The value of everything the economy produced in a quarter that has already ended. It is published three times as more data comes in."],
  [/^personal income and outlays\b/, "Household income and spending in the month, with the PCE price index. The Fed's 2% inflation goal is set on that index."],
  [/^personal spending\s*($|\()/, "How much households spent in the month."],
  [/^personal income\s*($|[(,])/, "How much households received in the month, from pay, interest and benefits."],
  [/^trade balance\b|international trade in goods and services/, "The value of what the country sent abroad less the value of what it brought in, for the month."],
  [/^retail sales control|control group/, null],
  [/^(core )?retail sales\b/, "What stores, restaurants and online shops sold in the month, not adjusted for price changes. The core figure leaves out cars."],
  [/^(core )?durable goods\b/, "New orders for goods built to last three years or more, from cars to machines. Aircraft orders can swing the total."],
  // Homes.
  [/nahb|housing market index/, "A survey of home builders. Above 50, more of them call conditions for new homes good than poor."],
  [/^housing starts\b/, "How many new homes builders began in the month."],
  [/^building permits\b/, "How many new homes were approved to be built in the month."],
  [/^new home sales\b/, "How many newly built homes were sold in the month, counted when the contract is signed."],
  [/^existing home sales\b/, "How many previously owned homes changed hands in the month, counted when the sale closes."],
  [/^pending home sales\b/, "Contracts signed on previously owned homes in the month, before the sales close."],
  // Surveys. A survey's own parts (prices, employment, new orders) are not its headline figure.
  [/\b(ism|pmi)\b.*\b(prices?|employment|new orders)\b/, null],
  [/^(ism|s&p global)\b.*\bpmi\b/, "A survey of company purchasing managers. Above 50, more of them report improvement than decline; below 50, fewer do."],
  [/^michigan consumer sentiment/, "The University of Michigan's survey of how households feel about their own money and the economy."],
  [/^(cb )?consumer confidence\b/, "The Conference Board's survey of how households feel about business and jobs."],
];

/** An auction, by the kind of debt on offer; null for a kind not named here. */
function auctionNote(t: string): string | null {
  const share = "how many dollars were bid for each one offered, and the share that went to indirect bidders, a group that includes foreign central banks";
  if (/\bfrn\b|floating/.test(t)) return `An auction of Treasury notes whose interest follows the 13-week bill rate. They are priced by a discount margin, a small addition to that rate. The result also shows ${share.split(",")[0]}.`;
  if (/\btips\b|inflation-protected/.test(t)) return "An auction of Treasury debt whose repayment rises with consumer prices, so it is priced at a yield above inflation. The result also shows how many dollars were bid for each one offered.";
  if (/\bbills?\b|\bcmb\b/.test(t)) return `An auction of Treasury bills, repaid within a year. The result shows ${share}.`;
  if (/\bnotes?\b|\bbonds?\b/.test(t)) return `An auction of longer Treasury debt. The result shows its yield, ${share}.`;
  return null;
}

/** The note for an event, or null when there is nothing the desk is sure of (a company's earnings, an unknown title). */
export function eventNote(e: EventNoteIn): string | null {
  const t = e.title.trim().toLowerCase();
  if (e.kind === "TREASURY" || (e.kind === "ECON" && /\bauction\b/.test(t))) return auctionNote(t);
  if (e.kind === "ECON" && !/\bfomc\b|^fed interest rate decision/.test(t)) return ECON.find(([re]) => re.test(t))?.[1] ?? null;
  if (e.kind === "FED" || e.kind === "ECON") {
    if (/minutes/.test(t)) return "The written account of the Fed's last rate meeting, published three weeks after it.";
    if (/speech|speaks|remarks|testif|testimony/.test(t)) return "A Federal Reserve official speaks in public.";
    if (/projection|day 1/.test(t)) return null;
    if (/rate decision|^fomc (decision|statement|press conference|rate)/.test(t)) return "The Fed announces its interest rate at 2:00 PM ET, and the Chair answers questions from 2:30 PM. Officials' own rate projections come out in March, June, September and December.";
    return null;
  }
  if (e.kind === "OPEX") return "The month's stock and index options expire. Contracts that end leave the option maps, so the levels drawn from them can change by the next session.";
  if (e.kind === "VIX_EXP") return "The month's VIX options and futures settle in the morning, on a price worked out from the opening trades in S&P 500 options.";
  if (e.kind === "WITCH") return "Stock options, index options and index futures all expire on the same day. It happens four times a year: March, June, September and December.";
  return null;
}
