-- Who is emailed when a website chat's customer has waited and nobody has read it, when that is not
-- everyone on the team (docs/REQUESTS.md §4c). An address gets nothing until somebody who reads it
-- confirms it, because those emails carry customers' words.
CREATE TABLE chat_alert (
  project_id TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  email      TEXT NOT NULL,
  -- In the link that confirms it, and later in the one that stops it. Never shown in the hub.
  code       TEXT NOT NULL UNIQUE,
  added_by   TEXT NOT NULL,
  created    TEXT NOT NULL,
  -- When its last confirmation email went out, and how many have. '' and 0 when it needed none.
  asked      TEXT NOT NULL DEFAULT '',
  asks       INTEGER NOT NULL DEFAULT 0,
  confirmed  TEXT NOT NULL DEFAULT '',
  -- Turned off from an email by whoever reads it. Only they can turn it back on.
  stopped    TEXT NOT NULL DEFAULT '',
  -- Taken off in the hub. Kept a while, so taking it off and adding it again is not a way to email
  -- somebody over and over.
  removed    TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (project_id, email)
);
CREATE INDEX chat_alert_added ON chat_alert (added_by, created);
