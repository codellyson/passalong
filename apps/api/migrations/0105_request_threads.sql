-- Support threads on a request (docs/REQUESTS.md §0, §3): the team and the customer write to each
-- other on one customer's request, never on the topic, which is shared by everyone who asked.

-- Optional, for following up outside the app. Never sent back to the app.
ALTER TABLE request ADD COLUMN from_email TEXT NOT NULL DEFAULT '';
-- The conversation, apart from the work's status on the topic. '' until anyone writes.
ALTER TABLE request ADD COLUMN state TEXT NOT NULL DEFAULT ''
  CHECK (state IN ('', 'open', 'waiting', 'resolved'));

CREATE TABLE request_message (
  id         TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES request(id) ON DELETE CASCADE,
  author     TEXT NOT NULL CHECK (author IN ('team', 'requester')),
  -- Who on the team wrote it. '' for the requester.
  account_id TEXT NOT NULL DEFAULT '',
  -- The app's own id for a requester's message, which makes sending it twice safe.
  sender_id  TEXT NOT NULL DEFAULT '',
  text       TEXT NOT NULL,
  created    TEXT NOT NULL,
  -- When the app was sent a team reply as `request.message`. '' until then.
  told       TEXT NOT NULL DEFAULT ''
);
CREATE INDEX request_message_request ON request_message (request_id, created);
CREATE UNIQUE INDEX request_message_sender ON request_message (request_id, sender_id)
  WHERE sender_id <> '';
CREATE INDEX request_message_untold ON request_message (created) WHERE author = 'team' AND told = '';
