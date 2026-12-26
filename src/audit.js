// The edit history: who changed what, with each setlist as it was before and after.
const all = async (stmt) => (await stmt.all()).results;

export async function snapshot(db, id) {
  const l = await db.prepare('SELECT l.title, l.date, l.intro, l.status, s.name || \' at \' || s.venue sing FROM setlists l JOIN sings s ON s.id = l.sing_id WHERE l.id = ?').bind(id).first();
  return l && { ...l, rows: await all(db.prepare('SELECT singer, song, credit, comment, after_break FROM sung WHERE setlist_id = ? ORDER BY position').bind(id)) };
}
export async function record(db, me, about, { setlist = null, before = null, after = null } = {}) {
  let was = before && JSON.stringify(before), now = after && JSON.stringify(after);
  if (was && was === now) { if (about === 'Edited') return; was = now = null; } // Saving without changing anything isn't news.
  await db.prepare('INSERT INTO history (at, herder_id, who, about, setlist_id, before, after) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(new Date().toISOString(), me?.id ?? null, me?.name ?? 'Unknown', about.slice(0, 500), setlist, was, now).run();
}
// Songs added during a sing save one at a time. They stay one entry, so a night isn't forty lines of history.
export const LIVE = 'Added songs during the sing';
export async function extendLive(db, me, setlist, after) {
  const last = await db.prepare('SELECT id, at, herder_id, who, about FROM history WHERE setlist_id = ? ORDER BY id DESC LIMIT 1').bind(setlist).first(), name = me?.name ?? 'Unknown';
  if (!last || last.about !== LIVE || last.who !== name || last.herder_id !== (me?.id ?? null) || Date.now() - Date.parse(last.at) > 6 * 3600_000) return false;
  await db.prepare('UPDATE history SET at = ?, after = ? WHERE id = ?').bind(new Date().toISOString(), JSON.stringify(after), last.id).run();
  return true;
}
export const HISTORY_PAGE = 50;
export const historyRows = (db, { setlist, page }) => all(db.prepare(`SELECT h.*, l.title, l.date, l.status list_status, s.slug FROM history h
  LEFT JOIN setlists l ON l.id = h.setlist_id LEFT JOIN sings s ON s.id = l.sing_id WHERE (?1 IS NULL OR h.setlist_id = ?1) ORDER BY h.id DESC LIMIT ?2 OFFSET ?3`)
  .bind(setlist ?? null, HISTORY_PAGE + 1, (page - 1) * HISTORY_PAGE));

const line = (r) => `${r.song || 'No song'}${r.singer ? `, ${r.singer}` : ''}${r.credit ? ` (${r.credit})` : ''}${r.comment ? `. ${r.comment}` : ''}${['', ' [after the break]', ' [aftersing starts]'][r.after_break ?? 0]}`;
const FIELDS = { title: 'Title', date: 'Date', sing: 'Sing', intro: 'Intro' };
// What differs between two versions of a setlist, as { what, was, now }.
export function changesBetween(before, after) {
  const out = [];
  for (const [key, what] of Object.entries(FIELDS)) if (before && after && before[key] !== after[key]) out.push({ what, was: before[key] || 'blank', now: after[key] || 'blank' });
  const a = before?.rows ?? [], b = after?.rows ?? [], x = a.map(line), y = b.map(line);
  // Lines both versions share, in order, stay put. Everything else was added, removed, moved or changed.
  const len = Array.from({ length: x.length + 1 }, () => new Array(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) len[i][j] = x[i] === y[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);
  const gone = [], came = [];
  for (let i = 0, j = 0; i < x.length || j < y.length;) {
    if (i < x.length && j < y.length && x[i] === y[j]) { i++; j++; } else if (j >= y.length || (i < x.length && len[i + 1][j] >= len[i][j + 1])) gone.push(i++); else came.push(j++);
  }
  const take = (test) => { for (const i of [...gone]) { const j = came.find((k) => test(i, k)); if (j !== undefined) { gone.splice(gone.indexOf(i), 1); came.splice(came.indexOf(j), 1); out.push(x[i] === y[j] ? { what: 'Moved', now: y[j] } : { what: 'Changed', was: x[i], now: y[j] }); } } };
  take((i, j) => x[i] === y[j]);
  take((i, j) => (a[i].song && a[i].song === b[j].song) || (i === j && a[i].singer === b[j].singer));
  for (const i of gone) out.push({ what: 'Removed', was: x[i] });
  for (const j of came) out.push({ what: 'Added', now: y[j] });
  return out;
}
