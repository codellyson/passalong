-- A team's GitHub or GitLab, connected from Settings → Integrations (src/connect.ts). Events from
-- it go through the same handling as a pasted webhook URL, filed for `account_id` (whoever
-- connected it, a team owner) onto the team's board.
--
-- GitHub: one row per installation of the Passalong GitHub App (`external_id`); GitHub sends its
-- events, signed, to /v1/code/github/hook. Nothing here can call GitHub.
-- GitLab: gitlab.com through sign-in, or a self-managed server (`host`) through an access token.
-- `token` and `refresh` are encrypted with CODE_KEY; `secret` is the token GitLab sends back on
-- every webhook to /v1/code/gitlab/hook/<id>.
CREATE TABLE code_connection (
  id          TEXT PRIMARY KEY,
  team_id     TEXT NOT NULL,
  account_id  TEXT NOT NULL,
  provider    TEXT NOT NULL,              -- github | gitlab
  host        TEXT NOT NULL DEFAULT '',   -- GitLab's address; '' for GitHub
  external_id TEXT NOT NULL DEFAULT '',   -- GitHub installation id
  name        TEXT NOT NULL DEFAULT '',   -- the org, group or user it was connected as
  selection   TEXT NOT NULL DEFAULT '',   -- GitHub: all | selected
  manage_url  TEXT NOT NULL DEFAULT '',   -- where repos are changed, on GitHub
  token       TEXT NOT NULL DEFAULT '',
  refresh     TEXT NOT NULL DEFAULT '',
  expires     TEXT NOT NULL DEFAULT '',
  secret      TEXT NOT NULL DEFAULT '',
  created     TEXT NOT NULL
);
CREATE UNIQUE INDEX code_connection_install ON code_connection (provider, external_id)
  WHERE external_id <> '';
CREATE INDEX code_connection_team ON code_connection (team_id);

-- GitLab projects a connection put a webhook on, so they can be listed and taken off again.
CREATE TABLE code_repo (
  connection_id TEXT NOT NULL,
  project_id    TEXT NOT NULL,
  path          TEXT NOT NULL,
  hook_id       TEXT NOT NULL,
  PRIMARY KEY (connection_id, project_id)
);

-- A Connect that went out to GitHub or GitLab and has not come back: who started it, for which
-- team. Read once by the callback, within 15 minutes.
CREATE TABLE code_state (
  state      TEXT PRIMARY KEY,
  team_id    TEXT NOT NULL,
  account_id TEXT NOT NULL,
  provider   TEXT NOT NULL,
  created    TEXT NOT NULL
);
