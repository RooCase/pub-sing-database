-- Each songherder's own sign-in. The password is empty until they open their invite link.
CREATE TABLE herders (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  login TEXT COLLATE NOCASE UNIQUE,
  password TEXT NOT NULL DEFAULT '',
  admin INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  session INTEGER NOT NULL DEFAULT 1,
  invite_hash TEXT,
  invite_until TEXT,
  created_at TEXT NOT NULL,
  last_in TEXT
);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- Who changed what. Kept even after the setlist or the person is gone, so nothing here points at them.
CREATE TABLE history (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  herder_id INTEGER,
  who TEXT NOT NULL,
  about TEXT NOT NULL,
  setlist_id INTEGER,
  before TEXT,
  after TEXT
);
CREATE INDEX history_setlist ON history(setlist_id, id);
