-- Who gets messages sent from the Contact page. With nobody on the list, the page shows no form.
CREATE TABLE contact_people (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL COLLATE NOCASE UNIQUE, added_at TEXT NOT NULL);
