CREATE TABLE sings (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  venue TEXT NOT NULL,
  nth_monday INTEGER NOT NULL,
  facebook_url TEXT
);
CREATE TABLE setlists (
  id INTEGER PRIMARY KEY,
  sing_id INTEGER NOT NULL REFERENCES sings(id),
  date TEXT NOT NULL,
  title TEXT NOT NULL,
  intro TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  published_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  save_token TEXT NOT NULL,
  UNIQUE (sing_id, date)
);
CREATE TABLE performances (
  id INTEGER PRIMARY KEY,
  setlist_id INTEGER NOT NULL REFERENCES setlists(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  singer TEXT NOT NULL DEFAULT '',
  song TEXT NOT NULL DEFAULT '',
  song_key TEXT NOT NULL DEFAULT '',
  credit TEXT NOT NULL DEFAULT ''
);
CREATE INDEX performances_setlist ON performances(setlist_id, position);
CREATE INDEX performances_song ON performances(song_key);
-- How each singer wants to be named. Singers with no row get the defaults in src/names.js.
CREATE TABLE name_choices (
  name TEXT PRIMARY KEY COLLATE NOCASE,
  choice TEXT NOT NULL CHECK (choice IN ('full','initial','first','hidden'))
);
INSERT INTO sings (slug, name, venue, nth_monday, facebook_url) VALUES
  ('west-end', '1st Monday Sea Shanty Sing', 'The Local West End', 1, NULL),
  ('dubliner', '2nd Monday Sea Shanty Sing', 'The Dubliner Pub', 2, 'https://www.facebook.com/groups/334574405544'),
  ('merlins', '3rd Monday Pub Sing', 'Merlin’s Rest Pub', 3, 'https://www.facebook.com/groups/MerlinsSings/'),
  ('wabun', '4th Monday Outdoor Sing', 'Wabun Picnic Area', 4, 'https://www.facebook.com/groups/MerlinsSings/');
