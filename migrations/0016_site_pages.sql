-- Home, About and Contact, as edited on the site. The newest row for a page is the one shown; with none, the original in src/site-content.js is.
CREATE TABLE page_versions (id INTEGER PRIMARY KEY, page TEXT NOT NULL, content TEXT NOT NULL, at TEXT NOT NULL, who TEXT NOT NULL);
CREATE INDEX page_versions_page ON page_versions(page, id);
CREATE TABLE site_photos (id INTEGER PRIMARY KEY, type TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, data BLOB NOT NULL, at TEXT NOT NULL, who TEXT NOT NULL);
-- Who may edit those pages. Admins always can.
ALTER TABLE herders ADD COLUMN pages INTEGER NOT NULL DEFAULT 0;
