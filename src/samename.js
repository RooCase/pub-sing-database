// Two people with one name. Each goes by the name with something in brackets, like "Dan Baker (Duluth)", and has their own page and choices.
import { isPerson, splitSingers } from './names.js';
import { bump, ensurePerson, nameKey, personFor, replaceOnLine, setApart } from './store.js';

const all = async (stmt) => (await stmt.all()).results;
const bare = (name) => name.replace(/\s*\([^)]*\)\s*$/, '');

// Everyone who shares a name, and every night any of them sang: [{ id, date, venue, slug, status, person, songs, others }].
export async function namesakes(db, name) {
  const base = bare(name), people = (await all(db.prepare('SELECT id, name FROM people WHERE id IN (SELECT person_id FROM line_singers) ORDER BY name'))).filter((p) => nameKey(bare(p.name)) === nameKey(base));
  const rows = await all(db.prepare(`SELECT l.id, l.date, l.status, s.slug, s.venue, x.person_id person, p.song, p.singer FROM line_singers x JOIN sung p ON p.id = x.line_id JOIN setlists l ON l.id = p.setlist_id JOIN sings s ON s.id = l.sing_id
    WHERE x.person_id IN (SELECT value FROM json_each(?)) ORDER BY l.date DESC, p.position`).bind(JSON.stringify(people.map((p) => p.id)))), nights = new Map();
  for (const r of rows) {
    const k = `${r.id}-${r.person}`; if (!nights.has(k)) nights.set(k, { ...r, songs: [], others: new Set() });
    nights.get(k).songs.push(r.song); for (const n of splitSingers(r.singer)) if (nameKey(bare(n)) !== nameKey(base)) nights.get(k).others.add(n);
  }
  return { base, people, nights: [...nights.values()].map((n) => ({ ...n, others: [...n.others] })) };
}

// Moves one person's songs on some nights to someone else. Returns the nights that changed, or 'name' when the other name won't do.
export function moveNights(db, from, to, setlists) {
  if (!to || splitSingers(to).length !== 1 || !isPerson(to) || nameKey(to) === nameKey(from)) return 'name';
  return db.tx((q) => {
    const a = personFor(q, from), had = personFor(q, to); if (!a) return 'name';
    const lines = q.all('SELECT p.id, p.setlist_id FROM performances p JOIN line_singers x ON x.line_id = p.id WHERE x.person_id = ? AND p.setlist_id IN (SELECT value FROM json_each(?))', a.id, JSON.stringify(setlists));
    if (!lines.length) return [];
    const b = ensurePerson(q, to);
    // Someone who asked not to be named in full stays that way under the new name too.
    if (!had?.shown && !(had && q.get('SELECT 1 FROM line_singers WHERE person_id = ?', had.id))) q.run('UPDATE people SET shown = ? WHERE id = ?', a.shown, b);
    for (const l of lines) replaceOnLine(q, l.id, a.id, [b]);
    setApart(q, 'singer', a.id, b); bump(q, lines.map((l) => l.id));
    return [...new Set(lines.map((l) => l.setlist_id))];
  });
}
