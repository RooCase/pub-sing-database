-- Password recovery by email. An address counts only once its owner has opened a link sent to it.
ALTER TABLE herders ADD COLUMN email TEXT NOT NULL DEFAULT '';
ALTER TABLE herders ADD COLUMN email_new TEXT NOT NULL DEFAULT '';
ALTER TABLE herders ADD COLUMN email_hash TEXT;
ALTER TABLE herders ADD COLUMN email_until TEXT;
ALTER TABLE herders ADD COLUMN reset_hash TEXT;
ALTER TABLE herders ADD COLUMN reset_at TEXT;
CREATE UNIQUE INDEX herders_email ON herders (lower(email)) WHERE email <> '';
