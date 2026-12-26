-- Permanent IDs for songs and people. A song has titles, a line on a setlist points at one of them, and everything
-- known about the song (words, writers, Roud number, recordings) hangs off the song. People work the same way.
-- Web addresses are kept too: a song's address follows its lead title, and the old one goes in old_addresses.

CREATE TABLE songs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  address TEXT NOT NULL UNIQUE,                    -- /songs/<address>, made from the lead title
  lead_id INTEGER REFERENCES titles(id) DEFERRABLE INITIALLY DEFERRED,
  writers TEXT NOT NULL DEFAULT '',                -- what a songherder said, or empty to go by the credits
  writers_who TEXT NOT NULL DEFAULT '', writers_at TEXT NOT NULL DEFAULT '',
  roud INTEGER,                                    -- 0 means none of the suggested numbers are right
  roud_who TEXT NOT NULL DEFAULT '', roud_at TEXT NOT NULL DEFAULT '',
  twin_of INTEGER REFERENCES songs(id) DEFERRABLE INITIALLY DEFERRED, -- set when several songs share a title. It's the entry for nights that don't say which.
  twin_writer TEXT NOT NULL DEFAULT ''
);
CREATE TABLE titles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  song_id INTEGER REFERENCES songs(id) DEFERRABLE INITIALLY DEFERRED, -- empty for "Song not noted"
  title TEXT NOT NULL UNIQUE,
  key TEXT NOT NULL                                -- the title without case, accents, punctuation or a leading "The"
);
CREATE INDEX titles_song ON titles(song_id);
CREATE INDEX titles_key ON titles(key);
CREATE TABLE people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  key TEXT NOT NULL UNIQUE,                        -- the name in small letters
  address TEXT NOT NULL UNIQUE,                    -- what their page's code is made from. It never changes, so links keep working.
  shown TEXT CHECK (shown IN ('full','initial','first','hidden')), -- how they asked to be named
  other_writer INTEGER NOT NULL DEFAULT 0          -- 1 when credits with this name mean someone else
);
-- Other ways someone is credited. No person means it isn't a writer's name at all.
CREATE TABLE person_names (key TEXT PRIMARY KEY, name TEXT NOT NULL, person_id INTEGER REFERENCES people(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED);
CREATE TABLE old_addresses (
  kind TEXT NOT NULL CHECK (kind IN ('song','person')), address TEXT NOT NULL,
  song_id INTEGER REFERENCES songs(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  person_id INTEGER REFERENCES people(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  PRIMARY KEY (kind, address)
);

CREATE INDEX x_song ON performances(song);
-- Which song each old key belongs to.
CREATE TABLE x_keys (key TEXT PRIMARY KEY, main TEXT NOT NULL);
INSERT INTO x_keys SELECT k, coalesce((SELECT main_key FROM song_aliases WHERE song_key = k), k) FROM (
  SELECT song_key k FROM performances WHERE song_key <> '' UNION SELECT song_key FROM song_aliases UNION SELECT main_key FROM song_aliases
  UNION SELECT song_key FROM same_titles UNION SELECT base_key FROM same_titles);
INSERT INTO songs (address) SELECT main FROM x_keys LEFT JOIN performances p ON p.song_key = x_keys.key GROUP BY main ORDER BY min(p.id) IS NULL, min(p.id), main;

INSERT INTO titles (song_id, title, key) SELECT (SELECT s.id FROM songs s JOIN x_keys x ON x.main = s.address WHERE x.key = p.song_key), p.song, p.song_key
  FROM performances p WHERE p.song <> '' GROUP BY p.song ORDER BY min(p.id);
INSERT OR IGNORE INTO titles (song_id, title, key) SELECT (SELECT s.id FROM songs s JOIN x_keys x ON x.main = s.address WHERE x.key = t.k), t.title, t.k
  FROM (SELECT song_key k, title FROM song_aliases UNION ALL SELECT song_key, title FROM lead_titles WHERE song_key IN (SELECT main_key FROM song_aliases)
    UNION ALL SELECT song_key, title FROM same_titles UNION ALL SELECT DISTINCT base_key, base FROM same_titles) t
  WHERE NOT EXISTS (SELECT 1 FROM titles h WHERE h.key = t.k);
-- The lead title is the spelling used most on published nights, and the newest where two tie.
UPDATE songs SET lead_id = (SELECT t.id FROM titles t LEFT JOIN performances p ON p.song = t.title LEFT JOIN setlists l ON l.id = p.setlist_id AND l.status = 'published'
  WHERE t.song_id = songs.id AND t.key = songs.address GROUP BY t.id ORDER BY count(l.id) DESC, max(l.date) DESC, count(p.id) DESC, t.id LIMIT 1);
UPDATE songs SET twin_writer = (SELECT writer FROM same_titles WHERE song_key = songs.address), twin_of = (SELECT b.id FROM same_titles t JOIN x_keys x ON x.key = t.base_key JOIN songs b ON b.address = x.main WHERE t.song_key = songs.address)
  WHERE address IN (SELECT song_key FROM same_titles);
UPDATE songs SET (writers, writers_who, writers_at) = (SELECT w.writers, w.who, w.at FROM song_writers w JOIN x_keys x ON x.key = w.song_key WHERE x.main = songs.address ORDER BY w.at DESC, w.song_key = x.main DESC LIMIT 1)
  WHERE address IN (SELECT x.main FROM song_writers w JOIN x_keys x ON x.key = w.song_key);
UPDATE songs SET (roud, roud_who, roud_at) = (SELECT r.number, r.who, r.at FROM song_roud r JOIN x_keys x ON x.key = r.song_key WHERE x.main = songs.address ORDER BY r.song_key = x.main DESC LIMIT 1)
  WHERE address IN (SELECT x.main FROM song_roud r JOIN x_keys x ON x.key = r.song_key);

-- "A, B and C" on each line becomes three people in order.
CREATE TABLE x_names (line INTEGER, i INTEGER, name TEXT);
INSERT INTO x_names WITH RECURSIVE part(line, i, name, rest) AS (SELECT id, -1, '', replace(singer, ' and ', ', ') || ', ' FROM performances WHERE trim(singer) <> ''
  UNION ALL SELECT line, i + 1, substr(rest, 1, instr(rest, ', ') - 1), substr(rest, instr(rest, ', ') + 2) FROM part WHERE rest <> '') SELECT line, i, name FROM part WHERE i >= 0;
CREATE TABLE x_members (grp TEXT, i INTEGER, name TEXT);
INSERT INTO x_members WITH RECURSIVE part(grp, i, name, rest) AS (SELECT name, -1, '', replace(members, ' and ', ', ') || ', ' FROM singer_groups
  UNION ALL SELECT grp, i + 1, substr(rest, 1, instr(rest, ', ') - 1), substr(rest, instr(rest, ', ') + 2) FROM part WHERE rest <> '') SELECT grp, i, name FROM part WHERE i >= 0;
CREATE TABLE x_people (name TEXT, n INTEGER, first INTEGER);
INSERT INTO x_people SELECT name, count(*), min(line) FROM x_names GROUP BY name UNION ALL SELECT name, 0, 1e9 FROM x_members UNION ALL SELECT name, 0, 1e9 FROM name_choices UNION ALL SELECT name, 0, 1e9 FROM credit_strangers;
INSERT INTO people (name, key, address) SELECT name, k, k FROM (SELECT name, lower(name) k, first, row_number() OVER (PARTITION BY lower(name) ORDER BY n DESC, first) best FROM x_people) WHERE best = 1 ORDER BY first, name;
-- SQLite only knows the small letters of the English alphabet, and one name is in Cyrillic.
UPDATE people SET key = 'антхоны амеланг', address = 'антхоны амеланг' WHERE name = 'Антхоны Амеланг';
UPDATE people SET shown = (SELECT choice FROM name_choices c WHERE c.name = people.name COLLATE NOCASE), other_writer = EXISTS (SELECT 1 FROM credit_strangers c WHERE c.name = people.name COLLATE NOCASE);
INSERT INTO people (name, key, address) SELECT DISTINCT name, lower(name), lower(name) FROM writer_names WHERE name <> '' AND lower(name) NOT IN (SELECT key FROM people);
INSERT INTO person_names (key, name, person_id) SELECT key, name, (SELECT id FROM people p WHERE p.key = lower(w.name)) FROM writer_names w;

DROP VIEW sung;
CREATE TABLE lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  setlist_id INTEGER NOT NULL REFERENCES setlists(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  title_id INTEGER REFERENCES titles(id) DEFERRABLE INITIALLY DEFERRED,
  credit TEXT NOT NULL DEFAULT '', comment TEXT NOT NULL DEFAULT '', after_break INTEGER NOT NULL DEFAULT 0
);
INSERT INTO lines SELECT id, setlist_id, position, (SELECT id FROM titles t WHERE t.title = p.song), credit, comment, after_break FROM performances p;
CREATE TABLE line_singers (
  line_id INTEGER NOT NULL REFERENCES lines(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,                       -- 0, 1, 2 and so on, with none missing
  person_id INTEGER NOT NULL REFERENCES people(id) DEFERRABLE INITIALLY DEFERRED,
  PRIMARY KEY (line_id, position)
) WITHOUT ROWID;
INSERT INTO line_singers SELECT x.line, x.i, coalesce((SELECT id FROM people WHERE key = lower(x.name)), (SELECT id FROM people WHERE name = x.name)) FROM x_names x;
CREATE INDEX line_singers_person ON line_singers(person_id);
DROP TABLE performances;
ALTER TABLE lines RENAME TO performances;
CREATE INDEX performances_setlist ON performances(setlist_id, position);
CREATE INDEX performances_title ON performances(title_id);

CREATE TABLE groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE COLLATE NOCASE);
INSERT INTO groups (name) SELECT name FROM singer_groups ORDER BY name;
CREATE TABLE group_members (group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE, position INTEGER NOT NULL, person_id INTEGER NOT NULL REFERENCES people(id) DEFERRABLE INITIALLY DEFERRED, PRIMARY KEY (group_id, position)) WITHOUT ROWID;
INSERT INTO group_members SELECT g.id, m.i, p.id FROM x_members m JOIN groups g ON g.name = m.grp JOIN people p ON p.key = lower(m.name);
CREATE INDEX group_members_person ON group_members(person_id);

-- Everything known about a song.
CREATE TABLE words_new (id INTEGER PRIMARY KEY, song_id INTEGER NOT NULL REFERENCES songs(id) DEFERRABLE INITIALLY DEFERRED, words TEXT NOT NULL, about TEXT NOT NULL DEFAULT '', who TEXT NOT NULL DEFAULT '', at TEXT NOT NULL);
INSERT INTO words_new SELECT w.id, s.id, w.words, w.about, w.who, w.at FROM song_words w JOIN x_keys x ON x.key = w.song_key JOIN songs s ON s.address = x.main;
DROP TABLE song_words;
ALTER TABLE words_new RENAME TO song_words;
CREATE INDEX song_words_song ON song_words(song_id, id);

DROP INDEX videos_song;
ALTER TABLE videos ADD COLUMN song_id INTEGER REFERENCES songs(id) DEFERRABLE INITIALLY DEFERRED;
UPDATE videos SET song_id = (SELECT s.id FROM x_keys x JOIN songs s ON s.address = x.main WHERE x.key = videos.song_key);
ALTER TABLE videos DROP COLUMN song_key;
CREATE INDEX videos_song ON videos(song_id);

ALTER TABLE suggestions ADD COLUMN song_id INTEGER REFERENCES songs(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;
UPDATE suggestions SET song_id = (SELECT s.id FROM x_keys x JOIN songs s ON s.address = x.main WHERE x.key = suggestions.song_key);
ALTER TABLE suggestions DROP COLUMN song_key;

ALTER TABLE song_families ADD COLUMN lead_song_id INTEGER REFERENCES songs(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;
UPDATE song_families SET lead_song_id = (SELECT s.id FROM x_keys x JOIN songs s ON s.address = x.main WHERE x.key = song_families.lead_key);
ALTER TABLE song_families DROP COLUMN lead_key;
CREATE TABLE members_new (family_id INTEGER NOT NULL REFERENCES song_families(id) ON DELETE CASCADE, song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED, PRIMARY KEY (family_id, song_id)) WITHOUT ROWID;
INSERT OR IGNORE INTO members_new SELECT m.family_id, s.id FROM song_family_members m JOIN x_keys x ON x.key = m.song_key JOIN songs s ON s.address = x.main;
DROP TABLE song_family_members;
ALTER TABLE members_new RENAME TO song_family_members;

-- Pairs someone has said are different. The lower ID comes first.
CREATE TABLE songs_apart (a INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED, b INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED, PRIMARY KEY (a, b), CHECK (a < b)) WITHOUT ROWID;
INSERT OR IGNORE INTO songs_apart SELECT min(p.id, q.id), max(p.id, q.id) FROM not_same n JOIN x_keys x ON x.key = n.a JOIN songs p ON p.address = x.main JOIN x_keys y ON y.key = n.b JOIN songs q ON q.address = y.main WHERE n.kind = 'song' AND p.id <> q.id;
CREATE TABLE people_apart (a INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED, b INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED, PRIMARY KEY (a, b), CHECK (a < b)) WITHOUT ROWID;
INSERT OR IGNORE INTO people_apart SELECT min(p.id, q.id), max(p.id, q.id) FROM not_same n JOIN people p ON p.key = n.a JOIN people q ON q.key = n.b WHERE n.kind = 'singer' AND p.id <> q.id;

-- `kept` holds the rows a change touched, before and after, so undoing it can put them back.
ALTER TABLE renames ADD COLUMN kept TEXT NOT NULL DEFAULT '[]';
ALTER TABLE renames DROP COLUMN videos;
ALTER TABLE renames DROP COLUMN choices;
-- The same, for a song that became another name for one, in case it's unlinked.
CREATE TABLE joins (key TEXT PRIMARY KEY, kept TEXT NOT NULL, at TEXT NOT NULL);

-- The readable form of every line. `title_key` is this title's own key. `song_key` is the song's address, whichever of its titles was used.
CREATE VIEW sung AS SELECT p.id, p.setlist_id, p.position,
  coalesce((SELECT group_concat(CASE s.position WHEN 0 THEN '' WHEN (SELECT max(position) FROM line_singers WHERE line_id = p.id) THEN ' and ' ELSE ', ' END || w.name, '' ORDER BY s.position)
    FROM line_singers s JOIN people w ON w.id = s.person_id WHERE s.line_id = p.id), '') singer,
  coalesce(t.title, '') song, coalesce(t.key, '') title_key, t.song_id, coalesce(g.address, '') song_key, coalesce((SELECT title FROM titles WHERE id = g.lead_id), '') lead,
  p.credit, p.comment, p.after_break, p.title_id
  FROM performances p LEFT JOIN titles t ON t.id = p.title_id LEFT JOIN songs g ON g.id = t.song_id;

DROP TABLE song_aliases;
DROP TABLE lead_titles;
DROP TABLE same_titles;
DROP TABLE song_writers;
DROP TABLE song_roud;
DROP TABLE not_same;
DROP TABLE singer_groups;
DROP TABLE name_choices;
DROP TABLE credit_strangers;
DROP TABLE writer_names;
DROP TABLE x_keys;
DROP TABLE x_names;
DROP TABLE x_members;
DROP TABLE x_people;
