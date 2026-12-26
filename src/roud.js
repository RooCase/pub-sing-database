import { byTitle } from '../public/setlist-text.js';
// Roud numbers: which song is which in the Roud Folk Song Index. A songherder's answer is kept on the song,
// where 0 means "none of the suggestions". Suggestions come from roud_list, which is matched by title alone.
import { usualTitles } from './browse.js';
import { keep } from './keep.js';

const all = async (stmt) => (await stmt.all()).results;
// The index turns away automated visitors, so nothing here fetches it. This is only for people to click.
export const ROUD_SEARCH = 'https://archives.vwml.org/search/roud';
export const roudUrl = (n) => `https://archives.vwml.org/search/all:combined/0_50/all/score_desc/extended-roudNo_s:${n}`;
// "490", "Roud 490" or "roud #490". Null when it isn't a number.
export const readRoud = (text) => { const n = Number(String(text ?? '').trim().match(/^(?:roud\s*)?#?\s*(\d{1,6})$/i)?.[1]); return n > 0 ? n : null; };
// What someone typed in the search box, when it's asking for a Roud number.
export const askedRoud = (q) => (/^roud/i.test(q) ? readRoud(q) : null);

// Every answer by song, including the zeros.
const answers = async (db) => new Map((await all(db.prepare('SELECT address, roud FROM songs WHERE roud IS NOT NULL'))).map((r) => [r.address, r.roud]));
// Which song each of its other names leads to.
const otherKeys = async (db) => new Map((await all(db.prepare('SELECT DISTINCT t.key, s.address FROM titles t JOIN songs s ON s.id = t.song_id WHERE t.key <> s.address'))).map((a) => [a.key, a.address]));
export const roudNumbers = async (db) => new Map([...await answers(db)].filter(([, n]) => n));

export async function setRoud(db, key, number, who = '') {
  await db.prepare('UPDATE songs SET roud = ?, roud_who = ?, roud_at = ? WHERE address = ?').bind(number, number === null ? '' : who, number === null ? '' : new Date().toISOString(), key).run();
}

// The 8,000 or so listed names only change when a script loads them, so they're read again only when they look different.
const loaded = new WeakMap();
async function listings(db) {
  const { k } = await db.prepare("SELECT count(*) || ' ' || coalesce(sum(rowid * number), 0) || ' ' || coalesce(sum(rowid * length(name)), 0) || ' ' || coalesce(sum(rowid * length(song_key)), 0) k FROM roud_names").first();
  if (loaded.get(db)?.k !== k) loaded.set(db, { k, rows: await all(db.prepare('SELECT number, song_key, name FROM roud_names ORDER BY rowid')) });
  return loaded.get(db).rows;
}

// What else a number is listed as: `names` could be other names for the song, and `spelled` are other ways to write its own title.
// `shared` means another song we sing is listed with that name too, under a different number, so it's less certain.
const nameBook = (db) => keep(db, 'roud names', () => readNames(db));
async function readNames(db) {
  const mains = await otherKeys(db), sung = new Set((await all(db.prepare('SELECT DISTINCT t.key FROM performances p JOIN titles t ON t.id = p.title_id'))).map((r) => r.key)), split = new Set((await all(db.prepare('SELECT DISTINCT b.address FROM songs s JOIN songs b ON b.id = s.twin_of'))).map((r) => r.address));
  const byNumber = new Map(), numbers = new Map(), ours = new Map();
  for (const x of await listings(db)) {
    for (const [map, k, v] of [[byNumber, x.number, x], [numbers, x.song_key, x.number], ...(sung.has(x.song_key) || mains.has(x.song_key) ? [[ours, x.number, mains.get(x.song_key) ?? x.song_key]] : [])]) { if (!map.has(k)) map.set(k, []); map.get(k).push(v); }
  }
  return (key, number) => {
    const names = [], spelled = [], seen = new Set();
    for (const x of byNumber.get(number) ?? []) {
      if (x.song_key === key) spelled.push(x.name);
      // A name that already has a song of its own, or belongs to one, isn't free.
      else if (!seen.has(x.song_key) && !mains.has(x.song_key) && !sung.has(x.song_key) && !split.has(x.song_key)) { seen.add(x.song_key); names.push({ key: x.song_key, name: x.name, shared: numbers.get(x.song_key).some((n) => n !== number && ours.get(n)?.some((k) => k !== key)) }); }
    }
    return { names, spelled };
  };
}
export const otherListed = async (db, key, number) => (await nameBook(db))(key, number);

// What the listings say about our songs, for deciding whether two titles go together. `facts` gives a song's confirmed
// number, or the ones its title is listed under. `together` gives every pair of our songs that share one.
export const roudFacts = (db) => keep(db, 'roud facts', () => readFacts(db));
async function readFacts(db) {
  const done = await answers(db), book = await nameBook(db), aliases = await otherKeys(db), byKey = new Map(), listed = new Map();
  for (const x of await all(db.prepare('SELECT song_key, number, name FROM roud_list'))) {
    const key = aliases.get(x.song_key) ?? x.song_key; if (!byKey.has(key)) byKey.set(key, new Set());
    byKey.get(key).add(x.number); if (!listed.has(x.number)) listed.set(x.number, x.name);
  }
  const numbersOf = (key) => (done.has(key) ? [done.get(key)].filter(Boolean) : [...byKey.get(key) ?? []].sort((a, b) => a - b));
  return {
    facts: (key) => ({ number: done.get(key) || null, numbers: numbersOf(key).map((number) => ({ number, listed: listed.get(number) ?? '', ...book(key, number) })) }),
    together: (keys) => {
      const by = new Map(), out = new Map();
      for (const key of keys) for (const n of numbersOf(key)) { for (const other of by.get(n) ?? []) out.set([key, other].sort().join('\n'), n); by.set(n, [...(by.get(n) ?? []), key]); }
      return [...out].map(([pair, number]) => ({ keys: pair.split('\n'), number }));
    },
  };
}

// Possible numbers for songs nobody has answered for, most sung first. `only` keeps to one song.
export async function roudIdeas(db, only = '') {
  const [list, done, aliases] = [await all(only ? db.prepare('SELECT * FROM roud_list WHERE song_key IN (SELECT t.key FROM titles t JOIN songs s ON s.id = t.song_id WHERE s.address = ?)').bind(only) : db.prepare('SELECT * FROM roud_list')), await answers(db), await otherKeys(db)];
  const byKey = new Map();
  for (const x of list) {
    const key = aliases.get(x.song_key) ?? x.song_key; if (done.has(key)) continue;
    if (!byKey.has(key)) byKey.set(key, new Map());
    const numbers = byKey.get(key), e = numbers.get(x.number) ?? { number: x.number, names: [], sources: new Set() };
    if (!e.names.includes(x.name)) e.names.push(x.name);
    e.sources.add(x.source); numbers.set(x.number, e);
  }
  const sung = await all(only ? db.prepare("SELECT p.song_key, p.song, p.lead, p.credit FROM sung p JOIN setlists l ON l.id = p.setlist_id WHERE l.status = 'published' AND p.song_key = ? ORDER BY l.date DESC").bind(only)
    : db.prepare("SELECT p.song_key, p.song, p.lead, p.credit FROM sung p JOIN setlists l ON l.id = p.setlist_id WHERE l.status = 'published' ORDER BY l.date DESC"));
  const titles = usualTitles(sung), songs = new Map(), book = await nameBook(db);
  for (const r of sung) {
    if (!byKey.has(r.song_key)) continue;
    const s = songs.get(r.song_key) ?? { key: r.song_key, title: titles.get(r.song_key), times: 0, credits: new Set() };
    s.times++; if (r.credit && !/^trad/i.test(r.credit)) s.credits.add(r.credit);
    songs.set(r.song_key, s);
  }
  return [...songs.values()].map((s) => ({ ...s, credits: [...s.credits], numbers: [...byKey.get(s.key).values()].map((x) => ({ ...x, listed: x.names[0], ...book(s.key, x.number) })).sort((a, b) => b.sources.size - a.sources.size || a.number - b.number) }))
    .sort((a, b) => b.times - a.times || byTitle(a.title, b.title));
}
// The newest answers, for undoing.
export const roudRecent = (db, limit = 50) => all(db.prepare('SELECT s.address key, s.roud number, s.roud_who who, t.title FROM songs s JOIN titles t ON t.id = s.lead_id WHERE s.roud IS NOT NULL AND s.roud_who <> \'\' ORDER BY s.roud_at DESC LIMIT ?').bind(limit));
