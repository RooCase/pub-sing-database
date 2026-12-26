// Songlists sent in by anyone, and the nights the site is still missing.
import { parseSetlist } from '../public/setlist-text.js';
import { knownSingers, nthMonday, readPost } from './import.js';

const all = async (stmt) => (await stmt.all()).results;
export const MAX_WAITING = 200, MAX_TEXT = 20_000;
// When each sing's lists stop being complete. The two hand-kept records end on November 18, 2024.
const SINCE = { 'west-end': '2025-10-01' }, RECORD_ENDS = '2024-11-19';

// Rows from a pasted list, in either order. `unread` holds lines that didn't look like songs.
export function readList(text, singers) {
  const post = readPost(text, knownSingers(singers, [])), plain = parseSetlist(text), rows = post?.build(post.looksSwapped) ?? [];
  return rows.length >= plain.rows.length && rows.length ? { rows, intro: post.intro ?? '' } : { rows: plain.rows, intro: '' };
}

export async function send(db, { sing, date, text, note, who }) {
  if ((await waitingCount(db)) >= MAX_WAITING) return 'full';
  if (!(await db.prepare("SELECT 1 FROM submissions WHERE status = 'open' AND sing_id = ? AND date = ? AND text = ?").bind(sing.id, date, text).first())) {
    await db.prepare('INSERT INTO submissions (sing_id, date, text, note, who, at) VALUES (?, ?, ?, ?, ?, ?)').bind(sing.id, date, text, note, who, new Date().toISOString()).run();
  }
  return 'ok';
}
export const waitingCount = async (db) => (await db.prepare("SELECT count(*) n FROM submissions WHERE status = 'open'").first()).n;
export const waitingLists = (db, status = 'open') => all(db.prepare(`SELECT m.*, s.slug, s.name, s.venue, l.id list, l.status list_status FROM submissions m JOIN sings s ON s.id = m.sing_id
  LEFT JOIN setlists l ON l.sing_id = m.sing_id AND l.date = m.date WHERE m.status = ? ORDER BY m.id DESC LIMIT 100`).bind(status));
export const settleList = (db, id, status) => db.prepare('UPDATE submissions SET status = ? WHERE id = ?').bind(status, id).run();

// Every night since the records end that has no setlist, newest first. Drafts count as found.
export async function missingNights(db, today) {
  const sings = (await all(db.prepare('SELECT * FROM sings'))), odd = await all(db.prepare('SELECT * FROM odd_nights')), out = [];
  const have = new Set((await all(db.prepare('SELECT s.venue, l.date FROM setlists l JOIN sings s ON s.id = l.sing_id WHERE l.date >= ?').bind(RECORD_ENDS))).map((l) => `${l.venue}|${l.date}`));
  const sent = new Set((await all(db.prepare("SELECT sing_id, date FROM submissions WHERE status = 'open'"))).map((m) => `${m.sing_id}|${m.date}`));
  const add = (s, date, label = '') => { if (date < today && !have.has(`${s.venue}|${date}`)) out.push({ slug: s.slug, name: s.name, venue: s.venue, date, label, sent: sent.has(`${s.id}|${date}`) }); };
  for (let t = Date.parse(RECORD_ENDS); t < Date.parse(today); t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10), nth = nthMonday(date);
    const s = nth && sings.find((x) => !x.past && x.nth_monday === nth);
    // The outdoor sing skips December, when its Monday lands on the holidays.
    if (!s || date < (SINCE[s.slug] ?? RECORD_ENDS) || (s.slug === 'wabun' && date.slice(5, 7) === '12') || odd.some((o) => !o.extra && o.slug === s.slug && o.date === date)) continue;
    add(s, date);
  }
  for (const o of odd) if (o.extra) { const s = sings.find((x) => x.slug === o.slug); if (s) add(s, o.date, o.label); }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
