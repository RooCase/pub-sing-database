// The sorting and filter choices on the Songs and Singers pages.
export const SORTS = {
  songs: [['title', 'A to Z'], ['most', 'Most sung'], ['recent', 'Most recent'], ['oldest', 'Longest ago'], ['roud', 'Roud number']],
  singers: [['name', 'Name'], ['most', 'Most songs'], ['recent', 'Most recent']],
};
export const TIMES = [1, 2, 3, 5, 10, 20, 50];
export const YEARS = [['', 'All years'], ['1', 'Past year'], ['3', 'Past 3 years'], ['5', 'Past 5 years']];
export const PER_PAGE = 100;

// Anything unexpected in the address falls back to the ordinary list.
export function readChoices(kind, query) {
  const pick = (value, allowed, other) => (allowed.includes(value) ? value : other);
  return {
    q: (query.q ?? '').trim().slice(0, 100),
    sort: pick(query.sort, SORTS[kind].map(([v]) => v), SORTS[kind][0][0]),
    min: pick(Number(query.min), TIMES, 1),
    years: pick(query.years, YEARS.map(([v]) => v), ''),
    words: kind === 'songs' && query.words === '1',
    roud: kind === 'songs' && query.roud === '1',
  };
}
export const isPlain = (kind, o) => o.sort === SORTS[kind][0][0] && o.min === 1 && !o.years && !o.words && !o.roud;
export const sinceDate = (years, today) => (years ? `${Number(today.slice(0, 4)) - Number(years)}${today.slice(4)}` : '');

// Rows need `times` and `last`, and arrive in alphabetical order, which settles ties.
export function arrange(rows, { sort, min }) {
  const by = {
    most: (a, b) => b.times - a.times,
    recent: (a, b) => b.last.localeCompare(a.last) || b.times - a.times,
    roud: (a, b) => (a.roud ?? Infinity) - (b.roud ?? Infinity) || 0,
    oldest: (a, b) => a.last.localeCompare(b.last) || b.times - a.times,
  }[sort];
  const kept = rows.filter((r) => r.times >= min);
  return by ? kept.sort(by) : kept;
}

// What to call each song. Rows come from `sung`, where `lead` is the song's lead title.
export const usualTitles = (rows) => new Map(rows.map((r) => [r.song_key, r.lead]));

export function browseUrl(kind, o, extra = {}) {
  const u = new URLSearchParams();
  if (o.q) u.set('q', o.q);
  if (o.sort !== SORTS[kind][0][0]) u.set('sort', o.sort);
  if (o.min > 1) u.set('min', o.min);
  if (o.years) u.set('years', o.years);
  if (o.words) u.set('words', '1');
  if (o.roud) u.set('roud', '1');
  for (const [k, value] of Object.entries(extra)) if (value) u.set(k, value);
  return `/${kind}${u.size ? `?${u}` : ''}`;
}
