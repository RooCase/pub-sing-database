// The list of first names waiting for a full one, and what happens when a songherder picks.
import { aside } from './aside.js';
import { fits, reader, isShort } from './guess.js';
import { keep } from './keep.js';
import { splitSingers } from './names.js';
import { ensurePerson, personFor, replaceOnLine, setSingers } from './store.js';
import { singerKey } from './tidy.js';

const all = async (stmt) => (await stmt.all()).results;
export const VERY = 0.97, LIKELY = 0.75;

// Reading every list takes a moment, so what it finds is kept until something changes. Guesses are worked out as they're needed.
const kept = new WeakMap();
async function waiting(db) {
  const { k } = await db.prepare(`SELECT (SELECT count(*) || '-' || coalesce(max(id), 0) FROM performances) || '-' || (SELECT coalesce(sum(version), 0) FROM setlists) || '-' || (SELECT count(*) || '-' || coalesce(sum(undone), 0) FROM who_answers)
    || '-' || (SELECT count(*) || coalesce(sum(song_id * id), 0) FROM titles) || '-' || (SELECT count(*) FROM groups) || '-' || (SELECT coalesce(group_concat(name), '') FROM people) k`).first();
  if (kept.get(db)?.k === k) return kept.get(db);
  const rows = await all(db.prepare(`SELECT p.id, p.setlist_id, p.singer, p.song, p.song_key, p.credit, l.date, l.title, l.status, s.slug, s.venue
    FROM sung p JOIN setlists l ON l.id = p.setlist_id JOIN sings s ON s.id = l.sing_id ORDER BY l.date DESC, p.position`));
  const settled = new Set((await all(db.prepare("SELECT setlist_id, lower(short) short FROM who_answers WHERE undone = 0 AND name = ''"))).map((a) => `${a.setlist_id ?? 'all'}|${a.short}`));
  const groups = new Set((await all(db.prepare('SELECT lower(name) name FROM groups'))).map((g) => g.name));
  const book = reader(rows), nights = new Map(), done = new Map();
  for (const r of rows) for (const name of splitSingers(r.singer)) {
    const key = singerKey(name);
    if (!isShort(name) || groups.has(key) || settled.has(`all|${key}`) || settled.has(`${r.setlist_id}|${key}`)) continue;
    const id = `${r.setlist_id}|${key}`;
    if (!nights.has(id)) nights.set(id, { list: r.setlist_id, short: name, date: r.date, title: r.title, status: r.status, slug: r.slug, venue: r.venue, lines: [] });
    nights.get(id).lines.push(r);
  }
  const guess = (n) => {
    if (done.has(n)) return done.get(n);
    const found = book.guess(n.short, n.lines), top = found[0];
    // Someone also listed by full name that night is never a sure thing.
    const level = !top || top.chance < 0.02 ? 'none' : top.chance >= VERY && !top.listed ? 'very' : top.chance >= LIKELY ? 'likely' : 'maybe';
    // Offer whoever is plausible, plus anyone else with the same name who sang these songs.
    const offers = found.filter((x, i) => x.chance >= 0.02 && i < 4).concat(found.slice(4).filter((x) => x.sung.some(Boolean)).slice(0, 2));
    done.set(n, { ...n, level, offers, why: top ? reasons(n, found) : [] });
    return done.get(n);
  };
  kept.set(db, { k, nights: [...nights.values()], guess });
  return kept.get(db);
}
const inOrder = (list) => list.sort((a, b) => (b.offers[0]?.chance ?? 0) - (a.offers[0]?.chance ?? 0) || b.date.localeCompare(a.date));
export const unclear = async (db) => [...await keep(db, 'unclear', () => aside(db, 'unclear', [], () => findUnclear(db)))];
async function findUnclear(db) {
  const { nights, guess } = await waiting(db), out = [];
  // Lets other visitors' pages through while it works.
  for (let i = 0; i < nights.length; i++) { out.push(guess(nights[i])); if (i % 50 === 49) await new Promise((go) => setImmediate(go)); }
  return inOrder(out);
}
// The nights that could be about one singer, whether that's a first name or a full one.
export const unclearFor = (db, name) => aside(db, 'unclearFor', [name], () => findUnclearFor(db, name));
async function findUnclearFor(db, name) {
  const { nights, guess } = await waiting(db), key = singerKey(name);
  return isShort(name) ? inOrder(nights.filter((n) => singerKey(n.short) === key).map(guess)) : inOrder(nights.filter((n) => fits(n.short, name)).map(guess).filter((n) => n.level !== 'none' && n.offers[0]?.name.toLowerCase() === key));
}

const TIMES = ['never', 'once', 'twice'];
const times = (n) => TIMES[n] ?? `${n} times`;
const names = (list) => (list.length < 3 ? list.join(' and ') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const bare = (song) => song.replace(/^[“”"']+|[“”"']+$/g, '');
// Says why the first name on the list leads, against the others who could have been meant.
export function reasons(n, found) {
  const [top, ...rest] = found, out = [], songs = n.lines.map((l) => l).filter((l) => l.song_key);
  // The most telling songs first.
  const told = songs.map((l, i) => ({ song: bare(l.song), has: found.filter((x) => x.sung[i]).sort((a, b) => b.sung[i] - a.sung[i]), i })).filter((x) => x.has.length)
    .sort((a, b) => (b.has.includes(top) - a.has.includes(top)) || top.sung[b.i] - top.sung[a.i]);
  for (const { song, has, i } of told.slice(0, 2)) {
    const lead = has.includes(top) ? top : has[0], others = has.filter((x) => x !== lead).slice(0, 2), never = rest.filter((x) => x !== lead && !x.sung[i] && x.nights).slice(0, 2);
    out.push(`${lead.name} has sung “${song}” ${times(lead.sung[i])} on other nights${others.length ? `, and ${names(others.map((x) => `${x.name} ${times(x.sung[i])}`))}` : ''}.${never.length && !others.length && !out.length ? ` ${names(never.map((x) => x.name))} never ${never.length > 1 ? 'have' : 'has'}.` : ''}`);
  }
  if (songs.length && !told.length) out.push(`Nobody with this name is on record singing ${songs.length === 1 ? `“${bare(songs[0].song)}”` : 'any of these'} on another night.`);
  const next = rest.filter((x) => x.nights).sort((a, b) => b.nights - a.nights)[0];
  out.push(`${top.name} is on ${top.nights || 'no'} other ${top.nights === 1 ? 'list' : 'lists'} from within a year of this one${next ? `. ${next.name} is on ${next.nights}` : rest.length && top.nights ? ', and nobody else with this name is on any' : ''}.`);
  const listed = found.find((x) => x.listed && (x === top || x.sung.some(Boolean)));
  if (listed) out.push(`${listed.name} is also on this list by full name, so this could be someone else.`);
  return out;
}

// Puts a full name in place of the short one, on that night only. Returns how many lines changed.
export async function identify(db, list, short, name) {
  return db.tx((q) => {
    const who = personFor(q, short), lines = () => q.all('SELECT id, singer FROM sung WHERE setlist_id = ?', list), before = new Map(lines().map((r) => [r.id, r.singer]));
    const theirs = who ? q.all('SELECT s.line_id id FROM line_singers s JOIN performances p ON p.id = s.line_id WHERE s.person_id = ? AND p.setlist_id = ?', who.id, list) : [];
    if (!theirs.length) return 0;
    const full = splitSingers(name).map((n) => ensurePerson(q, n));
    for (const { id } of theirs) replaceOnLine(q, id, who.id, full);
    const changes = lines().filter((r) => r.singer !== before.get(r.id)).map((r) => ({ id: r.id, old: before.get(r.id), next: r.singer }));
    if (!changes.length) return 0;
    q.run('UPDATE setlists SET version = version + 1 WHERE id = ?', list);
    q.run('INSERT INTO who_answers (setlist_id, short, name, changes, at) VALUES (?, ?, ?, ?, ?)', list, short, name, JSON.stringify(changes), new Date().toISOString());
    return changes.length;
  });
}
// Stops asking about a name on one night, or everywhere when `list` is null.
export const leave = (db, list, short) => db.prepare("INSERT INTO who_answers (setlist_id, short, at) VALUES (?, ?, ?)").bind(list, short, new Date().toISOString()).run();
export const answered = (db, limit) => all(db.prepare(`SELECT a.*, l.title, l.date, s.slug FROM who_answers a LEFT JOIN setlists l ON l.id = a.setlist_id LEFT JOIN sings s ON s.id = l.sing_id WHERE a.undone = 0 ORDER BY a.id DESC LIMIT ?`).bind(limit));
// Lines edited again since are left alone.
export async function takeBack(db, id) {
  const a = await db.prepare('SELECT * FROM who_answers WHERE id = ? AND undone = 0').bind(id).first();
  if (!a) return null;
  db.tx((q) => {
    const back = JSON.parse(a.changes).filter((x) => q.get('SELECT singer FROM sung WHERE id = ?', x.id)?.singer === x.next);
    for (const x of back) setSingers(q, x.id, x.old);
    if (back.length) q.run('UPDATE setlists SET version = version + 1 WHERE id = ?', a.setlist_id);
    q.run('UPDATE who_answers SET undone = 1 WHERE id = ?', id);
  });
  return a;
}
