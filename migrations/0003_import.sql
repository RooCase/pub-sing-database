-- Old Facebook posts waiting to be checked. A post is done once it has a setlist; deleting that draft brings it back.
CREATE TABLE import_posts (
  id INTEGER PRIMARY KEY,
  fingerprint TEXT NOT NULL UNIQUE,
  text TEXT NOT NULL,
  posted TEXT NOT NULL DEFAULT '',
  skipped INTEGER NOT NULL DEFAULT 0,
  setlist_id INTEGER REFERENCES setlists(id) ON DELETE SET NULL
);
CREATE INDEX import_posts_setlist ON import_posts(setlist_id);
