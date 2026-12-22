-- Emailing a website chat's customer who left the page (docs/REQUESTS.md §4c, src/chat.ts).

-- The newest reply or decision they were emailed about, so each is emailed once.
ALTER TABLE request ADD COLUMN chat_mailed TEXT NOT NULL DEFAULT '';

-- One for each email: the link back to the conversation and the link that stops the emails, as
-- SHA-256. No foreign key: the rows also count a product's emails for the day, so deleting a
-- conversation must not give that count back. The hourly sweep deletes them.
CREATE TABLE chat_link (
  hash       TEXT PRIMARY KEY,
  stop       TEXT NOT NULL UNIQUE,
  request_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  created    TEXT NOT NULL
);
CREATE INDEX chat_link_project ON chat_link (project_id, created);

-- Other browsers that opened a conversation from its email. `key` is as request.chat is.
CREATE TABLE chat_access (
  key        TEXT NOT NULL,
  request_id TEXT NOT NULL REFERENCES request(id) ON DELETE CASCADE,
  PRIMARY KEY (key, request_id)
) WITHOUT ROWID;
CREATE INDEX chat_access_request ON chat_access (request_id);
