// Saves songs, people and lines. Everything here works inside `db.tx(...)`, where `q` runs statements straight away.
// Reading is done through the `sung` view, which gives each line's title and singers as text.
import { songKey } from './text.js';
import { joinSingers, splitSingers } from '../public/setlist-text.js';

export const nameKey = (name) => name.trim().toLowerCase();
const now = () => new Date().toISOString();

// Songs and titles

// The song a title belongs to, or undefined. Every spelling with the same key is the same song.
export const songFor = (q, title) => songByKey(q, songKey(title));
export const songByKey = (q, key) => (key ? q.get('SELECT s.* FROM titles t JOIN songs s ON s.id = t.song_id WHERE t.key = ? LIMIT 1', key) : undefined);
export const linesUsing = (q, titleId) => q.get('SELECT count(*) n FROM performances WHERE title_id = ?', titleId).n;

// The title's ID. A title nobody has used starts a new song, unless `songId` says which song it's for.
export function ensureTitle(q, title, songId = null) {
  if (!title) return null;
  const had = q.get('SELECT id FROM titles WHERE title = ?', title);
  if (had) return had.id;
  const key = songKey(title), add = (song) => Number(q.run('INSERT INTO titles (song_id, title, key) VALUES (?, ?, ?)', song, title, key).lastInsertRowid);
  if (!key) return add(null);
  const song = songByKey(q, key)?.id ?? songId;
  if (song) return add(song);
  // This address may once have led somewhere else. It's a song's own now.
  q.run("DELETE FROM old_addresses WHERE kind = 'song' AND address = ?", key);
  const made = Number(q.run('INSERT INTO songs (address) VALUES (?)', key).lastInsertRowid), id = add(made);
  q.run('UPDATE songs SET lead_id = ? WHERE id = ?', id, made);
  return id;
}

// Puts one of the song's titles in the lead. Its address follows, and the old address leads there.
export function setLead(q, songId, titleId) {
  const song = q.get('SELECT * FROM songs WHERE id = ?', songId), title = q.get('SELECT * FROM titles WHERE id = ?', titleId);
  if (title.key !== song.address) moveAddress(q, song, title.key);
  q.run('UPDATE songs SET lead_id = ? WHERE id = ?', titleId, songId);
}
function moveAddress(q, song, to) {
  q.run("DELETE FROM old_addresses WHERE kind = 'song' AND address = ?", to);
  q.run('UPDATE songs SET address = ? WHERE id = ?', to, song.id);
  keepAddress(q, 'song', song.address, song.id);
}
export const keepAddress = (q, kind, address, id) => q.run(`INSERT INTO old_addresses (kind, address, ${kind}_id) VALUES (?1, ?2, ?3) ON CONFLICT (kind, address) DO UPDATE SET ${kind}_id = ?3`, kind, address, id);

// Folds song `a` into song `b`: its titles, and whatever `b` doesn't already have.
export function mergeSongs(q, a, b) {
  const from = q.get('SELECT * FROM songs WHERE id = ?', a), to = q.get('SELECT * FROM songs WHERE id = ?', b);
  q.run('UPDATE songs SET lead_id = NULL WHERE id = ?', a);
  q.run('UPDATE titles SET song_id = ? WHERE song_id = ?', b, a);
  if (!to.writers && from.writers) q.run('UPDATE songs SET writers = ?, writers_who = ?, writers_at = ? WHERE id = ?', from.writers, from.writers_who, from.writers_at, b);
  if (to.roud === null && from.roud) q.run('UPDATE songs SET roud = ?, roud_who = ?, roud_at = ? WHERE id = ?', from.roud, from.roud_who, from.roud_at, b);
  if (q.get('SELECT 1 FROM song_words WHERE song_id = ?', b)) q.run('DELETE FROM song_words WHERE song_id = ?', a); else q.run('UPDATE song_words SET song_id = ? WHERE song_id = ?', b, a);
  q.run('UPDATE videos SET song_id = ? WHERE song_id = ?', b, a);
  q.run('UPDATE suggestions SET song_id = ? WHERE song_id = ?', b, a);
  q.run('UPDATE OR IGNORE song_family_members SET song_id = ? WHERE song_id = ?', b, a);
  q.run('DELETE FROM song_family_members WHERE song_id = ?', a);
  q.run('UPDATE song_families SET lead_song_id = ? WHERE lead_song_id = ?', b, a);
  // One of several songs with one title: joining two of them, or leaving only one, ends the split.
  if (from.twin_of && !to.twin_of && to.id !== from.twin_of && !q.get('SELECT 1 FROM songs WHERE twin_of = ?', b)) q.run('UPDATE songs SET twin_of = ?, twin_writer = ? WHERE id = ?', from.twin_of, from.twin_writer, b);
  q.run('UPDATE songs SET twin_of = NULL, twin_writer = \'\' WHERE id = ?', a);
  q.run('UPDATE songs SET twin_of = ?1 WHERE twin_of = ?2 AND id <> ?1', b, a);
  if (from.twin_of) endSplit(q, from.twin_of);
  moveApart(q, 'songs_apart', a, b);
  for (const r of q.all('SELECT * FROM song_relations WHERE a = ?1 OR b = ?1', a)) { const other = r.a === a ? r.b : r.a; if (other !== b) q.run('INSERT OR IGNORE INTO song_relations (a, b, kind, first) VALUES (?, ?, ?, ?)', Math.min(other, b), Math.max(other, b), r.kind, r.first === a ? b : r.first); }
  q.run('DELETE FROM song_relations WHERE a = ?1 OR b = ?1', a);
  q.run('UPDATE old_addresses SET song_id = ? WHERE song_id = ?', b, a);
  q.run('DELETE FROM songs WHERE id = ?', a);
  keepAddress(q, 'song', from.address, b);
}
const endSplit = (q, base) => { if (q.get('SELECT count(*) n FROM songs WHERE twin_of = ?', base).n < 2) q.run("UPDATE songs SET twin_of = NULL, twin_writer = '' WHERE twin_of = ?", base); };
// "These two are different" follows whichever of them was renamed.
function moveApart(q, table, a, b) {
  for (const r of q.all(`SELECT * FROM ${table} WHERE a = ?1 OR b = ?1`, a)) { const other = r.a === a ? r.b : r.a; if (other !== b) q.run(`INSERT OR IGNORE INTO ${table} (a, b) VALUES (?, ?)`, Math.min(other, b), Math.max(other, b)); }
  q.run(`DELETE FROM ${table} WHERE a = ?1 OR b = ?1`, a);
}
export const setApart = (q, kind, a, b) => a && b && a !== b && q.run(`INSERT OR IGNORE INTO ${kind === 'song' ? 'songs' : 'people'}_apart (a, b) VALUES (?, ?)`, Math.min(a, b), Math.max(a, b));

// Tidies up titles that may have lost their last line. A title that's another name for a song stays, and so does a song with anything kept about it.
export function sweepTitles(q, ids) {
  for (const id of new Set(ids)) {
    const t = q.get('SELECT * FROM titles WHERE id = ?', id);
    if (!t || linesUsing(q, id)) continue;
    if (!t.song_id) { q.run('DELETE FROM titles WHERE id = ?', id); continue; }
    const lead = q.get('SELECT 1 FROM songs WHERE lead_id = ?', id), same = usualTitle(q, t.song_id, t.key, id);
    if (same) { if (lead) q.run('UPDATE songs SET lead_id = ? WHERE id = ?', same.id, t.song_id); q.run('DELETE FROM titles WHERE id = ?', id); continue; }
    if (!q.get('SELECT 1 FROM titles WHERE song_id = ? AND id <> ?', t.song_id, id) && !songIsKept(q, t.song_id)) { q.run('UPDATE songs SET lead_id = NULL WHERE id = ?', t.song_id); q.run('DELETE FROM titles WHERE id = ?', id); q.run('DELETE FROM songs WHERE id = ?', t.song_id); }
  }
}
const songIsKept = (q, id) => Boolean(q.get(`SELECT 1 FROM songs s WHERE id = ?1 AND (writers <> '' OR roud IS NOT NULL OR twin_of IS NOT NULL OR EXISTS (SELECT 1 FROM songs WHERE twin_of = ?1) OR EXISTS (SELECT 1 FROM song_words WHERE song_id = ?1)
  OR EXISTS (SELECT 1 FROM videos WHERE song_id = ?1) OR EXISTS (SELECT 1 FROM song_family_members WHERE song_id = ?1) OR EXISTS (SELECT 1 FROM suggestions WHERE song_id = ?1 AND status = 'open') OR EXISTS (SELECT 1 FROM old_addresses WHERE song_id = ?1))`, id));
// The spelling used most for one of a song's names.
export const usualTitle = (q, songId, key, except = 0) => q.get('SELECT t.* FROM titles t LEFT JOIN performances p ON p.title_id = t.id WHERE t.song_id = ? AND t.key = ? AND t.id <> ? GROUP BY t.id ORDER BY count(p.id) DESC, t.id LIMIT 1', songId, key, except);

// People

export const personFor = (q, name) => q.get('SELECT * FROM people WHERE key = ?', nameKey(name));
export function ensurePerson(q, name) {
  const had = personFor(q, name);
  if (had) return had.id;
  const key = nameKey(name);
  // An address someone else once had stays theirs, so an old link never lands on the wrong person.
  const taken = q.get("SELECT 1 FROM people WHERE address = ?1 UNION SELECT 1 FROM old_addresses WHERE kind = 'person' AND address = ?1", key);
  const id = Number(q.run('INSERT INTO people (name, key, address) VALUES (?, ?, ?)', name.trim(), key, taken ? `${key}#${crypto.randomUUID().slice(0, 8)}` : key).lastInsertRowid);
  return id;
}
const PRIVACY = ['full', 'initial', 'first', 'hidden'];
export const strictest = (...choices) => choices.filter(Boolean).sort((a, b) => PRIVACY.indexOf(b) - PRIVACY.indexOf(a))[0] ?? null;
// Folds person `a` into person `b`. The more private of their choices wins.
export function mergePeople(q, a, b) {
  const from = q.get('SELECT * FROM people WHERE id = ?', a), to = q.get('SELECT * FROM people WHERE id = ?', b);
  for (const { line_id } of q.all('SELECT DISTINCT line_id FROM line_singers WHERE person_id = ?', a)) replaceOnLine(q, line_id, a, [b]);
  for (const { group_id } of q.all('SELECT DISTINCT group_id FROM group_members WHERE person_id = ?', a)) setMembers(q, group_id, q.all('SELECT person_id FROM group_members WHERE group_id = ? ORDER BY position', group_id).map((m) => (m.person_id === a ? b : m.person_id)));
  q.run('UPDATE people SET shown = ?, other_writer = ? WHERE id = ?', strictest(from.shown, to.shown), to.other_writer, b);
  q.run('UPDATE person_names SET person_id = ? WHERE person_id = ?', b, a);
  moveApart(q, 'people_apart', a, b);
  q.run('UPDATE old_addresses SET person_id = ? WHERE person_id = ?', b, a);
  q.run('DELETE FROM people WHERE id = ?', a);
  keepAddress(q, 'person', from.address, b);
}
export function setMembers(q, groupId, ids) {
  q.run('DELETE FROM group_members WHERE group_id = ?', groupId);
  [...new Set(ids)].forEach((id, i) => q.run('INSERT INTO group_members (group_id, position, person_id) VALUES (?, ?, ?)', groupId, i, id));
}
const sweepPeople = (q, ids) => { for (const id of new Set(ids)) q.run(`DELETE FROM people WHERE id = ?1 AND shown IS NULL AND other_writer = 0 AND NOT EXISTS (SELECT 1 FROM line_singers WHERE person_id = ?1) AND NOT EXISTS (SELECT 1 FROM group_members WHERE person_id = ?1)
  AND NOT EXISTS (SELECT 1 FROM person_names WHERE person_id = ?1) AND NOT EXISTS (SELECT 1 FROM old_addresses WHERE person_id = ?1) AND NOT EXISTS (SELECT 1 FROM performances WHERE instr(lower(credit), people.key) > 0)`, id); };

// Lines

const singersOf = (q, lineId) => q.all('SELECT person_id id FROM line_singers WHERE line_id = ? ORDER BY position', lineId).map((r) => r.id);
export function putSingers(q, lineId, ids) {
  const want = [...new Set(ids)], have = singersOf(q, lineId);
  if (want.join() === have.join()) return;
  q.run('DELETE FROM line_singers WHERE line_id = ?', lineId);
  want.forEach((id, i) => q.run('INSERT INTO line_singers (line_id, position, person_id) VALUES (?, ?, ?)', lineId, i, id));
}
// "A, B and C", the way it's typed.
export const setSingers = (q, lineId, text) => putSingers(q, lineId, splitSingers(text).map((n) => ensurePerson(q, n)));
export const replaceOnLine = (q, lineId, person, ids) => putSingers(q, lineId, singersOf(q, lineId).flatMap((id) => (id === person ? ids : [id])));
export const setTitle = (q, lineId, title) => q.run('UPDATE performances SET title_id = ? WHERE id = ?', ensureTitle(q, title), lineId);
export const setCredit = (q, lineId, credit) => q.run('UPDATE performances SET credit = ? WHERE id = ?', credit, lineId);
export function addLine(q, setlistId, position, r) {
  const id = Number(q.run('INSERT INTO performances (setlist_id, position, title_id, credit, comment, after_break) VALUES (?, ?, ?, ?, ?, ?)', setlistId, position, ensureTitle(q, r.song ?? ''), r.credit ?? '', r.comment ?? '', r.after_break ?? 0).lastInsertRowid);
  setSingers(q, id, r.singer ?? '');
  return id;
}

// Makes a setlist's lines match `rows`. Lines that are still there keep their IDs, so earlier changes to them can still be undone.
export function saveLines(q, setlistId, rows) {
  const old = q.all('SELECT id, title_id, singer, song, credit FROM sung WHERE setlist_id = ? ORDER BY position', setlistId), free = new Set(old), to = new Map();
  const oldPeople = q.all('SELECT DISTINCT person_id id FROM line_singers WHERE line_id IN (SELECT id FROM performances WHERE setlist_id = ?)', setlistId).map((r) => r.id);
  const same = (a, b) => a.toLowerCase() === b.toLowerCase(), tests = [
    (o, r) => o.song === r.song && same(o.singer, r.singer) && o.credit === r.credit, (o, r) => o.song === r.song && same(o.singer, r.singer), (o, r) => o.song && o.song === r.song,
    (o, r) => o.singer && same(o.singer, r.singer), (o, r, i) => old.indexOf(o) === i];
  for (const test of tests) rows.forEach((r, i) => { if (to.has(i)) return; for (const o of free) if (test(o, r, i)) { to.set(i, o); free.delete(o); return; } });
  for (const o of free) q.run('DELETE FROM performances WHERE id = ?', o.id);
  rows.forEach((r, i) => {
    const o = to.get(i);
    if (!o) { addLine(q, setlistId, i, r); return; }
    q.run('UPDATE performances SET position = ?, title_id = ?, credit = ?, comment = ?, after_break = ? WHERE id = ?', i, ensureTitle(q, r.song), r.credit ?? '', r.comment ?? '', r.after_break ?? 0, o.id);
    if (o.singer !== r.singer) setSingers(q, o.id, r.singer);
  });
  sweepTitles(q, old.map((o) => o.title_id).filter(Boolean)); sweepPeople(q, oldPeople);
}
export function deleteLines(q, setlistId) { saveLines(q, setlistId, []); }
// Anyone with one of these setlists open gets told it changed, instead of saving over it.
export const bump = (q, lineIds) => q.run('UPDATE setlists SET version = version + 1 WHERE id IN (SELECT setlist_id FROM performances WHERE id IN (SELECT value FROM json_each(?)))', JSON.stringify(lineIds));

// Undoing. Each change keeps the rows it touched, before and after: [{ t, id, was, now }].

const PARTS = {
  songs: ['id', (list) => `id IN (${list}) OR twin_of IN (${list})`], titles: ['id', (list) => `song_id IN (${list})`], song_words: ['id', (list) => `song_id IN (${list})`], videos: ['id', (list) => `song_id IN (${list})`, 'id, song_id'],
  suggestions: ['id', (list) => `song_id IN (${list})`, 'id, song_id'], song_families: ['id', (list) => `lead_song_id IN (${list})`, 'id, lead_song_id'], song_family_members: ['family_id, song_id', (list) => `song_id IN (${list})`], songs_apart: ['a, b', (list) => `a IN (${list}) OR b IN (${list})`], song_relations: ['a, b', (list) => `a IN (${list}) OR b IN (${list})`], old_addresses: ['kind, address', (list) => `song_id IN (${list})`],
};
const PEOPLE = {
  people: ['id', (list) => `id IN (${list})`], group_members: ['group_id, position', (list) => `person_id IN (${list})`], person_names: ['key', (list) => `person_id IN (${list})`], people_apart: ['a, b', (list) => `a IN (${list}) OR b IN (${list})`], old_addresses: ['kind, address', (list) => `person_id IN (${list})`],
};
const partsOf = (kind) => (kind === 'song' ? PARTS : PEOPLE);
function picture(q, kind, ids) {
  const list = ids.map(Number).join() || 'NULL', out = new Map();
  for (const [t, [pk, where, cols = '*']] of Object.entries(partsOf(kind))) for (const r of q.all(`SELECT ${cols} FROM ${t} WHERE ${where(list)}`)) { const id = pk.split(', ').map((c) => r[c]); out.set(JSON.stringify([t, id]), r); }
  return out;
}
const alike = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
// Runs `work` and returns the rows it changed among those songs or people. `work` can add an ID it made to `ids`.
export function watch(q, kind, ids, work) {
  const was = picture(q, kind, ids), result = work(ids), after = picture(q, kind, ids), kept = [];
  for (const k of new Set([...was.keys(), ...after.keys()])) if (!alike(was.get(k), after.get(k))) { const [t, id] = JSON.parse(k); kept.push({ t, id, was: was.get(k) ?? null, now: after.get(k) ?? null }); }
  return { result, kept };
}
const rowAt = (q, kind, { t, id }) => { const [pk, , cols = '*'] = partsOf(kind)[t]; return q.get(`SELECT ${cols} FROM ${t} WHERE ${pk.split(', ').map((c) => `${c} = ?`).join(' AND ')}`, ...id); };
function put(q, kind, k) {
  const { t, id, was, now } = k, [pk] = partsOf(kind)[t], keys = pk.split(', '), here = rowAt(q, kind, k);
  // Only the parts that change made, and only where they still say what it left them saying.
  const cols = Object.keys(was).filter((c) => !here || (now && was[c] !== now[c] && here[c] === now[c]));
  if (here) { if (cols.length) q.run(`UPDATE ${t} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE ${keys.map((c) => `${c} = ?`).join(' AND ')}`, ...cols.map((c) => was[c]), ...id); }
  else if (!now && !(t in { videos: 1, suggestions: 1, song_families: 1 })) q.run(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...cols.map((c) => was[c]));
}
// Puts things back where nobody has changed them since. `middle` runs once the old songs and people are there again.
export function revert(q, kind, kept, middle = () => {}) {
  const safe = (work) => { q.run('SAVEPOINT one'); try { work(); q.run('RELEASE one'); return true; } catch (e) { q.run('ROLLBACK TO one'); q.run('RELEASE one'); if (!/constraint/i.test(e.message)) throw e; return false; } };
  const todo = kept.filter((k) => k.was), extra = kept.filter((k) => !k.was);
  // New rows that hold an address or a pair step aside first, unless something else has come to rely on them.
  for (const k of extra) if (['old_addresses', 'songs_apart', 'song_relations', 'people_apart', 'person_names', 'song_family_members', 'group_members'].includes(k.t) && alike(rowAt(q, kind, k), k.now)) q.run(`DELETE FROM ${k.t} WHERE ${partsOf(kind)[k.t][0].split(', ').map((c) => `${c} = ?`).join(' AND ')}`, ...k.id);
  // An address can only be free once the song that has it now gives it back, so go round again for any that were blocked.
  let left = todo; for (let round = 0; left.length && round < 4; round++) left = left.filter((k) => !safe(() => put(q, kind, k)));
  middle();
  for (const k of extra) if (k.t === 'titles' && !linesUsing(q, k.id[0]) && alike(rowAt(q, kind, k), k.now) && !q.get('SELECT 1 FROM songs WHERE lead_id = ?', k.id[0])) q.run('DELETE FROM titles WHERE id = ?', k.id[0]);
  if (kind === 'song') settleSongs(q, [...new Set(kept.flatMap((k) => (k.t === 'songs' ? [k.id[0]] : k.t === 'titles' ? [k.was?.song_id, k.now?.song_id] : [])).filter(Boolean))]);
  else sweepPeople(q, extra.filter((k) => k.t === 'people').map((k) => k.id[0]));
}
// Makes sure each song still leads with one of its own titles, and goes by that title's address.
function settleSongs(q, ids) {
  for (const id of ids) {
    const s = q.get('SELECT * FROM songs WHERE id = ?', id);
    if (s) q.run("DELETE FROM old_addresses WHERE kind = 'song' AND address = ?", s.address);
    if (!s) { q.run('UPDATE titles SET song_id = NULL WHERE song_id = ? AND key = \'\'', id); continue; }
    const lead = q.get('SELECT * FROM titles WHERE id = ? AND song_id = ?', s.lead_id, id) ?? usualTitle(q, id, s.address) ?? q.get('SELECT t.* FROM titles t LEFT JOIN performances p ON p.title_id = t.id WHERE t.song_id = ? GROUP BY t.id ORDER BY count(p.id) DESC LIMIT 1', id);
    if (!lead) { q.run('DELETE FROM songs WHERE id = ?', id); continue; }
    if (lead.id !== s.lead_id) q.run('UPDATE songs SET lead_id = ? WHERE id = ?', lead.id, id);
    if (lead.key !== s.address) moveAddress(q, s, lead.key);
  }
}
// Leads with the spelling people use, once nobody uses the one that was leading.
export function freshLead(q, songId) {
  const s = q.get('SELECT * FROM songs WHERE id = ?', songId); if (!s || linesUsing(q, s.lead_id)) return;
  const other = usualTitle(q, songId, s.address, s.lead_id); if (other && linesUsing(q, other.id)) q.run('UPDATE songs SET lead_id = ? WHERE id = ?', other.id, songId);
}

export const stamp = now;
