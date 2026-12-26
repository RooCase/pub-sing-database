// Links writers named in song credits to their own singer page, when they also sing here.
import { knownWriters, typedWriters, writerKey, writerParts, writersIn } from './authors.js';
import { keep } from './keep.js';
import { isPerson, singerParts, singerPath } from './names.js';
import { ensurePerson } from './store.js';

const all = async (stmt) => (await stmt.all()).results;
const words = (text) => text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) ?? [];
const plain = (text) => text.toLowerCase().replace(/’/g, "'");
const letter = /[\p{L}\p{N}]/u;

// Everyone who can be linked, filed by last name. A credit shows a full name, so linking it tells people whose page it is.
// Singers who chose a shorter name, or none, are left out.
// `anyone` leaves nobody out. Only songherders see what that finds.
export async function writerBook(db, choices, anyone = false) {
  const strangers = new Set((await all(db.prepare('SELECT key FROM people WHERE other_writer = 1'))).map((r) => r.key)), book = new Map();
  for (const { name, key } of await all(db.prepare("SELECT DISTINCT w.name, w.key FROM line_singers s JOIN people w ON w.id = s.person_id JOIN performances p ON p.id = s.line_id JOIN setlists l ON l.id = p.setlist_id WHERE l.status = 'published' ORDER BY w.id"))) {
    const parts = words(plain(name)), last = parts.at(-1);
    if (parts.length < 2 || last.replace(/\W/g, '').length < 3 || !isPerson(name) || strangers.has(key) || (!anyone && !['full', undefined].includes(choices.get(key)))) continue;
    book.set(last, [...(book.get(last) ?? []), name]);
  }
  return book;
}

// Where singers' full names sit in a credit, as [{ name, at, end }].
export function namesIn(credit, book) {
  const text = plain(credit), found = [];
  for (const w of new Set(words(text))) for (const name of book.get(w) ?? book.get(w.replace(/'s$|\.$/, '')) ?? []) {
    for (let at = text.indexOf(plain(name)); at >= 0; at = text.indexOf(plain(name), at + 1)) {
      const end = at + name.length;
      if (!letter.test(text[at - 1] ?? ' ') && !letter.test(text[end] ?? ' ')) found.push({ name, at, end });
    }
  }
  // The longer name wins where two overlap.
  found.sort((a, b) => a.at - b.at || b.end - a.end);
  return found.filter((x, i) => !found.slice(0, i).some((y) => y.end > x.at));
}
// "Bruce" or "P. Farrell", standing in for a full name used on another night.
const short = (credit, name) => { const c = plain(credit).trim(), [first, ...rest] = plain(name).split(/\s+/); return c === first || c === `${first[0]}. ${rest.at(-1)}`; };

// Reads a credit as [{ name, at, end, local }]. `local` is someone who also sings here.
// Singers who asked for a shorter name aren't picked out at all, so nothing leads from the full name to them.
const reader = (db, choices) => keep(db, `credits ${JSON.stringify([...choices])}`, () => readerFor(db, choices));
async function readerFor(db, choices) {
  const book = await writerBook(db, choices), everyone = await writerBook(db, choices, true), known = await knownWriters(db), memo = new Map();
  const titles = new Set((await all(db.prepare('SELECT DISTINCT t.key FROM performances p JOIN titles t ON t.id = p.title_id'))).map((r) => r.key));
  const locals = new Map([...book.values()].flat().map((n) => [writerKey(n), n])), hidden = new Set([...everyone.values()].flat().map(writerKey).filter((k) => !locals.has(k)));
  const sort = (x) => (locals.has(writerKey(x.name)) ? { ...x, name: locals.get(writerKey(x.name)), local: true } : x), seen = (x) => !hidden.has(writerKey(x.name));
  const read = (credit) => {
    if (!memo.has(credit)) {
      const mine = namesIn(credit, book).map((x) => ({ ...x, local: true })), others = writersIn(credit, known, titles).map(sort).filter((x) => seen(x) && !mine.some((m) => m.at < x.end && x.at < m.end));
      memo.set(credit, [...mine, ...others].sort((a, b) => a.at - b.at));
    }
    return memo.get(credit);
  };
  const people = (names) => names.map((name) => sort({ name })).filter(seen);
  const it = { book, read, typed: (text) => people(typedWriters(text, known)), parts: (text) => writerParts(text, known).map((p) => ({ ...p, names: people(p.names) })) };
  let songs; it.songs = () => (songs ??= songWriters(db, it));
  return it;
}
const sameName = (a, b) => writerKey(a) === writerKey(b);

// Who wrote each song, as { key: [{ name, local }] }. What a songherder said comes first, then its credits on published nights.
// A name on fewer than half of those is one version, not the song.
async function songWriters(db, r) {
  const credits = new Map(), writers = new Map();
  for (const x of await all(db.prepare("SELECT p.song_key, p.credit FROM sung p JOIN setlists l ON l.id = p.setlist_id WHERE l.status = 'published' AND p.credit <> '' AND p.song_key <> ''"))) credits.set(x.song_key, [...(credits.get(x.song_key) ?? []), x.credit]);
  for (const [key, list] of credits) {
    const names = new Map(list.flatMap((c) => r.read(c).map((x) => [writerKey(x.name), { name: x.name, local: Boolean(x.local) }])));
    const main = [...names.values()].filter((n) => list.filter((c) => (n.local && short(c, n.name)) || r.read(c).some((x) => sameName(x.name, n.name))).length * 2 >= list.length);
    if (main.length) writers.set(key, main);
  }
  for (const x of await said(db)) writers.set(x.song_key, r.typed(x.writers).map((n) => ({ name: n.name, local: Boolean(n.local) })));
  return writers;
}
// What to show in a "Written by" box, by song: what a songherder said, or the credit used most.
export async function writerTexts(db) {
  const texts = new Map((await all(db.prepare("SELECT song_key, credit FROM sung WHERE credit <> '' AND song_key <> '' GROUP BY song_key, credit ORDER BY count(*)"))).map((r) => [r.song_key, r.credit]));
  for (const x of await said(db)) texts.set(x.song_key, x.writers);
  return texts;
}
const said = (db) => all(db.prepare("SELECT address song_key, writers FROM songs WHERE writers <> ''"));

// Puts everyone named in some credits, or in "Written by", on the list of people. Someone who sings here is already on it.
export async function enlist(db, credits, said = []) {
  const known = await knownWriters(db), titles = new Set((await all(db.prepare('SELECT DISTINCT key FROM titles'))).map((r) => r.key));
  const names = [...new Set([...credits.filter(Boolean).flatMap((c) => writersIn(c, known, titles).map((x) => x.name)), ...said.filter(Boolean).flatMap((t) => typedWriters(t, known))])];
  if (names.length) db.tx((q) => { const have = new Set(q.all('SELECT name FROM people').map((p) => writerKey(p.name))); for (const n of names) if (!have.has(writerKey(n))) ensurePerson(q, n); });
}

// Adds `by` to each row with a credit: the same text in pieces, some with an address.
export async function linkCredits(env, rows, choices) {
  if (!rows.some((r) => r.credit)) return rows;
  const book = await reader(env.DB, choices), writers = rows.some((r) => r.credit && !book.read(r.credit).length) ? await book.songs() : new Map();
  return Promise.all(rows.map(async (r) => {
    if (!r.credit) return r;
    let found = book.read(r.credit);
    if (!found.length) { const n = (writers.get(r.song_key) ?? []).find((x) => x.local && short(r.credit, x.name)); if (n) found = [{ ...n, at: 0, end: r.credit.length }]; }
    // One name can stand for two people ("Lennon/McCartney"). The text links to the first.
    found = found.filter((x, i) => !i || x.at >= found[i - 1].end);
    if (!found.length) return r;
    const by = []; let at = 0;
    for (const x of found) { by.push({ text: r.credit.slice(at, x.at) }, { text: r.credit.slice(x.at, x.end), href: await pageOf(env, x, choices) }); at = x.end; }
    return { ...r, by: [...by, { text: r.credit.slice(at) }].filter((p) => p.text) };
  }));
}
const pageOf = (env, x, choices) => { if (!x.local) return `/writers/${encodeURIComponent(writerKey(x.name))}`; const [p] = singerParts(x.name, choices, 'site'); return singerPath(p.name, p.text, env.SESSION_SECRET); };

// People who sing here and wrote this song, whatever they chose to be called. For songherders only.
export const localWriters = async (db, key) => ((await (await reader(db, new Map())).songs()).get(key) ?? []).filter((x) => x.local).map((x) => x.name);

// The songs credited to one singer.
export async function writtenBy(db, name, choices) {
  return [...await (await reader(db, choices)).songs()].filter(([, names]) => names.some((n) => n.local && sameName(n.name, name))).map(([k]) => k);
}

// Everyone credited with a song sung on a published night: { key, name, songs, href }.
export async function allWriters(env, choices) {
  const people = new Map();
  for (const [song, names] of await (await reader(env.DB, choices)).songs()) for (const n of names) {
    const key = writerKey(n.name), e = people.get(key) ?? { key, name: n.name, local: n.local, songs: [] };
    if (!e.songs.includes(song)) e.songs.push(song);
    people.set(key, e);
  }
  return Promise.all([...people.values()].map(async (p) => ({ ...p, href: await pageOf(env, p, choices) })));
}
// "Written by", when a songherder has said so: { text, parts: [{ label, people: [{ text, href }] }] }.
export async function writersSaid(env, key, choices) {
  const row = (await said(env.DB)).filter((x) => x.song_key === key).at(-1);
  if (!row) return null;
  const r = await reader(env.DB, choices);
  const parts = await Promise.all(r.parts(row.writers).map(async (p) => ({ label: p.label, people: [...await Promise.all(p.names.map(async (x) => ({ text: x.name, href: await pageOf(env, x, choices) }))), ...(p.trad ? [{ text: 'trad.' }] : [])] })));
  return { text: row.writers, parts: parts.filter((p) => p.people.length) };
}
