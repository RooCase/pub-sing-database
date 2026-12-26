-- Renames and merges, kept so they can be undone and applied to later imports.
CREATE TABLE renames (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('song','singer')),
  old TEXT NOT NULL,
  new TEXT NOT NULL,
  changes TEXT NOT NULL,
  choices TEXT NOT NULL DEFAULT '[]',
  at TEXT NOT NULL,
  undone INTEGER NOT NULL DEFAULT 0
);
-- Pairs a herder has said are different, so they aren't suggested again.
CREATE TABLE not_same (kind TEXT NOT NULL, a TEXT NOT NULL, b TEXT NOT NULL, PRIMARY KEY (kind, a, b));
-- What a herder should check in an imported draft.
ALTER TABLE import_posts ADD COLUMN note TEXT NOT NULL DEFAULT '';
