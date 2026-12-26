// Applies new files in migrations/ to the live database, after saving a copy beside it.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';

const path = process.argv[2] ?? 'data/pubsings.db';
const db = new DatabaseSync(path);
db.exec('CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)');
const done = new Set(db.prepare('SELECT name FROM d1_migrations').all().map((r) => r.name));
const todo = readdirSync('migrations').filter((f) => f.endsWith('.sql') && !done.has(f)).sort();
if (todo.length && done.size) {
  const copy = `${path}.before-${todo[0].slice(0, 4)}-${Date.now()}`;
  db.prepare('VACUUM INTO ?').run(copy);
  console.log(`Saved a copy: ${copy}`);
}
for (const f of todo) {
  db.exec('BEGIN');
  try { db.exec(readFileSync(`migrations/${f}`, 'utf8')); db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').run(f); db.exec('COMMIT'); }
  catch (e) { db.exec('ROLLBACK'); throw e; }
  console.log(`Applied ${f}`);
}
if (!todo.length) console.log('Nothing to apply.');
