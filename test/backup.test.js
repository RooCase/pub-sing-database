import { addLine } from './lines.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup, check, expired } from '../scripts/backup.js';
import { restore } from '../scripts/restore.js';

function fresh() {
  const dir = mkdtempSync(join(tmpdir(), 'pubsings-')), path = join(dir, 'live.db'), db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL');
  for (const f of readdirSync('migrations').sort()) db.exec(readFileSync(`migrations/${f}`, 'utf8'));
  const sing = db.prepare('SELECT id FROM sings LIMIT 1').get()?.id;
  const add = (date) => {
    const { id } = db.prepare("INSERT INTO setlists (title, date, intro, save_token, sing_id) VALUES ('T', ?, '', ?, ?) RETURNING id").get(date, date, sing);
    addLine(db, id, 0, 'Ann', 'One');
  };
  add('2026-12-21');
  return { dir, path, db, add, opts: { db: path, dir: join(dir, 'b'), second: join(dir, 'ssd') } };
}

test('backs up a database in use, and restores it over later changes', () => {
  const { dir, path, db, add, opts } = fresh();
  assert.ok(statSync(`${path}-wal`).size > 0); // The data is still only in the write-ahead log.
  const made = backup(opts);
  assert.equal(made.setlists, 1); assert.equal(made.songs, 1);
  assert.equal(statSync(made.file).mode & 0o777, 0o600); assert.equal(statSync(opts.dir).mode & 0o777, 0o700);
  assert.deepEqual(readdirSync(opts.second), [made.file.split('/').pop()]);
  assert.ok(existsSync(join(opts.dir, 'last-ok')));
  add('2026-12-14'); db.close();
  const r = restore(made.file, path);
  assert.equal(check(path).setlists, 1);
  assert.equal(check(join(r.aside, 'live.db')).setlists, 2);
  assert.equal(r.returned, 0);
});
test('a failed backup is reported and leaves the last good one alone', () => {
  const { dir, path, db, opts } = fresh();
  const made = backup(opts), ok = readFileSync(join(opts.dir, 'last-ok'), 'utf8');
  assert.throws(() => backup({ ...opts, db: join(dir, 'missing.db') }), /No database/);
  assert.equal(existsSync(join(dir, 'missing.db')), false);
  assert.throws(() => backup({ ...opts, drive: '/' }), /isn't mounted/);
  assert.equal(readFileSync(join(opts.dir, 'last-ok'), 'utf8'), ok);
  const bytes = readFileSync(made.file); bytes.fill(0x55, 4096 * 2, 4096 * 6);
  const broken = join(dir, 'broken.backup'); writeFileSync(broken, bytes);
  db.close();
  const before = readFileSync(path);
  assert.throws(() => restore(broken, path));
  assert.deepEqual(readFileSync(path), before);
});
test('keeps 30 days, plus the first of each month for a year', () => {
  const now = new Date(2026, 11, 23), names = [];
  for (let i = 0; i < 500; i++) { const d = new Date(2026, 11, 23 - i); names.push(`pubsings-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}-023000.backup`); }
  const gone = new Set(expired([...names, 'last-ok', 'notes.txt'], now)), kept = names.filter((n) => !gone.has(n));
  assert.equal(gone.has('notes.txt'), false);
  assert.ok(names.slice(0, 31).every((n) => kept.includes(n)));
  assert.equal(kept.filter((n) => n.includes('-01-023000')).length, 12);
  assert.equal(kept.length, 32 + 11);
});
test('a backup from before songs had IDs is converted when it’s restored', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pubsings-old-')), from = join(dir, 'old.backup'), live = join(dir, 'live.db');
  try {
    const db = new DatabaseSync(from);
    db.exec('CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)');
    for (const f of readdirSync('migrations').filter((x) => x.endsWith('.sql') && x < '0028').sort()) { db.exec(readFileSync(`migrations/${f}`, 'utf8')); db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').run(f); }
    const sing = db.prepare('SELECT id FROM sings LIMIT 1').get().id, list = db.prepare("INSERT INTO setlists (title, date, save_token, sing_id) VALUES ('A sing', '2020-01-06', 'old', ?) RETURNING id").get(sing).id;
    db.prepare("INSERT INTO performances (setlist_id, position, singer, song, song_key, credit) VALUES (?, 0, 'Nat Cole and Roo Cole', 'The Fox', 'fox', '')").run(list); db.close();
    const r = restore(from, live), now = new DatabaseSync(live, { readOnly: true });
    assert.ok(r.updated.includes('0028_ids.sql')); assert.equal(r.songs, 1);
    assert.deepEqual({ ...now.prepare('SELECT singer, song, song_key FROM sung').get() }, { singer: 'Nat Cole and Roo Cole', song: 'The Fox', song_key: 'fox' }); now.close();
    assert.deepEqual(readdirSync(dir).filter((f) => f.includes('restoring')), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
