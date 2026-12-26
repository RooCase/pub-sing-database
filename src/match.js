// Finds titles that are probably one song, from the wording, who sings them and who wrote them. Says why.
import { apart, songGap, songShape } from './tidy.js';
import { isPerson, splitSingers } from './names.js';
import { memo as remember } from './memo.js';
import { songKey } from './text.js';

const COMMON = new Set('the a an of and in on to for my i is it be me you your o oh with at by from s song'.split(' '));
const flat = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f'’‘]/g, '').toLowerCase();
const wordsIn = remember((title) => [...new Set(flat(title).replace(/\bin(?=\s|$)/g, 'in').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => w.replace(/ing$/, 'in').replace(/(?<=\w{3})s$/, '')))]);
// Credits that say nothing about who wrote it.
const writer = remember((c) => { const x = flat(c).replace(/[^\p{L} ]+/gu, ' ').replace(/\s+/g, ' ').trim(); return x.length < 5 || /^(trad|traditional|unknown|anon|english|irish|scottish|american)\b/.test(x) ? '' : x; });

// Which titles are close in spelling. Comparing every title with every other takes a second or two, so `memo` remembers
// them, and only new titles are compared after that. It pauses often enough that nobody else's page waits for it.
export async function closeTitles(titles, memo) {
  const fresh = [...new Set(titles)].filter((t) => !memo.has(t));
  for (let i = 0; i < fresh.length; i++) {
    const t = fresh[i], shape = songShape(t), near = new Map();
    for (const [u, e] of memo) { const gap = songGap(shape, e.shape); if (gap !== null) { near.set(u, gap); e.near.set(t, gap); } }
    memo.set(t, { shape, near });
    if (i % 100 === 99) await new Promise((go) => setImmediate(go));
  }
  return memo;
}

// Rows are every line on every setlist: { setlist_id, singer, song, song_key, lead, credit }.
export async function songBook(rows, memo = new Map()) {
  const songs = new Map(), index = new Map(), byTitle = new Map();
  for (const r of rows) {
    if (!r.song_key) continue;
    let e = songs.get(r.song_key); if (!e) songs.set(r.song_key, e = { key: r.song_key, title: r.lead, times: 0, titles: new Map(), singers: new Map(), writers: new Map(), nights: new Set() });
    e.times++; e.titles.set(r.song, (e.titles.get(r.song) ?? 0) + 1); e.nights.add(r.setlist_id);
    for (const n of splitSingers(r.singer)) if (isPerson(n)) e.singers.set(n, (e.singers.get(n) ?? 0) + 1);
    const w = writer(r.credit); if (w) e.writers.set(w, r.credit);
  }
  for (const e of songs.values()) {
    e.title ??= [...e.titles].sort((a, b) => (songKey(b[0]) === e.key) - (songKey(a[0]) === e.key) || b[1] - a[1])[0][0]; e.words = wordsIn(e.title); e.bare = wordsIn(e.title.replace(/\([^)]*\)|\[[^\]]*\]/g, ' '));
    e.shape = songShape(e.title); byTitle.set(e.title, e);
    for (const w of e.words) { const list = index.get(w); if (list) list.push(e); else index.set(w, [e]); }
  }
  await closeTitles(byTitle.keys(), memo);
  const weight = remember((w) => (COMMON.has(w) ? 0.3 : Math.log(1 + songs.size / (index.get(w)?.length ?? 1))));
  const sum = (list) => list.reduce((t, w) => t + weight(w), 0);
  for (const e of songs.values()) e.total = sum(e.words);

  // How likely two titles are one song, from 0 to 1.
  // Gives up early, with null, when even a shared singer and writer couldn't make it as likely as `least`.
  function compare(a, b, near, least) {
    const shared = a.words.filter((w) => b.words.includes(w)), got = sum(shared), short = a.total <= b.total ? a : b;
    const both = got / Math.max(a.total, b.total, 1), part = got / Math.max(short.total, 1);
    let s = near !== null ? [5, 4, 2.6, 1.6][Math.min(near, 3)] : -5.2 + 5 * both + 2.2 * (part > 0.99 && got > 5 ? 1 : 0);
    if (near === null && 1 / (1 + Math.exp(-(s + 2.4 + (a.writers.size && b.writers.size ? 2 : 0)))) < least) return null;
    const singer = [...a.singers].filter(([n]) => b.singers.has(n)).map(([name, n]) => ({ name, n, m: b.singers.get(name) })).sort((x, y) => y.n + y.m - x.n - x.m)[0];
    const by = [...a.writers.keys()].find((w) => b.writers.has(w)), clash = !by && a.writers.size && b.writers.size;
    const together = [...a.nights].filter((n) => b.nights.has(n)).length;
    if (singer) s += Math.min(2.4, 1.3 + 0.25 * Math.min(singer.n + singer.m - 2, 4)); else if (near === null) s -= 0.7;
    if (by) s += got || near !== null ? 2 : 0; else if (clash) s -= 1;
    // A letter or two makes a different word in a short title, like Polly and Holly.
    if (near > 1 && !singer && !by && Math.min(a.title.length, b.title.length) < 12) s -= 3;
    if (near === 1 && !singer && !by && a.shape.bare !== b.shape.bare && Math.min(a.title.length, b.title.length) < 8) s -= 5.5;
    // Ireland and England, or Mary and baby: both are words other titles use, so it's not a typo.
    if (near > 1) { const known = (x, y) => x.words.some((w) => !y.words.includes(w) && !COMMON.has(w) && index.get(w).length > 2); if (known(a, b) && known(b, a)) s -= 3; }
    if (together) s -= 1.5 + 0.5 * Math.min(together, 4);
    // Two titles that both come up a lot have been told apart by many people.
    if (Math.min(a.times, b.times) > 4) s -= 1.5;
    return { chance: 1 / (1 + Math.exp(-s)), near, shared, singer, by: by && b.writers.get(by), together };
  }
  function matches(key, least = 0.35, limit = 5) {
    const a = songs.get(key); if (!a) return [];
    const share = new Map(), out = [];
    for (const w of a.words) if (!COMMON.has(w) || a.words.length < 3) for (const b of index.get(w)) share.set(b, null);
    // Misspelled titles may share no word at all.
    for (const [t, near] of memo.get(a.title).near) if (byTitle.has(t)) share.set(byTitle.get(t), near);
    share.delete(a);
    for (const [b, near] of share) {
      const m = compare(a, b, near, least); if (m && m.chance >= least) out.push({ ...m, a, b });
    }
    return out.sort((x, y) => y.chance - x.chance || y.b.times - x.b.times).slice(0, limit);
  }
  return { songs, matches };
}

const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
export function why({ a, b, near, shared, singer, by, together }) {
  const out = [];
  if (near === 0) out.push('The titles are the same apart from spacing, accents or punctuation.');
  else if (near === 1) out.push('The titles are nearly the same.');
  else if (near !== null) out.push('The titles are only a couple of letters apart.');
  else if (shared.length) out.push(shared.length === Math.min(a.words.length, b.words.length) ? 'One title is a longer version of the other.' : 'The titles share some of their words.');
  if (singer) out.push(`${singer.name} has sung both: “${a.title}” ${times(singer.n)}, and “${b.title}” ${times(singer.m)}.`);
  if (by) out.push(`Both are credited to ${by}.`);
  if (together) out.push(`Both were sung on the same night${together > 1 ? ` ${times(together)}` : ''}, so they may be different songs.`);
  return out;
}

const all = async (stmt) => (await stmt.all()).results;
const kept = new WeakMap(), memos = new WeakMap();
const pair = (a, b) => [a, b].sort().join('\n');
// Pairs someone has already decided on, as "one\nother" in order.
export async function settledSongs(db) {
  const settled = await apart(db, 'song');
  for (const r of await all(db.prepare("SELECT a, b FROM link_ideas WHERE answer = 'neither'"))) settled.add(pair(songKey(r.a), songKey(r.b)));
  for (const r of await all(db.prepare('SELECT p.address a, r.address b FROM song_family_members x JOIN song_family_members y ON y.family_id = x.family_id AND y.song_id > x.song_id JOIN songs p ON p.id = x.song_id JOIN songs r ON r.id = y.song_id'))) settled.add(pair(r.a, r.b));
  return settled;
}
// The book, and pairs already settled one way or the other. Kept until a setlist or an answer changes.
export async function songMatcher(db) {
  const { k } = await db.prepare(`SELECT (SELECT count(*) || '-' || coalesce(max(id), 0) FROM performances) || '-' || (SELECT coalesce(sum(version), 0) FROM setlists) || '-' || (SELECT count(*) FROM songs_apart) || '-' || (SELECT count(*) || '-' || coalesce(sum(song_id * id), 0) FROM titles) || '-' || (SELECT coalesce(sum(lead_id * id), 0) FROM songs) || '-' || (SELECT coalesce(group_concat(name), '') FROM people)
    || '-' || (SELECT count(*) FROM song_family_members) || '-' || (SELECT count(answer) FROM link_ideas) k`).first();
  if (kept.get(db)?.k === k) return kept.get(db);
  const settled = await settledSongs(db);
  if (!memos.has(db)) memos.set(db, new Map());
  const book = await songBook(await all(db.prepare('SELECT setlist_id, singer, song, song_key, lead, credit FROM sung')), memos.get(db)), open = (list) => list.filter((m) => !settled.has(pair(m.a.key, m.b.key)));
  let every;
  const it = { k, song: (key) => book.songs.get(key), isSettled: (a, b) => settled.has(pair(a, b)), matches: (key, least) => open(book.matches(key, least, 20)).slice(0, 5),
    // Every open pair once, with the more common title first.
    pairs: async () => { if (every) return every; const found = []; let i = 0; for (const key of book.songs.keys()) { found.push(...open(book.matches(key, 0.5, 20))); if (++i % 200 === 0) await new Promise((go) => setImmediate(go)); }
      return (every ??= [...new Map(found.map((m) => [pair(m.a.key, m.b.key), m.a.times >= m.b.times ? m : { ...m, a: m.b, b: m.a, singer: m.singer && { ...m.singer, n: m.singer.m, m: m.singer.n } }])).values()].sort((x, y) => y.chance - x.chance || y.a.times - x.a.times)); } };
  kept.set(db, it);
  return it;
}
