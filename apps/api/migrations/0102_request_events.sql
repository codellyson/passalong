-- Telling a team's app when one of its customers' requests changes (docs/REQUESTS.md §4).

-- Where a product's app hears it. One for each project.
CREATE TABLE product_app (
  project_id TEXT PRIMARY KEY REFERENCES project(id) ON DELETE CASCADE,
  url        TEXT NOT NULL,
  -- Kept as it is, not hashed: every event is signed with it.
  secret     TEXT NOT NULL,
  -- Changes from before this are not sent: the app was not listening yet.
  since      TEXT NOT NULL,
  failures   INTEGER NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  last_sent  TEXT NOT NULL DEFAULT '',
  -- Not before this: a run is sending, or the last one failed.
  next_at    TEXT NOT NULL DEFAULT ''
);

-- The `changed` its app was last told. Behind `changed` means there is something to say.
ALTER TABLE request ADD COLUMN told TEXT NOT NULL DEFAULT '';
