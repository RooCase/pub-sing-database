-- Recordings of songs, such as Erik Olsrud's YouTube channel. A guess shows nowhere until someone confirms it,
-- and confirmed ones show to the public only when the videos_public setting is on.
CREATE TABLE videos (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  channel TEXT NOT NULL,
  song_key TEXT NOT NULL DEFAULT '',
  sure INTEGER NOT NULL DEFAULT 0,
  answer TEXT CHECK (answer IN ('yes', 'no')),
  who TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX videos_song ON videos(song_key);
