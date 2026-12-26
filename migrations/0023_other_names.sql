-- Other names and first lines we think a song goes by, waiting for an archivist to check. Confirmed ones go in song_aliases.
CREATE TABLE name_ideas (id INTEGER PRIMARY KEY, song TEXT NOT NULL, name TEXT NOT NULL UNIQUE COLLATE NOCASE, why TEXT NOT NULL DEFAULT '', answer TEXT CHECK (answer IN ('yes', 'no')), who TEXT NOT NULL DEFAULT '', at TEXT NOT NULL DEFAULT '');
