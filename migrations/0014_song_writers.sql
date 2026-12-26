-- Corrections to writers' names, by the name's key. An empty name means it isn't a writer.
CREATE TABLE writer_names (key TEXT PRIMARY KEY, name TEXT NOT NULL);
-- Who wrote a song, said once for every night. Wins over what the nights' credits say.
CREATE TABLE song_writers (song_key TEXT PRIMARY KEY, writers TEXT NOT NULL, who TEXT NOT NULL DEFAULT '', at TEXT NOT NULL);
INSERT INTO song_writers (song_key, writers, who, at) VALUES
  ('sally-free-and-easy', 'Cyril Tawney', 'Site update', '2026-12-24T18:00:00.000Z'), ('on-a-monday-morning', 'Cyril Tawney', 'Site update', '2026-12-24T18:00:00.000Z'),
  ('grey-funnel', 'Cyril Tawney', 'Site update', '2026-12-24T18:00:00.000Z'), ('ballad-of-sammys-bar', 'Cyril Tawney', 'Site update', '2026-12-24T18:00:00.000Z');
