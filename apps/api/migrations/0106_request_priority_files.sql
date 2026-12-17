-- How urgent the customer's app says a request is, and links to what they attached
-- (docs/REQUESTS.md §3). A topic is as urgent as its most urgent request.
ALTER TABLE request ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal'
  CHECK (priority IN ('low', 'normal', 'urgent'));
-- JSON: [{ "url": "https://…", "name": "…" }], links to files the app keeps. Passalong stores no bytes.
ALTER TABLE request ADD COLUMN files TEXT NOT NULL DEFAULT '[]';
ALTER TABLE request_message ADD COLUMN files TEXT NOT NULL DEFAULT '[]';
