/**
 * newsGroups.ts: headlines grouped by topic for the default News view (master list V12).
 *
 * A headline appears once, under the first of its topics in the given topic order (the order the server
 * lists topics in, most stories first). Order inside a group is the order given (newest first from the
 * feed). Nothing is dropped: `more` counts what a group holds beyond the first `perTopic`.
 */
export interface GroupableHeadline { id: string; topics: string[] }
export interface HeadlineGroup<H> { topic: string; total: number; shown: H[]; more: number; all: H[] }

export const NEWS_PER_TOPIC = 3;

export function groupHeadlines<H extends GroupableHeadline>(headlines: H[], topicOrder: string[], perTopic: number = NEWS_PER_TOPIC): HeadlineGroup<H>[] {
  const rank = new Map(topicOrder.map((t, i) => [t, i] as const));
  const by = new Map<string, H[]>();
  for (const h of headlines) {
    const named = h.topics.filter((t) => t !== "OTHER");
    // The headline's home is its topic that ranks first; one with no named topic goes under OTHER.
    const home = named.length ? named.slice().sort((a, b) => (rank.get(a) ?? 1e9) - (rank.get(b) ?? 1e9))[0] : "OTHER";
    const arr = by.get(home);
    if (arr) arr.push(h); else by.set(home, [h]);
  }
  return Array.from(by.entries())
    .sort((a, b) => (a[0] === "OTHER" ? 1 : 0) - (b[0] === "OTHER" ? 1 : 0) || (rank.get(a[0]) ?? 1e9) - (rank.get(b[0]) ?? 1e9) || a[0].localeCompare(b[0]))
    .map(([topic, all]) => ({ topic, total: all.length, shown: all.slice(0, perTopic), more: Math.max(0, all.length - perTopic), all }));
}
