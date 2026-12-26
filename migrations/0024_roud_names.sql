-- Every name the lists give for a Roud number, one to a row, to offer as other names for a song.
CREATE TABLE roud_names (number INTEGER NOT NULL, song_key TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (number, name));
CREATE INDEX roud_names_key ON roud_names (song_key);
