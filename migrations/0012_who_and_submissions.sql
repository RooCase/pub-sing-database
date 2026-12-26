-- What a songherder said about a first name on one night. An empty name means leave it as it is; no setlist means that everywhere.
CREATE TABLE who_answers (
  id INTEGER PRIMARY KEY,
  setlist_id INTEGER REFERENCES setlists(id) ON DELETE CASCADE,
  short TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  changes TEXT NOT NULL DEFAULT '[]', -- [{ id, old, next }], so it can be undone
  at TEXT NOT NULL,
  undone INTEGER NOT NULL DEFAULT 0
);
-- Songlists anyone can send in for a night the site doesn't have. A songherder turns one into a draft.
CREATE TABLE submissions (
  id INTEGER PRIMARY KEY,
  sing_id INTEGER NOT NULL REFERENCES sings(id),
  date TEXT NOT NULL,
  text TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  who TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','used','dismissed'))
);
-- Exceptions to the monthly schedule: nights with no sing, and extra ones.
CREATE TABLE odd_nights (slug TEXT NOT NULL, date TEXT NOT NULL, extra INTEGER NOT NULL DEFAULT 0, label TEXT NOT NULL DEFAULT '', PRIMARY KEY (slug, date));
INSERT INTO odd_nights (slug, date, extra, label) VALUES
  ('merlins', '2025-03-17', 0, 'Moved to Sunday, March 16'), ('merlins', '2026-06-15', 0, 'World Cup'),
  ('wabun', '2025-05-26', 0, 'Post-Ale sing at Merlin’s instead'), ('wabun', '2026-07-27', 0, 'Heat'), ('wabun', '2026-11-23', 0, 'Cold'), ('west-end', '2026-07-06', 0, 'Moved to Wabun'),
  ('dubliner', '2024-12-02', 1, 'Irish sing-along'), ('wabun', '2024-12-15', 1, 'Pub caroling'), ('merlins-special', '2024-12-22', 1, 'Holiday carol sing'),
  ('merlins-special', '2025-03-16', 1, 'St. Patrick’s weekend Irish sing'), ('merlins-special', '2025-05-26', 1, 'Post-Ale sing'), ('merlins-special', '2026-12-20', 1, 'Sunday caroling');
