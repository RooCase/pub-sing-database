-- Different songs that share one title. Each goes by the title with its writer in brackets: "Sailor's Prayer (Tom Lewis)".
CREATE TABLE same_titles (song_key TEXT PRIMARY KEY, title TEXT NOT NULL, writer TEXT NOT NULL, base_key TEXT NOT NULL, base TEXT NOT NULL);
CREATE INDEX same_titles_base ON same_titles (base_key);
