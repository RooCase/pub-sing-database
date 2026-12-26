-- The main song of a family, when a songherder has picked one.
ALTER TABLE song_families ADD COLUMN lead_key TEXT NOT NULL DEFAULT '';
