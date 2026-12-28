-- Align to the platform contract shapes (owner-accounts.md). 0001 was applied
-- with schemas written before the contract was read; no rows existed yet, so
-- replacing the tables loses nothing.
DROP TABLE IF EXISTS shipsite_sessions;
DROP TABLE IF EXISTS shipsite_contact_messages;
DROP TABLE IF EXISTS shipsite_events;

CREATE TABLE shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX shipsite_contact_messages_created ON shipsite_contact_messages(created_at);

CREATE TABLE shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  occurred_at TEXT,
  sid TEXT
);
CREATE INDEX shipsite_events_occurred ON shipsite_events(occurred_at);
