// Used once, after migration 0028: brings back links to songs and singers whose names changed before addresses were kept,
// lets credits that use someone's old full name lead to them, and puts every credited writer on the list of people.
import { writerKey } from './authors.js';
import { isShort } from './guess.js';
import { keepAddress, nameKey, personFor, songByKey } from './store.js';
import { songKey } from './text.js';
import { enlist } from './writers.js';
import { isPerson, splitSingers } from './names.js';

export async function bringBack(db) {
  const made = db.tx((q) => {
    const renames = q.all('SELECT kind, old, new FROM renames WHERE undone = 0 ORDER BY id'), n = { songs: 0, singers: 0, credits: 0 };
    // Follows a name through every change since, to whatever it's called now.
    const follow = (kind, key, start, live) => {
      const next = new Map(renames.filter((r) => r.kind === kind).map((r) => [key(r.old), r.new])), seen = new Set();
      for (let at = start; !seen.has(key(at)); at = next.get(key(at))) { seen.add(key(at)); const found = live(at); if (found) return found; if (!next.has(key(at))) return null; }
      return null;
    };
    const kept = (kind, address) => q.get('SELECT 1 FROM old_addresses WHERE kind = ? AND address = ?', kind, address);
    for (const { old } of renames.filter((r) => r.kind === 'song')) {
      const key = songKey(old), song = key && !songByKey(q, key) && !kept('song', key) && follow('song', songKey, old, (t) => songByKey(q, songKey(t)));
      if (song) { keepAddress(q, 'song', key, song.id); n.songs++; }
    }
    const names = new Set(q.all('SELECT name FROM people').map((p) => writerKey(p.name)));
    for (const { old } of renames.filter((r) => r.kind === 'singer')) {
      const key = nameKey(old), who = !personFor(q, old) && !kept('person', key) && follow('singer', nameKey, old, (t) => (splitSingers(t).length === 1 ? personFor(q, t) : null));
      if (!who) continue;
      keepAddress(q, 'person', key, who.id); n.singers++;
      if (!isShort(old) && isPerson(old) && !/["“”?]/.test(old) && !names.has(writerKey(old)) && !q.get('SELECT 1 FROM person_names WHERE key = ?', writerKey(old))) { q.run('INSERT INTO person_names (key, name, person_id) VALUES (?, ?, ?)', writerKey(old), old.trim(), who.id); n.credits++; }
    }
    return n;
  });
  const before = db.read((q) => q.get('SELECT count(*) n FROM people').n), read = async (sql) => (await db.prepare(sql).all()).results.map((r) => r.text);
  await enlist(db, await read("SELECT DISTINCT credit text FROM performances WHERE credit <> ''"), await read("SELECT writers text FROM songs WHERE writers <> ''"));
  return { ...made, writers: db.read((q) => q.get('SELECT count(*) n FROM people').n) - before };
}
