-- Fixes anyone can suggest. Nothing changes until a songherder approves one.
CREATE TABLE suggestions (
  id INTEGER PRIMARY KEY,
  setlist_id INTEGER REFERENCES setlists(id) ON DELETE CASCADE, -- empty when it's about a song everywhere
  position INTEGER,                                             -- empty when it's about the whole night
  field TEXT NOT NULL CHECK (field IN ('song','singer','credit','other')),
  song_key TEXT NOT NULL DEFAULT '',
  song TEXT NOT NULL DEFAULT '',   -- what it said at the time
  singer TEXT NOT NULL DEFAULT '',
  credit TEXT NOT NULL DEFAULT '',
  wanted TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  who TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','approved','dismissed')),
  settled_at TEXT,
  changes TEXT NOT NULL DEFAULT '[]', -- [{ id, old, next }], so an approval can be undone
  rename_id INTEGER
);
CREATE INDEX suggestions_status ON suggestions(status, id);
