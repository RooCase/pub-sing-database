// Links songs to recordings of them. Titles look like "Whitby Fisherman, by Bill Sables, sung by Nat".
import { splitSingers } from '../public/setlist-text.js';
import { songKey } from './text.js';
import { songGap, songShape } from './tidy.js';

const all = async (stmt) => (await stmt.all()).results;
export const videoUrl = (id) => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
// The title as posted, without the "MOD" some file names left behind.
export const tidyTitle = (t) => t.replace(/\.MOD$/i, '').replace(/\s+/g, ' ').replace(/\s*-\s*(?=(sung|led) by)/i, ', ').trim();
// The song and the singers in a video's title.
export function readTitle(text) {
  const t = tidyTitle(text), m = t.match(/^(.*?)[\s,–-]*\b(?:sung|led) by (.*?)(?:,| - |\. |$)/i), song = (m ? m[1] : t).replace(/[\s,–-]+$/, '');
  const short = song.split(/\s*-?\s*\bby |\s-\s?tune |\s-\s?traditional|,? song by |\s*\(/i)[0].replace(/[\s,–-]+$/, '');
  return { songs: [...new Set([song, short])].filter(Boolean), singers: m ? splitSingers(m[2].replace(/\.$/, '')) : [] };
}
// "Steven L" could be Steven J Levine. "Bonnie Jean" could be Bonnie-Jean MacKay.
export function couldBe(short, full) {
  const parts = (t) => t.toLowerCase().replace(/\./g, '').split(/[\s-]+/).filter(Boolean), [a, b] = [parts(short), parts(full)];
  return a.length > 0 && a[0] === b[0] && a.slice(1).every((x) => b.slice(1).some((y) => (x.length === 1 ? y.startsWith(x) : y === x)));
}
// Finds the song for a video. It's sure when the title matches and someone by that name is on record singing it.
export async function guesser(db) {
  const rows = await all(db.prepare('SELECT song_key, song, singer FROM sung WHERE song_key <> \'\'')), mains = new Map((await all(db.prepare('SELECT DISTINCT t.key, s.address FROM titles t JOIN songs s ON s.id = t.song_id'))).map((r) => [r.key, r.address])), singers = new Map(), shapes = new Map();
  for (const r of rows) { if (!singers.has(r.song_key)) singers.set(r.song_key, new Set()); for (const n of splitSingers(r.singer)) singers.get(r.song_key).add(n); if (!shapes.has(r.song)) shapes.set(r.song, { shape: songShape(r.song), key: r.song_key }); }
  return (title) => {
    const { songs, singers: who } = readTitle(title), sang = (key) => who.length > 0 && who.every((w) => [...singers.get(key)].some((n) => couldBe(w, n)));
    for (const s of songs) for (const k of [songKey(s), `${songKey(s)}-shanty`, `${songKey(s)}-boat-song`]) { const key = mains.get(k) ?? k; if (singers.has(key)) return { key, sure: sang(key) }; }
    let best = null;
    for (const s of songs) { const shape = songShape(s); for (const { shape: other, key } of shapes.values()) { const gap = songGap(shape, other); if (gap !== null) { const score = gap - (sang(key) ? 1 : 0); if (!best || score < best.score) best = { key, score }; } } }
    return best ? { key: best.key, sure: false } : { key: '', sure: false };
  };
}
export async function addVideos(db, list, channel) {
  const guess = await guesser(db), had = new Set((await all(db.prepare('SELECT id FROM videos'))).map((r) => r.id)), fresh = list.filter((v) => /^[\w-]{11}$/.test(v.id) && v.title && !had.has(v.id));
  if (fresh.length) await db.batch(fresh.map((v) => { const g = guess(v.title); return db.prepare('INSERT INTO videos (id, title, channel, song_id, sure, posted) VALUES (?, ?, ?, (SELECT id FROM songs WHERE address = ?), ?, ?)').bind(v.id, v.title.slice(0, 300), channel, g.key, g.sure ? 1 : 0, v.posted ?? ''); }));
  // Known videos keep their answers and only gain a date.
  const dated = list.filter((v) => had.has(v.id) && /^\d{4}-\d\d-\d\d$/.test(v.posted ?? '')); if (dated.length) await db.batch(dated.map((v) => db.prepare('UPDATE videos SET posted = ?2 WHERE id = ?1').bind(v.id, v.posted)));
  return fresh.length;
}
export const videosPublic = async (db) => (await db.prepare("SELECT value FROM settings WHERE key = 'videos_public'").first())?.value === 'on';
export const setVideosPublic = (db, on) => db.prepare("INSERT INTO settings (key, value) VALUES ('videos_public', ?1) ON CONFLICT (key) DO UPDATE SET value = ?1").bind(on ? 'on' : 'off').run();
export const videosFor = (db, key) => all(db.prepare("SELECT id, title, posted FROM videos WHERE answer = 'yes' AND song_id = (SELECT id FROM songs WHERE address = ?) ORDER BY title").bind(key));
export const videoList = (db) => all(db.prepare("SELECT v.*, coalesce(s.address, '') key FROM videos v LEFT JOIN songs s ON s.id = v.song_id ORDER BY v.title"));
export const answerVideo = (db, id, answer, key, who) => db.prepare('UPDATE videos SET answer = ?2, song_id = CASE WHEN ?3 = \'\' THEN song_id ELSE (SELECT id FROM songs WHERE address = ?3) END, who = ?4, at = ?5 WHERE id = ?1').bind(id, answer, key, who, new Date().toISOString()).run();
