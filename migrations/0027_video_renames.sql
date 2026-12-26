-- Which recordings moved when two titles were joined, so undoing puts them back.
ALTER TABLE renames ADD COLUMN videos TEXT NOT NULL DEFAULT '[]';
