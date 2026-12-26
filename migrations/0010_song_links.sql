-- One song under two names. The other name's history joins the main one, and each night keeps the title it was sung under.
CREATE TABLE song_aliases (song_key TEXT PRIMARY KEY, main_key TEXT NOT NULL, title TEXT NOT NULL);
-- Different songs that belong together, like the Two Sisters ballads. They keep their own pages and counts.
CREATE TABLE song_families (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE);
CREATE TABLE song_family_members (family_id INTEGER NOT NULL REFERENCES song_families(id) ON DELETE CASCADE, song_key TEXT NOT NULL, title TEXT NOT NULL, PRIMARY KEY (family_id, song_key));
-- Pairs waiting for a songherder to say what they are.
CREATE TABLE link_ideas (
  id INTEGER PRIMARY KEY,
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  family TEXT NOT NULL DEFAULT '',
  why TEXT NOT NULL DEFAULT '',
  answer TEXT CHECK (answer IN ('same','related','neither')),
  UNIQUE (a, b)
);
-- Every singing, with other names counted under the main one.
CREATE VIEW sung AS SELECT p.id, p.setlist_id, p.position, p.singer, p.song, coalesce(a.main_key, p.song_key) AS song_key, p.credit, p.comment, p.after_break
  FROM performances p LEFT JOIN song_aliases a ON a.song_key = p.song_key;
