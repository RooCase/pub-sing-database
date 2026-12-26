// Different songs that share a title. Each is stored under the title with its writer in brackets, like "Sailor's Prayer (Tom Lewis)",
// so everything else treats them as separate songs. The bare title stays for nights that don't say which one it was.
import { distance } from './tidy.js';
import { isPerson, splitSingers } from './names.js';
import { ensureTitle, setApart, setCredit, setTitle, songByKey } from './store.js';
import { songKey } from './text.js';

const all = async (stmt) => (await stmt.all()).results;
export const titleWith = (base, writer) => `${base} (${writer})`;
// "MacDonald", "Macdonald" and "Mc Donald" come out alike.
const wordsOf = (text) => text.normalize('NFKD').replace(/[\u0300-\u036f'’.]/g, '').toLowerCase().replace(/\bma?c\s*(?=\p{L}{3})/gu, 'mc').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const near = (a, b) => a === b || (Math.min(a.length, b.length) > 4 && distance(a, b, 1) <= 1);
const names = (credit, writer) => { const last = wordsOf(writer).at(-1); return Boolean(last) && wordsOf(credit).some((w) => near(w, last)); };
// The credit is that writer's name and nothing more, however it's spelled.
const only = (credit, writer) => { const c = wordsOf(credit), w = wordsOf(writer); return c.length > 0 && c.length <= w.length && names(c.at(-1), writer) && (c.length === 1 || c[0][0] === w[0][0]); };

export async function twinBook(db) {
  const bases = new Map(), songs = new Map();
  for (const r of await all(db.prepare('SELECT s.address song_key, t.title, s.twin_writer writer, b.address base_key, u.title base FROM songs s JOIN titles t ON t.id = s.lead_id JOIN songs b ON b.id = s.twin_of JOIN titles u ON u.id = b.lead_id ORDER BY t.title'))) {
    songs.set(r.song_key, r);
    if (!bases.has(r.base_key)) bases.set(r.base_key, { key: r.base_key, title: r.base, songs: [] });
    bases.get(r.base_key).songs.push(r);
  }
  // Which of the songs a credit points to, or undefined when it could be more than one or none.
  const byCredit = (base, credit) => { const hits = credit ? base.songs.filter((s) => names(credit, s.writer)) : []; return hits.length === 1 ? hits[0] : undefined; };
  return {
    bases, songs, byCredit,
    // Settles one line: a bare title whose credit names a writer gets the full title, and a full title gets its writer as the credit.
    settle(row) {
      const base = bases.get(songKey(row.song)), song = songs.get(songKey(row.song)) ?? (base && byCredit(base, row.credit));
      if (!song) return row;
      const other = bases.get(song.base_key).songs.some((s) => s !== song && only(row.credit, s.writer));
      return { ...row, song: song.title, credit: !row.credit || other || only(row.credit, song.writer) ? song.writer : row.credit };
    },
  };
}

// Splits a title, or adds another song to one that's already split. Returns how many writers were new, or 'unknown'.
export async function splitTitle(db, base, writers) {
  const key = songKey(base), had = (await twinBook(db)).bases.get(key)?.songs ?? [], keys = new Set(had.map((s) => s.song_key));
  const fresh = writers.filter(Boolean).map((writer) => ({ writer, title: titleWith(base, writer), song_key: songKey(titleWith(base, writer)) })).filter((s) => !keys.has(s.song_key) && keys.add(s.song_key));
  if (!key || keys.size < 2) return 'unknown';
  const done = db.tx((q) => {
    const songOf = (title) => q.get('SELECT song_id id FROM titles WHERE id = ?', ensureTitle(q, title)).id;
    // The title has to lead a song of its own, not be another name for one or already belong to a split.
    const there = songByKey(q, key); if (there && (there.address !== key || there.twin_of)) return false;
    const bare = songOf(base), songs = [bare, ...had.map((x) => songOf(x.title))];
    for (const x of fresh) { const id = songOf(x.title); q.run('UPDATE songs SET twin_of = ?, twin_writer = ? WHERE id = ?', bare, x.writer, id); songs.push(id); }
    // They're different songs, so they're never offered as a match.
    songs.forEach((a, i) => { for (const b of songs.slice(i + 1)) setApart(q, 'song', a, b); });
    return true;
  });
  return done ? fresh.length : 'unknown';
}

// Every night the title was sung, with our best guess where it doesn't say which song it was.
export async function twinNights(db, key) {
  const base = (await twinBook(db)).bases.get(key), keys = [key, ...(base?.songs ?? []).map((s) => s.song_key)];
  const rows = await all(db.prepare(`SELECT p.id, p.setlist_id, p.singer, p.song, p.song_key, p.credit, p.comment, l.date, l.status, s.slug, s.venue FROM sung p
    JOIN setlists l ON l.id = p.setlist_id JOIN sings s ON s.id = l.sing_id WHERE p.song_key IN (SELECT value FROM json_each(?)) ORDER BY l.date DESC, p.position`).bind(JSON.stringify(keys)));
  const sung = new Map(), people = (r) => splitSingers(r.singer).filter(isPerson);
  for (const r of rows) if (r.song_key !== key) for (const n of people(r)) { const m = sung.get(n) ?? new Map(); m.set(r.song_key, (m.get(r.song_key) ?? 0) + 1); sung.set(n, m); }
  for (const r of rows) if (r.song_key === key) {
    const tells = people(r).map((name) => ({ name, songs: [...sung.get(name) ?? []] })).filter((x) => x.songs.length);
    // Only when everyone singing has always sung the same one.
    const picks = new Set(tells.flatMap((x) => x.songs.map(([k]) => k)));
    if (picks.size === 1) { const [k] = picks, x = tells[0], n = x.songs[0][1]; r.guess = k; const by = base.songs.find((s) => s.song_key === k).writer; r.why = n === 1 ? `${x.name} sang ${by}’s on another night.` : `${x.name} has sung it on ${n} other nights, always ${by}’s.`; }
    else if (picks.size > 1) r.why = tells.length === 1 ? `${tells[0].name} has sung more than one of these.` : 'These singers usually sing different ones.';
  }
  return { base, rows };
}

// Puts one line under a song, or back under the bare title when `to` is empty.
export function moveLine(q, row, base, to) {
  const song = to && base.songs.find((s) => s.song_key === to), was = base.songs.find((s) => s.song_key === row.song_key);
  const credit = song ? (!row.credit || base.songs.some((s) => only(row.credit, s.writer)) ? song.writer : row.credit) : was && only(row.credit, was.writer) ? '' : row.credit;
  setTitle(q, row.id, song ? song.title : base.title); setCredit(q, row.id, credit);
  q.run('UPDATE setlists SET version = version + 1 WHERE id = ?', row.setlist_id);
}
