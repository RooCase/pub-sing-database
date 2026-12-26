import { byTitle } from '../public/setlist-text.js';
// Looks across every published night: what was new, what a year added up to, and the full download.
import { usualTitles } from './browse.js';

const mostFirst = (list, name, compare = byTitle) => list.sort((a, b) => b.times - a.times || compare(name(a), name(b)));
const byName = (a, b) => a.localeCompare(b);
// The lists start partway through 2012, when nearly every song was new to the record. Firsts only mean something after that.
export const countsFirsts = (year, firstYear) => Number(year) > Number(firstYear);

// `rows` is every published song, oldest first. `who` is [{ key, text }] for singers the site names.
export function yearReview(rows, year) {
  const mine = rows.filter((r) => r.date.startsWith(year)), before = rows.filter((r) => r.date.slice(0, 4) < year);
  const titles = usualTitles([...rows].reverse());
  const count = (list, keyOf, make) => {
    const found = new Map();
    for (const r of list) for (const k of keyOf(r)) { const e = found.get(k.key) ?? { ...make(k), times: 0 }; e.times++; found.set(k.key, e); }
    return found;
  };
  const songs = count(mine.filter((r) => r.song_key), (r) => [{ key: r.song_key }], (k) => ({ key: k.key, text: titles.get(k.key) }));
  const singers = count(mine, (r) => r.who, (k) => k);
  const nights = new Map(mine.map((r) => [r.setlist_id, r.venue])), venues = new Map();
  for (const place of nights.values()) venues.set(place, (venues.get(place) ?? 0) + 1);
  const oldSongs = new Set(before.map((r) => r.song_key)), oldSingers = new Set(before.flatMap((r) => r.who.map((p) => p.key)));
  const text = (x) => x.text, firsts = rows.length > 0 && countsFirsts(year, rows[0].date.slice(0, 4));
  return {
    nights: nights.size, songs: mine.length, titles: songs.size, singers: singers.size,
    venues: mostFirst([...venues].map(([name, times]) => ({ text: name, times })), text),
    topSongs: mostFirst([...songs.values()].filter((s) => s.times > 1), text).slice(0, 10),
    topSingers: mostFirst([...singers.values()], text, byName).slice(0, 10),
    newSongs: firsts ? mostFirst([...songs].filter(([k]) => !oldSongs.has(k)).map(([, s]) => s), text) : null,
    newSingers: firsts ? mostFirst([...singers].filter(([k]) => !oldSingers.has(k)).map(([, s]) => s), text, byName) : null,
  };
}

// Marks the first time each song is on record. `earlier` holds the songs sung on nights before this one.
export function markFirsts(rows, earlier) {
  const seen = new Set(earlier);
  return rows.map((r) => { const first = Boolean(r.song_key) && !seen.has(r.song_key); seen.add(r.song_key); return { ...r, first }; });
}

// A spreadsheet app would run a cell that starts like a formula, so those get a leading quote mark.
const cell = (x) => { const s = String(x ?? ''), safe = /^[\s]*[=+\-@]/.test(s) ? `'${s}` : s; return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
export function historyCsv(rows) {
  const head = ['Date', 'Sing', 'Venue', 'Night', 'Status', 'Number', 'After the break', 'Song', 'Singers', 'Writer', 'Comment', 'Introduction'];
  let last;
  const lines = rows.map((r) => {
    const opening = r.id !== last; last = r.id;
    return [r.date, r.name, r.venue, r.title, r.status === 'draft' ? 'Draft' : 'Published', r.position === null ? '' : r.position + 1, r.break_done === 2 ? 'Aftersing' : r.break_done ? 'Yes' : '', r.song, r.singer, r.credit, r.comment, opening ? r.intro : ''];
  });
  // The mark at the start tells Excel the file holds accented letters.
  return `\ufeff${[head, ...lines].map((l) => l.map(cell).join(',')).join('\r\n')}\r\n`;
}

const DAY = 86_400_000, stamp = (d) => Date.parse(`${d}T00:00:00Z`);
// Nights within three days of a month and day, in any year, newest first. Works across New Year.
export function sameWeek(lists, monthDay, today) {
  const near = (d) => [-1, 0, 1].some((n) => Math.abs(stamp(d) - anchor(Number(d.slice(0, 4)) + n, monthDay)) <= 3 * DAY);
  return lists.filter((l) => l.date <= today && stamp(today) - stamp(l.date) > 30 * DAY && near(l.date)).sort((a, b) => b.date.localeCompare(a.date));
}
const anchor = (year, monthDay) => { const [m, d] = monthDay.split('-').map(Number); return Date.UTC(year, m - 1, d); };
export const isMonthDay = (x) => /^\d\d-\d\d$/.test(x ?? '') && new Date(anchor(2024, x)).toISOString().slice(5, 10) === x;
export const weekFrom = (monthDay, weeks) => new Date(anchor(2023, monthDay) + weeks * 7 * DAY).toISOString().slice(5, 10);

// Songs sung often once, but not since a date. `rows` holds each song's `times` and `last`.
export const RESTED_FROM = 5;
export function rested(rows, since, howMany, random = Math.random) {
  const pool = rows.filter((r) => r.times >= RESTED_FROM && r.last < since);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return { total: pool.length, picks: pool.slice(0, howMany) };
}
