// Puts a backup back: npm run restore -- backups/pubsings-….backup
// The database it replaces is moved to data/replaced-…, never deleted.
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check } from './backup.js';

const emails = (path) => { const db = new DatabaseSync(path, { readOnly: true }); try { return db.prepare('SELECT email FROM subscribers').all().map((r) => r.email); } finally { db.close(); } };

const root = dirname(dirname(fileURLToPath(import.meta.url)));
// A backup from before an update is missing what that update added, so the site couldn't use it. This adds it.
function bringUpToDate(path) {
  const db = new DatabaseSync(path); let done = [];
  try { done = db.prepare('SELECT name FROM d1_migrations').all().map((r) => r.name); } catch { return []; } finally { db.close(); }
  const todo = readdirSync(join(root, 'migrations')).filter((f) => f.endsWith('.sql') && !done.includes(f));
  const run = (script) => execFileSync(process.execPath, [join(root, 'scripts', script), path], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  if (todo.length) run('migrate.js');
  if (todo.some((f) => f.startsWith('0028'))) run('bring-back-addresses.js');
  // The backup itself is still there, so the extra copy that migrate.js makes isn't needed.
  for (const f of readdirSync(dirname(path))) if (f.startsWith(`${basename(path)}.before-`)) rmSync(join(dirname(path), f));
  const after = new DatabaseSync(path); try { after.exec('PRAGMA journal_mode = DELETE'); } finally { after.close(); }
  return todo;
}

export function restore(from, live) {
  const holds = check(from);
  const next = `${live}.restoring`, aside = join(dirname(live), `replaced-${Date.now()}`);
  copyFileSync(from, next); chmodSync(next, 0o600);
  const updated = bringUpToDate(next); check(next);
  mkdirSync(aside, { mode: 0o700 });
  // The -wal file belongs to the old database. Left behind, it could damage the restored one.
  for (const f of [live, `${live}-wal`, `${live}-shm`]) if (existsSync(f)) renameSync(f, join(aside, basename(f)));
  renameSync(next, live);
  let returned = null;
  try { const now = new Set(emails(join(aside, basename(live)))); returned = emails(live).filter((e) => !now.has(e)).length; } catch { /* The old one can't be read. */ }
  return { ...holds, aside, returned, updated };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const service = (what) => execFileSync('systemctl', ['--user', what, 'pubsings'], { stdio: 'inherit' });
  let stopped = false;
  try {
    if (!process.argv[2]) throw new Error('Say which backup to restore. They are in backups/');
    check(process.argv[2]);
    service('stop'); stopped = true;
    const r = restore(process.argv[2], 'data/pubsings.db');
    console.log(`Restored ${r.setlists} setlists, ${r.songs} songs, ${r.posts} imported posts, ${r.subscribers} subscribers.\nThe database it replaced is in ${r.aside}`);
    if (r.updated.length) console.log(`This backup was from before an update, so it was brought up to date (${r.updated.length} steps).`);
    if (r.returned === null && r.subscribers) console.log('CHECK: anyone who unsubscribed after this backup is on the email list again.');
    if (r.returned) console.log(`CHECK: ${r.returned} addresses are back on the email list that weren't there before. They may have unsubscribed since this backup.`);
  } catch (e) { console.error(`RESTORE FAILED: ${e.message}`); process.exitCode = 1; }
  finally { if (stopped) service('start'); }
}
