-- Sings that no longer run, so old setlists show where they really happened. `label` is the short name used in lists.
ALTER TABLE sings ADD COLUMN past INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sings ADD COLUMN label TEXT;
INSERT INTO sings (slug, name, venue, nth_monday, facebook_url, past, label) VALUES
  ('merlins-fourth', '4th Monday Pub Sing', 'Merlin’s Rest Pub', 0, 'https://www.facebook.com/groups/MerlinsSings/', 1, 'Merlin’s 4th Mondays, to 2020'),
  ('merlins-special', 'Special Pub Sing', 'Merlin’s Rest Pub', 0, 'https://www.facebook.com/groups/MerlinsSings/', 1, 'Merlin’s Sundays and themed sings'),
  ('folk-club', 'Folk Club', 'Merlin’s Rest Pub', 0, 'https://www.facebook.com/groups/MerlinsSings/', 1, 'Merlin’s Folk Club'),
  ('online', 'Online Pub Sing', 'Zoom', 0, 'https://www.facebook.com/groups/MerlinsSings/', 1, 'Zoom sings');
