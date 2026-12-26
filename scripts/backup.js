// Saves a checked copy of the live database, then a second copy on the SSD. Run daily by pubsings-backup.timer.
// Keeps every copy for 30 days, and the first of each month for a year.
import { DatabaseSync } from 'node:sqlite';
import { chmodSync, closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const NAME = /^pubsings-(\d{4})-(\d\d)-(\d\d)-\d{6}\.backup$/;

// Opens a copy read-only, and throws unless it's sound and really holds setlists.
export function check(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const bad = db.prepare('PRAGMA integrity_check').all().map((r) => r.integrity_check).filter((x) => x !== 'ok');
    if (bad.length) throw new Error(`Damaged: ${bad[0]}`);
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Damaged: rows point at missing setlists');
    const count = (t) => db.prepare(`SELECT count(*) n FROM ${t}`).get().n;
    return { setlists: count('setlists'), songs: count('performances'), posts: count('import_posts'), subscribers: count('subscribers') };
  } finally { db.close(); }
}

// Which copies to delete, given their file names.
export function expired(names, now = new Date()) {
  const dated = names.filter((n) => NAME.test(n)).sort(), months = new Set();
  const age = (n) => { const [, y, m, d] = n.match(NAME); return (now - new Date(y, m - 1, d)) / 86_400_000; };
  return dated.filter((n) => {
    const month = n.slice(9, 16), first = !months.has(month);
    months.add(month);
    return age(n) > (first ? 366 : 31);
  });
}

const flush = (path) => { const f = openSync(path, 'r'); fsyncSync(f); closeSync(f); };
const tidy = (dir) => { for (const n of expired(readdirSync(dir))) rmSync(join(dir, n)); };

export function backup({ db: source, dir, second, drive }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const p = (n) => String(n).padStart(2, '0'), t = new Date();
  const name = `pubsings-${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}-${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}.backup`;
  const part = join(dir, '.part'), file = join(dir, name);
  rmSync(part, { force: true });
  if (!existsSync(source)) throw new Error(`No database at ${source}`);
  const db = new DatabaseSync(source, { readOnly: true });
  try { db.exec('PRAGMA busy_timeout = 30000'); db.prepare('VACUUM INTO ?').run(part); } finally { db.close(); }
  chmodSync(part, 0o600);
  const holds = check(part);
  flush(part); renameSync(part, file); flush(dir);
  tidy(dir);
  if (second) {
    // If the SSD isn't mounted, its folder is just an empty one on the SD card.
    if (drive && statSync(drive).dev === statSync('/').dev) throw new Error(`Saved ${file}, but the SSD isn't mounted at ${drive}`);
    mkdirSync(second, { recursive: true, mode: 0o700 });
    const part2 = join(second, '.part'), file2 = join(second, name);
    rmSync(part2, { force: true });
    copyFileSync(file, part2); chmodSync(part2, 0o600); flush(part2);
    if (!readFileSync(part2).equals(readFileSync(file))) throw new Error(`The copy on ${second} doesn't match`);
    renameSync(part2, file2); flush(second);
    tidy(second);
  }
  // The herder page warns when this file gets old.
  writeFileSync(join(dir, 'last-ok'), `${t.toISOString()}\n`, { mode: 0o600 });
  return { file, ...holds };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const r = backup({ db: 'data/pubsings.db', dir: 'backups', second: '/mnt/shared/.pubsings-backups', drive: '/mnt/shared' });
    console.log(`Backed up to ${r.file} and the SSD: ${r.setlists} setlists, ${r.songs} songs, ${r.posts} imported posts, ${r.subscribers} subscribers`);
  } catch (e) { console.error(`BACKUP FAILED: ${e.message}`); process.exit(1); }
}
