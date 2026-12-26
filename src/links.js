// Ties together all the names for a song, and different songs from one family. Nothing on a setlist is renamed.
import { byTitle } from '../public/setlist-text.js';
import { ensureTitle, linesUsing, mergeSongs, revert, setLead, songByKey, songFor, stamp, sweepTitles, usualTitle, watch } from './store.js';
import { songKey } from './text.js';

const all = async (stmt) => (await stmt.all()).results;
// The address of the song a title belongs to, or the title's own key when it isn't one we have.
export const mainKey = async (db, key) => (await db.prepare('SELECT s.address FROM titles t JOIN songs s ON s.id = t.song_id WHERE t.key = ? LIMIT 1').bind(key).first())?.address ?? key;
// Where a song's old address leads now.
export const movedSong = async (db, address) => (await db.prepare("SELECT s.address FROM old_addresses o JOIN songs s ON s.id = o.song_id WHERE o.kind = 'song' AND o.address = ?").bind(address).first())?.address;
const songOnLists = (q, id) => Boolean(q.get('SELECT 1 FROM performances p JOIN titles t ON t.id = p.title_id WHERE t.song_id = ? LIMIT 1', id));
// The title as it's usually written, or null when no setlist has that song.
export const knownTitle = async (db, text) => titleOf(db, songKey(text));
function known(q, key) {
  const s = songByKey(q, key); if (!s) return null;
  if (key === s.address) return songOnLists(q, s.id) || q.get('SELECT 1 FROM titles WHERE song_id = ? AND key <> ?', s.id, key) ? q.get('SELECT title FROM titles WHERE id = ?', s.lead_id).title : null;
  const t = usualTitle(q, s.id, key); return linesUsing(q, t.id) ? t.title : null;
}
const titleOf = (db, key) => db.read((q) => known(q, key));

// Every name for a song besides its lead title: { song_key, title, main_key, main, times }, one for each, with the spelling used most.
export async function otherNames(db) {
  const seen = new Set();
  return (await all(db.prepare(`SELECT t.key song_key, t.title, s.address main_key, m.title main, count(p.id) times FROM titles t JOIN songs s ON s.id = t.song_id JOIN titles m ON m.id = s.lead_id
    LEFT JOIN performances p ON p.title_id = t.id WHERE t.key <> s.address GROUP BY t.id ORDER BY times DESC, t.id`))).filter((r) => !seen.has(r.song_key) && seen.add(r.song_key));
}

// Joins two names. The one sung more leads, unless `lead` says which. Returns false when they're already one, or one isn't on any setlist.
export const joinNames = async (db, a, b, lead = '') => db.tx((q) => join(q, a, b, lead));
const timesSung = (q, id) => q.get('SELECT count(*) n FROM performances p JOIN titles t ON t.id = p.title_id WHERE t.song_id = ?', id).n;
function join(q, a, b, lead) {
  if (!known(q, songKey(a)) || !known(q, songKey(b))) return false;
  let [main, other] = [songFor(q, a), songFor(q, b)];
  if (main.id === other.id) return false;
  if (timesSung(q, other.id) > timesSung(q, main.id)) [main, other] = [other, main];
  // Kept under both addresses, so unlinking either one gives each song back what it had.
  const { kept } = watch(q, 'song', [main.id, other.id], () => { mergeSongs(q, other.id, main.id); if (lead) putFirst(q, songKey(lead)); });
  for (const key of [other.address, main.address]) q.run('INSERT INTO joins (key, kept, at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET kept = ?2, at = ?3', key, JSON.stringify(kept), stamp());
  return true;
}
// Makes one of a song's names the lead title. Returns false when it already is.
export const leadName = async (db, key) => db.tx((q) => putFirst(q, key));
function putFirst(q, key) {
  const s = songByKey(q, key);
  if (!s || s.address === key) return false;
  setLead(q, s.id, usualTitle(q, s.id, key).id);
  return true;
}
// Puts any title in the lead, even one no setlist uses, and keeps the old lead as another name. Returns false when there's nothing to change.
export const leadWith = async (db, song, title) => db.tx((q) => putAnyFirst(q, song, title));
export function putAnyFirst(q, song, title) {
  const key = songKey(title), s = songFor(q, song), there = songByKey(q, key);
  // A title that two different songs share can't stand for one of them.
  if (!key || !s || !known(q, s.address) || (there && q.get('SELECT 1 FROM songs WHERE twin_of = ?', there.id))) return false;
  if (key === s.address) {
    if (linesUsing(q, s.lead_id) || q.get('SELECT title FROM titles WHERE id = ?', s.lead_id).title === title) return false;
    const was = s.lead_id; setLead(q, s.id, ensureTitle(q, title)); sweepTitles(q, [was]);
    return true;
  }
  if (there?.id === s.id) return putFirst(q, key);
  if (there && known(q, key)) return join(q, song, title, title);
  // It's already another name for some other song.
  if (there && (there.address !== key || there.twin_of)) return false;
  if (there) mergeSongs(q, there.id, s.id);
  setLead(q, s.id, ensureTitle(q, title, s.id));
  return true;
}
// Takes a name off a song. If setlists use it, it becomes a song of its own again, with whatever it had before they were joined.
export const splitName = async (db, key) => db.tx((q) => {
  const s = songByKey(q, key); if (!s || s.address === key) return;
  const before = q.get('SELECT kept FROM joins WHERE key = ?', key), mine = q.all('SELECT id FROM titles WHERE key = ?', key).map((t) => t.id);
  if (before) {
    const kept = JSON.parse(before.kept), moved = new Set(kept.filter((k) => k.t === 'titles').map((k) => k.id[0]));
    // When the other song's title has taken the lead since, it steps back first, so each song can have its own address again.
    if (moved.has(s.lead_id) && !moved.has(mine[0])) setLead(q, s.id, usualTitle(q, s.id, key).id);
    if (kept.some((k) => k.t === 'songs' && !k.now && k.was.address)) revert(q, 'song', kept);
    // Each one leads with the same spelling it had before.
    for (const { t, was } of kept) if (t === 'songs' && was && q.get('SELECT 1 FROM songs s JOIN titles t ON t.id = ? AND t.song_id = s.id AND t.key = s.address WHERE s.id = ?', was.lead_id, was.id)) q.run('UPDATE songs SET lead_id = ? WHERE id = ?', was.lead_id, was.id);
    q.run('DELETE FROM joins WHERE kept = ?', before.kept);
    const now = songByKey(q, key), others = q.get('SELECT 1 FROM titles WHERE song_id = ? AND key <> ?', now.id, key);
    if (now.address === key && !others) return;
  }
  const from = songByKey(q, key), ids = q.all('SELECT id FROM titles WHERE key = ?', key).map((t) => t.id);
  if (from.address === key) return;
  if (!ids.some((id) => linesUsing(q, id))) { for (const id of ids) q.run('DELETE FROM titles WHERE id = ?', id); return; }
  q.run("DELETE FROM old_addresses WHERE kind = 'song' AND address = ?", key);
  const made = Number(q.run('INSERT INTO songs (address) VALUES (?)', key).lastInsertRowid);
  q.run('UPDATE titles SET song_id = ? WHERE key = ?', made, key);
  q.run('UPDATE songs SET lead_id = ? WHERE id = ?', usualTitle(q, made, key).id, made);
});

const addMembers = (q, name, titles) => {
  const songs = titles.filter((t) => known(q, songKey(t))).map((t) => songFor(q, t));
  if (!name || !songs.length) return 0;
  q.run('INSERT INTO song_families (name) VALUES (?) ON CONFLICT (name) DO NOTHING', name);
  const { id } = q.get('SELECT id FROM song_families WHERE name = ?', name);
  for (const s of songs) q.run('INSERT OR IGNORE INTO song_family_members (family_id, song_id) VALUES (?, ?)', id, s.id);
  return songs.length;
};
export const addToFamily = async (db, name, titles) => db.tx((q) => addMembers(q, name, titles));
// Links two songs that aren't the same. `lead` is the main song's title, or '' when neither is.
// Without a family name, they join the one the main song already leads, or start one named after it.
// `how` is one of RELATIONS, and `lead` is then also the song that came first.
export const RELATIONS = ['parody', 'tune', 'answer', 'story', 'other'];
export const relate = async (db, a, b, lead = '', family = '', how = '') => db.tx((q) => {
  const main = lead ? songFor(q, lead) : null, led = main && !family ? q.get('SELECT name FROM song_families WHERE lead_song_id = ? ORDER BY id LIMIT 1', main.id)?.name : '', name = family || led || (lead && known(q, songKey(lead))) || a;
  if (!addMembers(q, name, [a, b])) return '';
  const [x, y] = [songFor(q, a).id, songFor(q, b).id];
  if (RELATIONS.includes(how) && x !== y) q.run('INSERT INTO song_relations (a, b, kind, first) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (a, b) DO UPDATE SET kind = ?3, first = ?4', Math.min(x, y), Math.max(x, y), how, main?.id ?? null);
  // A family that already has a main song outside this pair keeps it.
  if (main) q.run('UPDATE song_families SET lead_song_id = ?1 WHERE name = ?2 AND (lead_song_id IS NULL OR lead_song_id IN (?3, ?4))', main.id, name, songFor(q, a)?.id ?? 0, songFor(q, b)?.id ?? 0);
  return name;
});
export const leadFamily = async (db, id, key) => db.tx((q) => q.run('UPDATE song_families SET lead_song_id = ?2 WHERE id = ?1 AND EXISTS (SELECT 1 FROM song_family_members WHERE family_id = ?1 AND song_id = ?2)', id, songByKey(q, key)?.id ?? 0));
export const leaveFamily = async (db, familyId, key) => db.tx((q) => {
  const id = songByKey(q, key)?.id ?? 0;
  q.run('DELETE FROM song_relations WHERE (a = ?1 AND b IN (SELECT song_id FROM song_family_members WHERE family_id = ?2)) OR (b = ?1 AND a IN (SELECT song_id FROM song_family_members WHERE family_id = ?2))', id, familyId);
  q.run('DELETE FROM song_family_members WHERE family_id = ? AND song_id = ?', familyId, id);
  q.run('UPDATE song_families SET lead_song_id = NULL WHERE id = ? AND lead_song_id = ?', familyId, id);
  // One song on its own isn't a family.
  q.run('DELETE FROM song_families WHERE id = ?1 AND (SELECT count(*) FROM song_family_members WHERE family_id = ?1) < 2', familyId);
});

// The families a song belongs to, with how often each relative has been sung on published nights.
export async function relatives(db, key) {
  const rows = await all(db.prepare(`SELECT f.id, f.name, f.lead_song_id = me.id leads_it, s.id = f.lead_song_id leads, s.address song_key, t.title, r.kind how, CASE r.first WHEN me.id THEN 'this' WHEN s.id THEN 'that' ELSE '' END came_first,
      (SELECT count(*) FROM performances p JOIN titles x ON x.id = p.title_id JOIN setlists l ON l.id = p.setlist_id WHERE x.song_id = s.id AND l.status = 'published') times
    FROM songs me JOIN song_family_members mine ON mine.song_id = me.id JOIN song_families f ON f.id = mine.family_id JOIN song_family_members m ON m.family_id = f.id AND m.song_id <> me.id
    JOIN songs s ON s.id = m.song_id JOIN titles t ON t.id = s.lead_id LEFT JOIN song_relations r ON r.a = min(me.id, s.id) AND r.b = max(me.id, s.id) WHERE me.address = ? ORDER BY f.name, leads DESC, times DESC`).bind(key));
  const families = new Map();
  for (const r of rows) if (r.times) { if (!families.has(r.id)) families.set(r.id, { name: r.name, leads: Boolean(r.leads_it), songs: [] }); families.get(r.id).songs.push({ ...r, leads: Boolean(r.leads) }); }
  return [...families.values()];
}

export const openIdeas = (db) => all(db.prepare('SELECT * FROM link_ideas WHERE answer IS NULL ORDER BY id'));
// Everything already linked, for the list where it can be taken apart.
export async function linked(db) {
  const names = await otherNames(db), families = new Map();
  for (const r of await all(db.prepare('SELECT f.id, f.name, f.lead_song_id = s.id leads, s.address song_key, t.title FROM song_families f JOIN song_family_members m ON m.family_id = f.id JOIN songs s ON s.id = m.song_id JOIN titles t ON t.id = s.lead_id'))) {
    if (!families.has(r.id)) families.set(r.id, { id: r.id, name: r.name, songs: [] });
    families.get(r.id).songs.push(r);
  }
  names.sort((a, b) => byTitle(a.main, b.main) || byTitle(a.title, b.title));
  for (const f of families.values()) f.songs.sort((a, b) => (b.leads ?? 0) - (a.leads ?? 0) || byTitle(a.title, b.title));
  return { names, families: [...families.values()].sort((a, b) => byTitle(a.name, b.name)) };
}
