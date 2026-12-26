// Songs that may be one song under two titles, with the reasons and what's known about each.
import { aside } from './aside.js';
import { batched } from './batch.js';
import { keep } from './keep.js';
import { knownTitle, mainKey, openIdeas } from './links.js';
import { settledSongs, songMatcher, why } from './match.js';
import { roudFacts } from './roud.js';
import { songKey } from './text.js';
import { songGap, songShape } from './tidy.js';
import { writerTexts } from './writers.js';

const all = async (stmt) => (await stmt.all()).results;
// Titles that may go together: close spellings, plus pairs noticed for other reasons. Likeliest first, each pair once.
async function withWriters(db, matches, roud) {
  if (!matches.length) return matches;
  const texts = await writerTexts(db), { facts } = roud ?? await roudFacts(db);
  for (const m of matches) {
    m.pair = m.pair.map((e) => ({ ...e, by: texts.get(e.key) ?? '', roud: facts(e.key) }));
    // A number in common is only a hint: Seeds of Love and Sprig of Thyme share one.
    const [a, b] = m.pair.map((e) => e.roud), both = a.numbers.filter((x) => b.numbers.some((y) => y.number === x.number)), sure = a.number && b.number;
    m.shared = both.map((x) => x.number);
    if (both.length) m.why = [`${sure ? 'Both are' : 'Both titles are listed under'} Roud ${m.shared.join(' and ')}.`, ...m.why];
    else if (sure) m.why = [`They have different Roud numbers, ${a.number} and ${b.number}.`, ...m.why];
    // Nearly the same spelling is probably a slip, so the card starts on correcting it.
    m.slip = songGap(songShape(m.pair[0].text), songShape(m.pair[1].text)) !== null;
    const from = m.pair.flatMap((e) => e.roud.numbers.filter((x) => !both.length || m.shared.includes(x.number))), titles = m.pair.map((e) => e.text);
    m.leads = [...new Set(from.flatMap((x) => x.names.map((n) => n.name)))]; m.spellings = [...new Set(from.flatMap((x) => x.spelled))].filter((t) => !titles.includes(t));
  }
  return matches;
}
export const songPairs = (db) => keep(db, 'pairs', () => aside(db, 'songPairs', [], () => findPairs(db)));
// For the page where they're settled one after another: see batch.js.
export const songPairsNow = (db, fresh) => batched(db, 'songs', () => songPairs(db), (list) => stillOpen(db, list), { fresh });
// Leaves out pairs that are settled now, and gives the rest their titles and counts as they are now.
async function stillOpen(db, list) {
  const settled = await settledSongs(db), now = new Map((await all(db.prepare('SELECT s.address, m.title, count(*) n FROM performances p JOIN titles t ON t.id = p.title_id JOIN songs s ON s.id = t.song_id JOIN titles m ON m.id = s.lead_id GROUP BY s.id'))).map((r) => [r.address, r]));
  return list.filter(({ pair: [a, b] }) => now.has(a.key) && now.has(b.key) && !settled.has([a.key, b.key].sort().join('\n')))
    .map((m) => ({ ...m, pair: m.pair.map((e) => ({ ...e, text: now.get(e.key).title, count: now.get(e.key).n })) }));
}
async function findPairs(db) {
  const matcher = await songMatcher(db), id = (a, b) => [a, b].sort().join('\n'), found = new Map((await matcher.pairs()).map((m) => [id(m.a.key, m.b.key), { pair: [m.a, m.b].map((e) => ({ text: e.title, count: e.times, key: e.key })), why: why(m), chance: m.chance }]));
  for (const x of await openIdeas(db)) {
    const [a, b] = [matcher.song(await mainKey(db, songKey(x.a))), matcher.song(await mainKey(db, songKey(x.b)))];
    // Renamed since, already one song, or already decided.
    if (!a || !b || a === b || matcher.isSettled(a.key, b.key)) continue;
    const had = found.get(id(a.key, b.key)), note = x.why ? [x.why] : [];
    if (had) { had.why = [...note, ...had.why]; had.family = x.family; } else found.set(id(a.key, b.key), { pair: [a, b].sort((p, q) => q.times - p.times).map((e) => ({ text: e.title, count: e.times, key: e.key })), why: note, family: x.family, chance: /under two names/.test(x.why) ? 0.85 : 0.55 });
  }
  // Songs listed under one Roud number, whose titles may look nothing alike.
  const roud = await roudFacts(db), keys = [...new Set((await all(db.prepare("SELECT DISTINCT p.song_key FROM sung p JOIN setlists l ON l.id = p.setlist_id WHERE l.status = 'published' AND p.song_key <> ''"))).map((r) => r.song_key))];
  for (const { keys: [x, y] } of roud.together(keys)) {
    const [a, b] = [matcher.song(x), matcher.song(y)]; if (!a || !b || found.has(id(x, y)) || matcher.isSettled(x, y)) continue;
    found.set(id(x, y), { pair: [a, b].sort((p, q) => q.times - p.times).map((e) => ({ text: e.title, count: e.times, key: e.key })), why: [], chance: 0.6 });
  }
  return withWriters(db, [...found.values()].sort((x, y) => y.chance - x.chance || y.pair[0].count - x.pair[0].count), roud);
}
// Any two songs someone wants to link, as a pair for the same card. `groups` are the families either is already in.
export async function pairOf(db, a, b) {
  const pair = await Promise.all([a, b].map(async (t) => { const key = await mainKey(db, songKey(t)); return { key, text: await knownTitle(db, key), count: (await db.prepare('SELECT count(*) n FROM sung WHERE song_key = ?').bind(key).first()).n }; }));
  const groups = await all(db.prepare('SELECT f.name, count(*) n, (SELECT t.title FROM songs x JOIN titles t ON t.id = x.lead_id WHERE x.id = f.lead_song_id AND x.address NOT IN (?1, ?2)) main FROM song_families f JOIN song_family_members m ON m.family_id = f.id JOIN songs s ON s.id = m.song_id WHERE s.address IN (?1, ?2) GROUP BY f.id ORDER BY n DESC, f.name').bind(pair[0].key, pair[1].key)), both = groups.find((g) => g.n === 2);
  const [m] = await withWriters(db, [{ pair, why: both ? [`They’re already linked as related songs, under “${both.name}”.`] : [] }]);
  return { ...m, group: groups[0]?.name ?? '', groupLead: groups[0]?.main ?? '' };
}
// Titles that may belong with this one, for its own page.
export const songMatches = (db, key) => aside(db, 'songMatches', [key], () => findMatches(db, key));
async function findMatches(db, key) {
  const found = (await (await songMatcher(db)).matches(key, 0.4)).map((m) => ({ pair: [m.a, m.b].map((e) => ({ text: e.title, count: e.times, key: e.key })), why: why(m), sure: m.chance >= 0.9 }));
  // Relatives already on the list of alternate titles to settle.
  for (const x of await openIdeas(db)) {
    const [a, b] = [songKey(x.a), songKey(x.b)], other = a === key ? x.b : b === key ? x.a : null;
    if (!other || found.some((m) => m.pair[1].key === songKey(other))) continue;
    const count = (await db.prepare('SELECT count(*) n FROM sung WHERE song_key = ?').bind(songKey(other)).first()).n;
    if (count) found.push({ pair: [{ text: a === key ? x.a : x.b, key }, { text: other, count, key: songKey(other) }], why: x.why ? [x.why] : [], family: x.family });
  }
  return withWriters(db, found.slice(0, 6));
}
