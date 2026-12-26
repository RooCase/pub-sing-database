-- A note about one performance, like "closer" or "in memory of Paddy Moloney". Shown under the song.
ALTER TABLE performances ADD COLUMN comment TEXT NOT NULL DEFAULT '';
-- A name for people who sing together. Picking it credits each member.
CREATE TABLE singer_groups (name TEXT PRIMARY KEY COLLATE NOCASE, members TEXT NOT NULL);
INSERT INTO singer_groups (name, members) VALUES ('Auld Paint', 'Nat Case, Doug McNair and Keith Alan Wilson');
