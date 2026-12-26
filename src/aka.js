// Other names a song goes by, such as its first line, whether or not a setlist has ever used them.
import { byTitle } from '../public/setlist-text.js';
import { knownTitle, mainKey, otherNames } from './links.js';
import { ensureTitle, linesUsing, mergeSongs, songByKey, songFor } from './store.js';
import { songKey } from './text.js';

const all = async (stmt) => (await stmt.all()).results;
const onLists = (q, song) => q.all('SELECT id FROM titles WHERE song_id = ?', song.id).some((t) => linesUsing(q, t.id));

// Says 'added', or why not: 'missing' (no such song or an empty name), 'already', or 'taken' when the name has a song of its own.
export async function addName(db, song, name) {
  if (!songKey(name) || !(await knownTitle(db, await mainKey(db, songKey(song))))) return 'missing';
  return db.tx((q) => {
    const s = songFor(q, song), there = songByKey(q, songKey(name));
    if (there?.id === s.id) return 'already';
    if (there && (onLists(q, there) || there.twin_of || q.get('SELECT 1 FROM songs WHERE twin_of = ?', there.id) || q.get('SELECT 1 FROM titles WHERE song_id = ? AND key <> ?', there.id, there.address))) return 'taken';
    // A song nobody has on a list any more gives up its name.
    if (there) mergeSongs(q, there.id, s.id); else ensureTitle(q, name, s.id);
    return 'added';
  });
}
// Names no setlist uses, for one song or for all of them.
export const extraNames = async (db, main = null) => (await otherNames(db)).filter((n) => !n.times && (!main || n.main_key === main)).sort((a, b) => byTitle(a.title, b.title));
export async function openNames(db) {
  const out = [];
  for (const x of await all(db.prepare('SELECT * FROM name_ideas WHERE answer IS NULL ORDER BY song, id'))) {
    const key = await mainKey(db, songKey(x.song)), title = await knownTitle(db, key);
    // Skips any that have been settled some other way since.
    if (title && !(await db.read((q) => { const s = songByKey(q, songKey(x.name)); return s && (s.address !== songKey(x.name) || onLists(q, s) || q.get('SELECT 1 FROM titles WHERE song_id = ? AND key <> ?', s.id, s.address)); }))) out.push({ ...x, key, title });
  }
  return out.sort((a, b) => byTitle(a.title, b.title));
}
