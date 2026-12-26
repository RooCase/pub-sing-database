// Fixes that visitors suggest and songherders approve, edit or dismiss.
import { bump, setCredit, setSingers, setTitle } from './store.js';
import { songKey } from './text.js';
import { splitSingers, isPerson } from './names.js';
import { rename, undo, singerBook } from './tidy.js';

const all = async (stmt) => (await stmt.all()).results;
export const MAX_OPEN = 500;
export const FIELDS = { song: 'Song title', singer: 'Who sang it', credit: 'Who wrote it', other: 'Something else' };
export const oneLine = (x, max) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// `row` is the line or song it's about. Returns 'full' when too many are waiting.
export async function suggest(db, { setlistId = null, position = null, field, row = {}, wanted, note = '', who = '' }) {
  const open = await db.prepare("SELECT count(*) n FROM suggestions WHERE status = 'open'").first();
  if (open.n >= MAX_OPEN) return 'full';
  const twin = await db.prepare(`SELECT id FROM suggestions WHERE status = 'open' AND setlist_id IS ? AND position IS ? AND field = ? AND song_id IS ? AND wanted = ?`)
    .bind(setlistId, position, field, row.song_id ?? null, wanted).first();
  if (!twin) await db.prepare('INSERT INTO suggestions (setlist_id, position, field, song_id, song, singer, credit, wanted, note, who, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(setlistId, position, field, row.song_id ?? null, row.song ?? '', row.singer ?? '', row.credit ?? '', wanted, note, who, new Date().toISOString()).run();
  return 'ok';
}

export const openCount = async (db) => (await db.prepare("SELECT count(*) n FROM suggestions WHERE status = 'open'").first()).n;
export const listSuggestions = (db, where) => all(db.prepare(`SELECT g.*, coalesce((SELECT address FROM songs WHERE id = g.song_id), '') song_key, l.title, l.date, l.status list_status, s.slug, s.venue FROM suggestions g
  LEFT JOIN setlists l ON l.id = g.setlist_id LEFT JOIN sings s ON s.id = l.sing_id WHERE ${where}`));

// Whether a fix can go to every night, or only the one it came from.
export function scopes(g) {
  if (g.field === 'other') return [];
  if (!g.setlist_id) return ['everywhere'];
  if (g.field === 'singer' && (splitSingers(g.singer).length !== 1 || !isPerson(g.singer))) return ['here'];
  if (g.field === 'song' && !songKey(g.song)) return ['here'];
  return ['here', 'everywhere'];
}

const write = { song: setTitle, singer: setSingers, credit: setCredit };
const settle = (q, id, status, changes = [], renameId = null) => q.run("UPDATE suggestions SET status = ?, settled_at = ?, changes = ?, rename_id = ? WHERE id = ? AND status = 'open'", status, new Date().toISOString(), JSON.stringify(changes), renameId, id);

// Returns how many lines changed, or 'gone', 'changed' or 'empty' when nothing could be done.
export async function approve(db, id, text, scope) {
  const g = await db.prepare("SELECT * FROM suggestions WHERE id = ? AND status = 'open'").bind(id).first();
  if (!g) return 'gone';
  if (g.field === 'other') { db.tx((q) => settle(q, id, 'approved')); return 0; }
  let to = oneLine(text, 300);
  if (g.field === 'singer') to = (await singerBook(db)).read(to);
  if (!to || (g.field === 'song' && !songKey(to))) return 'empty';
  if (!scopes(g).includes(scope)) scope = scopes(g)[0];
  if (scope === 'everywhere' && g.field !== 'credit') {
    const n = await rename(db, g.field, g[g.field], to);
    if (!n) return 'changed';
    const { id: renameId } = await db.prepare('SELECT max(id) id FROM renames').first();
    db.tx((q) => settle(q, id, 'approved', [], renameId));
    return n;
  }
  let rows;
  if (scope === 'everywhere') rows = await all(db.prepare('SELECT * FROM sung WHERE song_id = ? AND credit = ?').bind(g.song_id, g.credit));
  else {
    // The line may have moved since, so look for the same words, and only guess when there's one match.
    const same = (await all(db.prepare('SELECT * FROM sung WHERE setlist_id = ?').bind(g.setlist_id))).filter((r) => r.song === g.song && r.singer === g.singer && r.credit === g.credit);
    const there = same.filter((r) => r.position === g.position);
    rows = there.length === 1 ? there : same.length === 1 ? same : [];
  }
  const changes = rows.filter((r) => r[g.field] !== to).map((r) => ({ id: r.id, old: r[g.field], next: to }));
  if (!changes.length) return 'changed';
  db.tx((q) => { for (const x of changes) write[g.field](q, x.id, x.next); bump(q, changes.map((x) => x.id)); settle(q, id, 'approved', changes); });
  return changes.length;
}

export const dismiss = async (db, id) => db.tx((q) => settle(q, id, 'dismissed'));

// Undoes an approval, or brings back a dismissed one. Lines edited again since are left alone.
export async function reopen(db, id) {
  const g = await db.prepare("SELECT * FROM suggestions WHERE id = ? AND status <> 'open'").bind(id).first();
  if (!g) return;
  if (g.rename_id) await undo(db, g.rename_id);
  db.tx((q) => {
    const back = JSON.parse(g.changes).filter((x) => q.get('SELECT * FROM sung WHERE id = ?', x.id)?.[g.field] === x.next);
    for (const x of back) write[g.field](q, x.id, x.old);
    bump(q, back.map((x) => x.id));
    q.run("UPDATE suggestions SET status = 'open', settled_at = NULL, changes = '[]', rename_id = NULL WHERE id = ?", id);
  });
}
