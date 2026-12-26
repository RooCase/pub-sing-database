// The part of Cloudflare's D1 API the app uses, over Node's built-in SQLite, plus `tx` for changes that read as they go.
import { DatabaseSync } from 'node:sqlite';

class Statement {
  constructor(db, sql, args = []) { Object.assign(this, { db, sql, args }); }
  bind(...args) { return new Statement(this.db, this.sql, args); }
  runSync() { return { results: this.db.prepare(this.sql).all(...this.args) }; }
  async all() { return this.runSync(); }
  async run() { return this.runSync(); }
  async first() { return this.runSync().results[0] ?? null; }
}

// Runs statements straight away, keeping each prepared one for next time.
export function runner(db) {
  const kept = new Map(), prep = (sql) => { if (!kept.has(sql)) kept.set(sql, db.prepare(sql)); return kept.get(sql); };
  return { all: (sql, ...args) => prep(sql).all(...args), get: (sql, ...args) => prep(sql).get(...args), run: (sql, ...args) => prep(sql).run(...args) };
}

export function openDatabase(path, { lookOnly = false } = {}) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  if (lookOnly) db.exec('PRAGMA query_only = ON');
  const q = runner(db);
  return {
    // Everything `work` does happens together or not at all. It can't be async, so nothing else gets in between.
    tx(work) {
      db.exec('BEGIN IMMEDIATE');
      try { const out = work(q); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    // The same, for looking only.
    read: (work) => work(q),
    // Changes whenever anything in the database does, whether this program or another one changed it.
    stamp: () => q.get('SELECT total_changes() || \'-\' || (SELECT data_version FROM pragma_data_version) at').at,
    prepare: (sql) => new Statement(db, sql),
    async batch(statements) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const out = statements.map((s) => s.runSync());
        db.exec('COMMIT');
        return out;
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
