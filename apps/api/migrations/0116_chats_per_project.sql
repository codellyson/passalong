-- Several website chats on one project (docs/REQUESTS.md §4c), such as one for sales and one for
-- support. A chat was its project's one row; it is now its own, known by the id in its script. Every
-- chat keeps that id, its link, its domain and its secret. Nothing refers to this table by key.
CREATE TABLE website_chat_new (
  public_id    TEXT PRIMARY KEY,
  project_id   TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  greeting     TEXT NOT NULL,
  hours        TEXT NOT NULL DEFAULT '',
  site         TEXT NOT NULL,
  color        TEXT NOT NULL,
  secret       TEXT NOT NULL DEFAULT '',
  created      TEXT NOT NULL,
  visited      TEXT NOT NULL DEFAULT '',
  look         TEXT NOT NULL DEFAULT '{}',
  slug         TEXT NOT NULL DEFAULT '',
  domain       TEXT NOT NULL DEFAULT '',
  domain_asked TEXT NOT NULL DEFAULT '',
  domain_found TEXT NOT NULL DEFAULT '',
  domain_live  TEXT NOT NULL DEFAULT ''
);
INSERT INTO website_chat_new (public_id, project_id, name, greeting, hours, site, color, secret,
    created, visited, look, slug, domain, domain_asked, domain_found, domain_live)
  SELECT public_id, project_id, name, greeting, hours, site, color, secret,
    created, visited, look, slug, domain, domain_asked, domain_found, domain_live FROM website_chat;
DROP TABLE website_chat;
ALTER TABLE website_chat_new RENAME TO website_chat;
CREATE INDEX website_chat_project ON website_chat (project_id, created);
CREATE UNIQUE INDEX website_chat_slug ON website_chat (slug) WHERE slug <> '';
CREATE UNIQUE INDEX website_chat_domain ON website_chat (domain) WHERE domain_live <> '';

-- The website_chat a conversation was started in. '' for a request the app sent.
ALTER TABLE request ADD COLUMN widget TEXT NOT NULL DEFAULT '';
UPDATE request SET widget = COALESCE(
    (SELECT w.public_id FROM website_chat w WHERE w.project_id = request.project_id), '')
  WHERE chat <> '';

-- The chat a conversation is in now: the one it was started in, or, once that is turned off, the
-- project's oldest, so its customer still hears back. NULL when the project has none. A migration
-- that rebuilds `request` or `website_chat` drops this view first and makes it again.
CREATE VIEW conversation_chat AS
  SELECT r.id AS request_id, COALESCE(
      (SELECT w.public_id FROM website_chat w WHERE w.public_id = r.widget AND w.project_id = r.project_id),
      (SELECT w.public_id FROM website_chat w WHERE w.project_id = r.project_id
        ORDER BY w.created, w.public_id LIMIT 1)) AS chat_id
    FROM request r WHERE r.chat <> '';
