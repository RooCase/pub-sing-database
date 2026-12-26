-- Unsubscribing deletes the row, so no address is kept after someone leaves.
CREATE TABLE subscribers (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active')),
  confirm_token TEXT NOT NULL UNIQUE,
  unsubscribe_token TEXT NOT NULL UNIQUE,
  confirm_sent_at TEXT NOT NULL,
  confirmed_at TEXT
);
-- One email per setlist, frozen when the herder presses send.
CREATE TABLE mailings (
  id INTEGER PRIMARY KEY,
  setlist_id INTEGER NOT NULL UNIQUE REFERENCES setlists(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  html TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE deliveries (
  id INTEGER PRIMARY KEY,
  mailing_id INTEGER NOT NULL REFERENCES mailings(id) ON DELETE CASCADE,
  subscriber_id INTEGER REFERENCES subscribers(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed','unknown')),
  batch_key TEXT,
  batched_at TEXT,
  UNIQUE (mailing_id, subscriber_id)
);
CREATE INDEX deliveries_status ON deliveries(status, id);
-- Counts toward the mail service's daily limit.
CREATE TABLE mail_log (at TEXT NOT NULL, count INTEGER NOT NULL);
CREATE TABLE mail_state (id INTEGER PRIMARY KEY CHECK (id = 1), error TEXT NOT NULL DEFAULT '', retry_at TEXT NOT NULL DEFAULT '');
INSERT INTO mail_state (id) VALUES (1);
