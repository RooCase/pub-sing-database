// The short list of facts on the page of any song that's been sung often enough.
export const STATS_FROM = 5;

// The most common entries, as { items, times }, or null when nothing came up twice.
const top = (counts) => {
  const times = Math.max(0, ...[...counts.values()].map((x) => x.times));
  return times > 1 ? { items: [...counts.values()].filter((x) => x.times === times).map((x) => x.item), times } : null;
};
const tally = (pairs) => {
  const counts = new Map();
  for (const [key, item] of pairs) { const x = counts.get(key) ?? { item, times: 0 }; x.times++; counts.set(key, x); }
  return counts;
};

// Rows come newest first, with `who` holding the names the site shows.
// Only singers with a page count, which leaves out "Everyone", unknowns and anyone who chose not to be named.
export function songStats(rows) {
  if (rows.length < STATS_FROM) return null;
  const singers = tally(rows.flatMap((r) => (r.who ?? []).filter((p) => p.href).map((p) => [p.href, p])));
  return {
    times: rows.length, singers: singers.size, by: top(singers),
    year: top(tally(rows.map((r) => [r.date.slice(0, 4), r.date.slice(0, 4)]))),
    venue: top(tally(rows.map((r) => [r.venue, r.venue]))),
    first: rows.at(-1), last: rows[0],
  };
}

// The same idea for a singer. `who` here holds whoever they sang each song with.
export function singerStats(rows) {
  if (rows.length < STATS_FROM) return null;
  return {
    times: rows.length, titles: new Set(rows.map((r) => r.song_key).filter(Boolean)).size,
    song: top(tally(rows.filter((r) => r.song_key).map((r) => [r.song_key, { key: r.song_key, text: r.song }]))),
    partner: top(tally(rows.flatMap((r) => (r.who ?? []).filter((p) => p.href).map((p) => [p.href, p])))),
    year: top(tally(rows.map((r) => [r.date.slice(0, 4), r.date.slice(0, 4)]))),
    venue: top(tally(rows.map((r) => [r.venue, r.venue]))),
    first: rows.at(-1), last: rows[0],
  };
}
