-- Roud Folk Song Index numbers. A number of 0 means a songherder said none of the suggestions fit.
CREATE TABLE song_roud (song_key TEXT PRIMARY KEY, number INTEGER NOT NULL, who TEXT NOT NULL DEFAULT '', at TEXT NOT NULL);
-- Titles and numbers from Wikidata (source "d") and Wikipedia's list of folk songs by Roud number (source "p"). Loaded by scripts/load-roud.js.
CREATE TABLE roud_list (song_key TEXT NOT NULL, number INTEGER NOT NULL, name TEXT NOT NULL, source TEXT NOT NULL, PRIMARY KEY (song_key, number, name, source));
