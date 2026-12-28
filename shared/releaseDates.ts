// shared/releaseDates.ts
//
// The desk's one copy of the published release dates: Federal Reserve decisions, the jobs report, CPI, PPI, and the
// two BEA releases that come out together (GDP, and Personal Income and Outlays, which carries PCE).
//
// Every screen that needs one of these dates reads it here (server/volCalendar.ts, server/econWeek.ts,
// server/quarterlyTrajectory.ts, server/tickerCalendar.ts, shared/macroCalendar.ts). There used to be five copies;
// two ended on December 31, 2026, one had ended in July 2026, and two held a Fed schedule that had since been revised.
//
// Rules for this file:
//   - a date goes in only from the publisher's own page, with the page's address and the day it was read;
//   - nothing is worked out by a pattern ("first Friday"): past the end of a list the answer is "not known";
//   - tests/quant/date-lists.test.ts fails when any list has under 60 days left. To fix it, read the page named on the
//     list, add the new dates and change readOn. Never move the test's limit.

export type IsoDate = string; // "YYYY-MM-DD", New York

export interface PublishedDates {
  /** What the list holds, in plain words. */
  name: string;
  publisher: string;
  url: string;
  /** The day the page was last read. */
  readOn: IsoDate;
  /** Ascending. */
  dates: readonly IsoDate[];
}

export interface FedMeeting {
  start: IsoDate;
  end: IsoDate;
  /** False for a meeting the Fed says ends with no rate decision. */
  decision: boolean;
}

/**
 * Federal Reserve meetings. 2027 is the REVISED schedule of November 12, 2026
 * (https://www.federalreserve.gov/newsevents/pressreleases/monetary20261112a.htm), which replaced the one of
 * September 5, 2025: the last meeting of 2027 is November 16-17, not December 7-8, and October 26-27 is a strategy
 * meeting with no rate decision. The Fed calls each date tentative until the meeting before it confirms it.
 * Checked against https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm on December 27, 2026.
 */
export const FED_MEETINGS: readonly FedMeeting[] = [
  { start: "2025-01-28", end: "2025-01-29", decision: true },
  { start: "2025-03-18", end: "2025-03-19", decision: true },
  { start: "2025-05-06", end: "2025-05-07", decision: true },
  { start: "2025-06-17", end: "2025-06-18", decision: true },
  { start: "2025-07-29", end: "2025-07-30", decision: true },
  { start: "2025-09-16", end: "2025-09-17", decision: true },
  { start: "2025-10-28", end: "2025-10-29", decision: true },
  { start: "2025-12-09", end: "2025-12-10", decision: true },
  { start: "2026-01-27", end: "2026-01-28", decision: true },
  { start: "2026-03-17", end: "2026-03-18", decision: true },
  { start: "2026-04-28", end: "2026-04-29", decision: true },
  { start: "2026-06-16", end: "2026-06-17", decision: true },
  { start: "2026-07-28", end: "2026-07-29", decision: true },
  { start: "2026-09-15", end: "2026-09-16", decision: true },
  { start: "2026-10-27", end: "2026-10-28", decision: true },
  { start: "2026-12-08", end: "2026-12-09", decision: true },
  { start: "2027-01-26", end: "2027-01-27", decision: true },
  { start: "2027-03-16", end: "2027-03-17", decision: true },
  { start: "2027-04-27", end: "2027-04-28", decision: true },
  { start: "2027-06-08", end: "2027-06-09", decision: true },
  { start: "2027-07-27", end: "2027-07-28", decision: true },
  { start: "2027-09-14", end: "2027-09-15", decision: true },
  { start: "2027-10-26", end: "2027-10-27", decision: false },
  { start: "2027-11-16", end: "2027-11-17", decision: true },
  { start: "2028-01-25", end: "2028-01-26", decision: true },
];

/** Said in Details wherever the Fed's dates are explained. */
export const FED_TENTATIVE = "The Fed calls each meeting date tentative until the meeting before it confirms it.";

/** Rate decision days, 2:00 PM ET. */
export const FED_DECISIONS: PublishedDates = {
  name: "Fed rate decisions",
  publisher: "Federal Reserve",
  url: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
  readOn: "2026-12-27",
  dates: FED_MEETINGS.filter((m) => m.decision).map((m) => m.end),
};

/**
 * Employment Situation, 8:30 AM ET. Not always a first Friday: the December 2026 report is out January 8, 2027 (the
 * first Friday is New Year's Day), and the September 2027 report on October 8, a second Friday.
 */
export const JOBS_REPORT: PublishedDates = {
  name: "Jobs report (Employment Situation)",
  publisher: "BLS",
  url: "https://www.bls.gov/schedule/news_release/empsit.htm",
  readOn: "2026-12-27",
  dates: [
    "2026-11-06", "2026-12-04",
    "2027-01-08", "2027-02-05", "2027-03-05", "2027-04-02", "2027-05-07", "2027-06-04",
    "2027-07-02", "2027-08-06", "2027-09-03", "2027-10-08", "2027-11-05", "2027-12-03",
  ],
};

/**
 * Consumer Price Index, 8:30 AM ET. The page read on December 27, 2026 lists November 2026 on; the earlier rows are
 * the desk's copy of older readings of the same page.
 */
export const CPI_RELEASES: PublishedDates = {
  name: "CPI",
  publisher: "BLS",
  url: "https://www.bls.gov/schedule/news_release/cpi.htm",
  readOn: "2026-12-27",
  dates: [
    "2025-01-15", "2025-02-12", "2025-03-12", "2025-04-10",
    "2025-05-13", "2025-06-11", "2025-07-15", "2025-08-12",
    "2025-09-10", "2025-10-15", "2025-11-13", "2025-12-10",
    "2026-01-14", "2026-02-11", "2026-03-11", "2026-04-10",
    "2026-05-13", "2026-06-10", "2026-07-15", "2026-08-12",
    "2026-09-09", "2026-10-14", "2026-11-10", "2026-12-10",
    "2027-01-13", "2027-02-11", "2027-03-10", "2027-04-13",
    "2027-05-12", "2027-06-10", "2027-07-14", "2027-08-11",
    "2027-09-14", "2027-10-14", "2027-11-10", "2027-12-10",
  ],
};

/** Producer Price Index, 8:30 AM ET. */
export const PPI_RELEASES: PublishedDates = {
  name: "PPI",
  publisher: "BLS",
  url: "https://www.bls.gov/schedule/news_release/ppi.htm",
  readOn: "2026-12-27",
  dates: [
    "2026-11-13", "2026-12-15",
    "2027-01-14", "2027-02-12", "2027-03-12", "2027-04-14", "2027-05-13", "2027-06-11",
    "2027-07-15", "2027-08-10", "2027-09-10", "2027-10-15", "2027-11-12", "2027-12-15",
  ],
};

/**
 * BEA's monthly 8:30 AM ET release day: Personal Income and Outlays (PCE) and a GDP estimate, on the same day each
 * month. 2026 rows from https://www.bea.gov/news/schedule/full, 2027 rows from the page below.
 */
export const BEA_MONTHLY: PublishedDates = {
  name: "PCE and GDP",
  publisher: "BEA",
  url: "https://www.bea.gov/news/schedule/next-year",
  readOn: "2026-12-27",
  dates: [
    "2026-10-29", "2026-11-25", "2026-12-23",
    "2027-01-28", "2027-02-25", "2027-03-31", "2027-04-29", "2027-05-27", "2027-06-25",
    "2027-07-29", "2027-08-25", "2027-09-30", "2027-10-28", "2027-11-24", "2027-12-22",
  ],
};

export const RELEASE_LISTS: readonly PublishedDates[] = [FED_DECISIONS, JOBS_REPORT, CPI_RELEASES, PPI_RELEASES, BEA_MONTHLY];

export const lastDate = (list: PublishedDates): IsoDate => list.dates[list.dates.length - 1];

/** Lists that end before `iso`: what is scheduled on that day from them is not known. */
export function listsEndedBefore(iso: IsoDate, lists: readonly PublishedDates[] = RELEASE_LISTS): PublishedDates[] {
  return lists.filter((l) => iso > lastDate(l));
}
