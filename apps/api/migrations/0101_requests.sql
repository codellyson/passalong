-- What a team's own customers ask for, sent in by the team's app (docs/REQUESTS.md). Never requests
-- about Passalong. 0100 belongs to another open change.

-- A product's key: it belongs to the project, not to whoever made it, so it outlives their account.
-- Only the SHA-256 is kept, as with a token.
CREATE TABLE product_key (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  name       TEXT NOT NULL DEFAULT '',
  hash       TEXT NOT NULL UNIQUE,
  made_by    TEXT NOT NULL,
  created    TEXT NOT NULL,
  last_used  TEXT NOT NULL DEFAULT '',
  revoked    TEXT NOT NULL DEFAULT ''
);
CREATE INDEX product_key_project ON product_key (project_id);

-- Requests that ask for the same thing, and what was decided about them.
CREATE TABLE topic (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'received'
             CHECK (status IN ('received', 'planned', 'started', 'shipped', 'declined')),
  -- Why not, in words the team's app may show the customers who asked.
  reason     TEXT NOT NULL DEFAULT '',
  decided_by TEXT NOT NULL DEFAULT '',
  decided_at TEXT NOT NULL DEFAULT '',
  -- The work made from it. Not a foreign key: deleting the work sends the topic back to be decided.
  work_id    TEXT NOT NULL DEFAULT '',
  created    TEXT NOT NULL
);
CREATE INDEX topic_project ON topic (project_id, status);
CREATE INDEX topic_work ON topic (work_id) WHERE work_id <> '';

-- One customer, asking once.
CREATE TABLE request (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  -- The app's own id for it, which is what makes sending it twice safe.
  sender_id  TEXT NOT NULL,
  topic_id   TEXT NOT NULL REFERENCES topic(id) ON DELETE CASCADE,
  from_id    TEXT NOT NULL DEFAULT '',
  from_name  TEXT NOT NULL DEFAULT '',
  title      TEXT NOT NULL,
  text       TEXT NOT NULL,
  type       TEXT NOT NULL DEFAULT '',
  url        TEXT NOT NULL DEFAULT '',
  created    TEXT NOT NULL,
  -- When its status last changed, which is what the app pages by.
  changed    TEXT NOT NULL,
  UNIQUE (project_id, sender_id)
);
CREATE INDEX request_topic ON request (topic_id, created);
CREATE INDEX request_changed ON request (project_id, changed, sender_id);
