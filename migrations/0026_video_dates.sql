-- The day each recording was posted, as YYYY-MM-DD. Blank when we don't know it.
ALTER TABLE videos ADD COLUMN posted TEXT NOT NULL DEFAULT '';
