-- Website chat (docs/REQUESTS.md §4c): a business puts one script on its own website, its customers
-- write from there, and each conversation is a request like any other (src/chat.ts).

CREATE TABLE website_chat (
  project_id TEXT PRIMARY KEY REFERENCES project(id) ON DELETE CASCADE,
  -- In the script on the website, so it is public. It opens nothing but this chat.
  public_id  TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  greeting   TEXT NOT NULL,
  -- When the team answers, in its own words: "Monday to Friday". '' to say nothing.
  hours      TEXT NOT NULL DEFAULT '',
  -- The host it runs on, and that host's subdomains.
  site       TEXT NOT NULL,
  color      TEXT NOT NULL,
  -- Signs who a signed-in customer is, on the business's server. '' until they make one.
  secret     TEXT NOT NULL DEFAULT '',
  created    TEXT NOT NULL,
  -- When the script was first loaded on the website.
  visited    TEXT NOT NULL DEFAULT ''
);

-- Whose conversation it is: the SHA-256 of the token in that visitor's browser, or of a signed-in
-- customer's id. '' for a request the app sent, which the chat never shows.
ALTER TABLE request ADD COLUMN chat TEXT NOT NULL DEFAULT '';
CREATE INDEX request_chat ON request (project_id, chat, created) WHERE chat <> '';
-- When the customer last had the conversation open, when the team did, and when each last typed.
ALTER TABLE request ADD COLUMN chat_read TEXT NOT NULL DEFAULT '';
ALTER TABLE request ADD COLUMN team_read TEXT NOT NULL DEFAULT '';
ALTER TABLE request ADD COLUMN chat_typing TEXT NOT NULL DEFAULT '';
ALTER TABLE request ADD COLUMN team_typing TEXT NOT NULL DEFAULT '';

-- Each time a chat conversation was closed, and how the customer said it went.
CREATE TABLE request_close (
  id         INTEGER PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES request(id) ON DELETE CASCADE,
  at         TEXT NOT NULL,
  stars      INTEGER NOT NULL DEFAULT 0 CHECK (stars BETWEEN 0 AND 5),
  comment    TEXT NOT NULL DEFAULT ''
);
CREATE INDEX request_close_request ON request_close (request_id, id);

-- Photos sent in a chat. No foreign keys: the row outlives its request, so the sweep can delete
-- the bytes (sweepPhotos in src/chat.ts).
CREATE TABLE chat_photo (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  chat       TEXT NOT NULL,
  request_id TEXT NOT NULL DEFAULT '',
  name       TEXT NOT NULL DEFAULT '',
  type       TEXT NOT NULL,
  bytes      INTEGER NOT NULL,
  created    TEXT NOT NULL
);
CREATE INDEX chat_photo_project ON chat_photo (project_id, created);
