-- Archivists can use the tools that change many setlists at once. Admins always can.
ALTER TABLE herders ADD COLUMN archivist INTEGER NOT NULL DEFAULT 0;
