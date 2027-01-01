-- How many times people arrived on a website with its chat on it, by day, for the Monday email. A count
-- and nothing else: no person, page or address. A new table, so the live site carries on meanwhile.
CREATE TABLE chat_visit (
  chat_id TEXT NOT NULL REFERENCES website_chat(public_id) ON DELETE CASCADE,
  day     TEXT NOT NULL,
  n       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (chat_id, day)
) WITHOUT ROWID;
