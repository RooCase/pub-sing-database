// Finds songs and singers that are probably the same under two spellings, and renames or merges them everywhere.
import { aside } from './aside.js';
import { batched } from './batch.js';
import { keep } from './keep.js';
import { titleBook } from './titles.js';
import { putAnyFirst } from './links.js';
import { writerKey } from './authors.js';
import { isShort } from './guess.js';
import { bump, ensurePerson, ensureTitle, freshLead, keepAddress, linesUsing, mergePeople, mergeSongs, personFor, replaceOnLine, revert, setLead, setSingers, setTitle, songByKey, stamp, strictest, watch } from './store.js';
import { songKey } from './text.js';
import { twinBook } from './twins.js';
import { splitSingers, isPerson } from './names.js';
import { readSingers, joinSingers, byTitle } from '../public/setlist-text.js';

const all = async (stmt) => (await stmt.all()).results;
export const singerKey = (n) => n.trim().toLowerCase();
export const keyOf = (kind, text) => (kind === 'song' ? songKey(text) : singerKey(text));

// Letters changed, added, missing or swapped between two words, giving up past `max`.
export function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before = [], row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
      best = Math.min(best, next[j]);
    }
    if (best > max) return max + 1;
    before = row; row = next;
  }
  return row[b.length];
}
const allowed = (n) => (n < 5 ? 0 : n < 11 ? 1 : n < 20 ? 2 : 3);
const flat = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/\bin['’](?=\s|$)/g, 'ing').replace(/['’‘]/g, '');
const squash = (s) => flat(s).replace(/\b(the|a|an)\b/g, ' ').replace(/[^\p{L}\p{N}]+/gu, '');
const bag = (s) => { let bits = 0; for (const ch of s) bits |= 1 << (ch.codePointAt(0) % 31); return bits; };
const ones = (n) => { let c = 0; for (let x = n >>> 0; x; x &= x - 1) c++; return c; };

// Works out each entry's comparable form once, because every entry is checked against every other.
const shapes = {
  song(text) { const whole = squash(text); return { whole, bare: squash(text.replace(/\s*\([^)]*\)\s*/g, ' ')), digits: whole.replace(/\D/g, ''), bag: bag(whole) }; },
  singer(text) { const parts = flat(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' '); return { parts, whole: parts.join('') }; },
};
// How alike two shapes are: 0 is closest, and null means different.
const compare = {
  song(x, y) {
    if (!x.whole || !y.whole || x.digits !== y.digits) return null;
    if (x.whole === y.whole) return 0;
    if (x.bare && x.bare === y.bare) return 1;
    const max = allowed(Math.min(x.whole.length, y.whole.length));
    // Each changed letter alters the set of letters used by at most two.
    if (Math.abs(x.whole.length - y.whole.length) > max || ones(x.bag ^ y.bag) > 2 * max) return null;
    const d = distance(x.whole, y.whole, max);
    return d <= max ? d : null;
  },
  singer(x, y) {
    if (x.whole === y.whole) return 0;
    if (x.parts.length < 2 || y.parts.length < 2) return null; // "Erik" could be anyone.
    const [s, l] = x.whole.length <= y.whole.length ? [x.parts, y.parts] : [y.parts, x.parts];
    // "Erik O" and "Erik Olsrud", or "Steven Levine" and "Steven J Levine".
    if (s[0] === l[0] && (s.at(-1) === l.at(-1) || (s.at(-1).length === 1 && l.at(-1).startsWith(s.at(-1))))) return 1;
    // First and last names each have to be close, so relatives with one surname aren't matched.
    const near = (u, v) => { const n = Math.min(u.length, v.length), max = n < 4 ? 0 : n > 8 ? 2 : 1; return distance(u, v, max) <= max; };
    return near(s[0], l[0]) && near(s.at(-1), l.at(-1)) ? 2 : null;
  },
};
export const songShape = shapes.song, songGap = compare.song;
export const alike = (kind, a, b) => compare[kind](shapes[kind](a), shapes[kind](b));

// Everything on a setlist: [{ key, text, count }], with the commonest spelling as the text.
export async function entries(db, kind) {
  if (kind === 'singer') return (await all(db.prepare('SELECT w.key, w.name text, count(*) count FROM line_singers s JOIN people w ON w.id = s.person_id GROUP BY w.id'))).filter((e) => isPerson(e.text)).sort((a, b) => a.text.localeCompare(b.text));
  const found = new Map();
  for (const t of await all(db.prepare("SELECT t.key, CASE t.key WHEN s.address THEN m.title ELSE t.title END text, count(*) count FROM performances p JOIN titles t ON t.id = p.title_id JOIN songs s ON s.id = t.song_id JOIN titles m ON m.id = s.lead_id GROUP BY t.id ORDER BY count DESC, t.id"))) { const e = found.get(t.key); if (e) e.count += t.count; else found.set(t.key, { ...t }); }
  return [...found.values()].sort((a, b) => byTitle(a.text, b.text));
}
// Pairs someone has said are different, as "one\nother" in order: addresses for songs, and names in small letters for singers.
export const apart = async (db, kind) => new Set((await all(db.prepare(kind === 'song' ? 'SELECT x.address a, y.address b FROM songs_apart n JOIN songs x ON x.id = n.a JOIN songs y ON y.id = n.b'
  : 'SELECT x.key a, y.key b FROM people_apart n JOIN people x ON x.id = n.a JOIN people y ON y.id = n.b'))).map((r) => [r.a, r.b].sort().join('\n')));

// Singers whose names are close. Kept until something changes.
export const singerPairs = (db) => keep(db, 'singer pairs', () => aside(db, 'singerPairs', [], async () => suggestions(db, 'singer', await entries(db, 'singer'))));
export const singerPairsNow = (db, fresh) => batched(db, 'singers', () => singerPairs(db), async (list) => {
  const no = await apart(db, 'singer'), now = new Map((await entries(db, 'singer')).map((e) => [e.key, e]));
  return list.filter(({ pair: [a, b] }) => now.has(a.key) && now.has(b.key) && !no.has([a.key, b.key].sort().join('\n'))).map((m) => ({ ...m, pair: m.pair.map((e) => now.get(e.key)) }));
}, { fresh });
export async function suggestions(db, kind, list) {
  const no = await apart(db, kind), out = [], shaped = list.map((e) => shapes[kind](e.text));
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const score = compare[kind](shaped[i], shaped[j]);
    if (score === null || no.has([list[i].key, list[j].key].sort().join('\n'))) continue;
    out.push({ score, pair: [list[i], list[j]].sort((a, b) => b.count - a.count || b.text.length - a.text.length) });
  }
  return out.sort((a, b) => a.score - b.score || (kind === 'song' ? byTitle : (x, y) => x.localeCompare(y))(a.pair[0].text, b.pair[0].text));
}

const JOINS = /(\s*[,&+/]\s*(?:and\s+)?|\s+and\s+)/i;
export const swapSinger = (singer, key, to) => singer.split(JOINS).map((part, i) => (i % 2 ? part : singerKey(part) === key ? to : part)).join('');

// Changes one song or singer everywhere. If the new name is already in use, the two become one. Returns how many lines read differently.
export const rename = async (db, kind, from, to) => db.tx((q) => (kind === 'song' ? renameSong(q, from, to) : renameSinger(q, from, to)));
const log = (q, kind, old, to, changes, kept) => { q.run('INSERT INTO renames (kind, old, new, changes, at, kept) VALUES (?, ?, ?, ?, ?, ?)', kind, old, to, JSON.stringify(changes), stamp(), JSON.stringify(kept)); bump(q, changes.map((x) => x.id)); return changes.length; };
function renameSong(q, from, to) {
  const key = songKey(from), song = songByKey(q, key), other = songByKey(q, songKey(to));
  if (!song || !songKey(to)) return 0;
  const lines = q.all('SELECT p.id, t.title old FROM performances p JOIN titles t ON t.id = p.title_id WHERE t.key = ?', key), changes = lines.filter((x) => x.old !== to).map((x) => ({ ...x, next: to }));
  // A lead title that no setlist uses has no lines to change, so the new title just takes the lead.
  if (!lines.length && key === song.address) return Number(putAnyFirst(q, from, to));
  if (!changes.length) return 0;
  const { kept } = watch(q, 'song', [song.id, ...(other ? [other.id] : [])], () => {
    let home = song.id;
    if (other && other.id !== song.id) { if (key === song.address) { mergeSongs(q, song.id, other.id); home = other.id; } else mergeSongs(q, other.id, song.id); }
    const title = ensureTitle(q, to, home), old = q.all('SELECT id FROM titles WHERE key = ? AND id <> ?', key, title), lead = q.get('SELECT s.lead_id id, t.key FROM songs s JOIN titles t ON t.id = s.lead_id WHERE s.id = ?', home);
    q.run('UPDATE performances SET title_id = ?1 WHERE title_id IN (SELECT id FROM titles WHERE key = ?2)', title, key);
    if (lead.key === key) setLead(q, home, title);
    for (const t of old) q.run('DELETE FROM titles WHERE id = ?', t.id);
    if (key !== songKey(to) && !q.get('SELECT 1 FROM songs WHERE address = ?', key)) keepAddress(q, 'song', key, home);
  });
  return log(q, 'song', from, to, changes, kept);
}
function renameSinger(q, from, to) {
  const who = personFor(q, from), names = splitSingers(to), text = () => q.all('SELECT id, singer FROM sung WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(ids));
  if (!who || !names.length) return 0;
  const ids = q.all('SELECT DISTINCT line_id id FROM line_singers WHERE person_id = ?', who.id).map((r) => r.id), before = new Map(text().map((r) => [r.id, r.singer])), other = names.map((n) => personFor(q, n));
  if (!ids.length) return 0;
  const { kept } = watch(q, 'singer', [who.id, ...other.filter(Boolean).map((p) => p.id)], (people) => {
    if (names.length === 1 && (!other[0] || other[0].id === who.id)) q.run('UPDATE people SET name = ?, key = ? WHERE id = ?', names[0], singerKey(names[0]), who.id);
    else if (names.length === 1) mergePeople(q, who.id, other[0].id);
    else {
      // One name that was really several people. Each of them stays at least as private as it was.
      const all = names.map((n) => ensurePerson(q, n)); people.push(...all.filter((id) => !people.includes(id)));
      for (const id of ids) replaceOnLine(q, id, who.id, all);
      for (const id of all) q.run('UPDATE people SET shown = ? WHERE id = ?', strictest(who.shown, q.get('SELECT shown FROM people WHERE id = ?', id).shown), id);
      if (!all.includes(who.id) && !q.get('SELECT 1 FROM group_members WHERE person_id = ?', who.id)) { q.run('DELETE FROM person_names WHERE person_id = ?', who.id); q.run('DELETE FROM people WHERE id = ?', who.id); }
    }
    // Credits may still use the old name. A first name alone could be anyone.
    const now = names.length === 1 && personFor(q, names[0]);
    if (now && writerKey(from) !== writerKey(names[0]) && !isShort(from) && isPerson(from)) q.run('INSERT INTO person_names (key, name, person_id) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO NOTHING', writerKey(from), from.trim(), now.id);
  });
  return log(q, 'singer', from, to, text().filter((r) => r.singer !== before.get(r.id)).map((r) => ({ id: r.id, old: before.get(r.id), next: r.singer })), kept);
}

// What each line says now, for telling which changes can still be undone.
const linesNow = (q, kind) => new Map(q.all(`SELECT id, ${kind === 'song' ? 'song' : 'singer'} text FROM sung`).map((r) => [r.id, r.text]));
// The changes to list, newest first. `stuck` means every line it changed has been changed again or removed since.
export const changesMade = async (db, kind) => db.read((q) => {
  const now = linesNow(q, kind);
  return q.all('SELECT id, kind, old, new, changes FROM renames WHERE undone = 0 AND kind = ? ORDER BY id DESC', kind).map(({ changes, ...r }) => { const list = JSON.parse(changes); return { ...r, n: list.length, stuck: !list.some((x) => now.get(x.id) === x.next) }; });
});
// Puts back every line that hasn't been changed again since, and whatever went along with it. Returns how many lines, or 0 when there were none left to put back.
export const undo = async (db, id) => db.tx((q) => {
  const r = q.get('SELECT * FROM renames WHERE id = ? AND undone = 0', id);
  if (!r) return 0;
  const now = linesNow(q, r.kind), lines = JSON.parse(r.changes).filter((x) => now.get(x.id) === x.next), kept = JSON.parse(r.kept);
  if (!lines.length) return 0;
  const song = r.kind === 'song', target = song ? null : personFor(q, r.new);
  revert(q, r.kind, kept, () => {
    for (const x of lines) if (song) setTitle(q, x.id, x.old); else setSingers(q, x.id, x.old);
    // Someone who asked for more privacy since keeps it under both names.
    const was = target && kept.find((k) => k.t === 'people' && k.id[0] === target.id);
    if (target && target.shown !== (was?.now ?? target).shown) for (const k of kept) if (k.t === 'people' && k.was && !k.now) q.run('UPDATE people SET shown = ? WHERE id = ?', strictest(k.was.shown, target.shown), k.id[0]);
  });
  if (song) for (const s of [songByKey(q, songKey(r.old)), songByKey(q, songKey(r.new))]) if (s) freshLead(q, s.id);
  if (song && !kept.length) for (const t of q.all('SELECT id, song_id FROM titles WHERE title = ?', r.new)) if (!linesUsing(q, t.id) && q.get('SELECT 1 FROM titles WHERE song_id = ? AND id <> ?', t.song_id, t.id) && !q.get('SELECT 1 FROM songs WHERE lead_id = ?', t.id)) q.run('DELETE FROM titles WHERE id = ?', t.id);
  bump(q, lines.map((x) => x.id));
  q.run('UPDATE renames SET undone = 1 WHERE id = ?', id);
  return lines.length;
});

// Every group, as { id, name, members: [name] }.
export async function groupList(db) {
  const groups = new Map();
  for (const r of await all(db.prepare('SELECT g.id, g.name, p.name member FROM groups g JOIN group_members m ON m.group_id = g.id JOIN people p ON p.id = m.person_id ORDER BY g.name, m.position'))) { if (!groups.has(r.id)) groups.set(r.id, { id: r.id, name: r.name, members: [] }); groups.get(r.id).members.push(r.member); }
  return [...groups.values()];
}
// Group names and full names, for reading what a herder typed or a post says.
export async function singerBook(db) {
  const groups = new Map((await groupList(db)).map((g) => [g.name.toLowerCase(), g.members]));
  const known = new Map((await all(db.prepare('SELECT key, name FROM people WHERE id IN (SELECT person_id FROM line_singers)'))).filter((p) => /\s/.test(p.name)).map((p) => [p.key, p.name]));
  for (const names of groups.values()) for (const n of names) known.set(n.toLowerCase(), n);
  return { groups, known, read: (text) => joinSingers(readSingers(text, groups, known)) };
}

// Earlier corrections, so a fixed mistake stays fixed. Each of these takes one title or one name, and gives back the right one.
export async function corrections(db) {
  const maps = { song: new Map(), singer: new Map() };
  for (const r of await all(db.prepare('SELECT kind, old, new FROM renames WHERE undone = 0 ORDER BY id'))) {
    // A first name alone could be someone else next time.
    if (r.kind === 'singer' && !/\s/.test(r.old.trim())) continue;
    const m = maps[r.kind], key = keyOf(r.kind, r.old);
    for (const [k, text] of m) if (keyOf(r.kind, text) === key) m.set(k, r.new);
    m.set(key, r.new);
    if (keyOf(r.kind, r.new) !== key) m.delete(keyOf(r.kind, r.new));
  }
  // A title that has since become one of a song's names isn't a mistake any more.
  const titles = await all(db.prepare('SELECT title, key FROM titles')), exact = new Set(titles.map((t) => t.title.toLowerCase())), keys = new Set(titles.map((t) => t.key));
  return {
    song: (text) => { const key = songKey(text), to = maps.song.get(key); return !to || exact.has(text.trim().toLowerCase()) || (keys.has(key) && songKey(to) !== key) ? text : to; },
    singer: (name) => maps.singer.get(singerKey(name)) ?? name,
  };
}
export async function fixer(db) {
  const book = await singerBook(db), written = await titleBook(db), twins = await twinBook(db), right = await corrections(db);
  const group = (names) => splitSingers(names).find((n) => book.groups.has(n.toLowerCase()));
  return (row) => twins.settle({
    ...row,
    ...(row.comment === undefined && group(row.singer) && { comment: `As ${group(row.singer)}` }),
    song: written(right.song(row.song)),
    singer: book.read(book.read(row.singer).split(JOINS).map((part, i) => (i % 2 ? part : right.singer(part))).join('')),
  });
}
