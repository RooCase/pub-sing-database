-- Words a songherder added for a song by someone who sings here. The newest row for a song counts, and empty words mean they were taken down.
CREATE TABLE song_words (
  id INTEGER PRIMARY KEY,
  song_key TEXT NOT NULL,
  words TEXT NOT NULL,
  about TEXT NOT NULL DEFAULT '',
  who TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
);
CREATE INDEX song_words_key ON song_words(song_key, id);
