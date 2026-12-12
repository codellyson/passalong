-- A person's own GitHub and GitLab identities, linked from Settings → Account (CODE-NEXT.md B), so
-- a pull request's author, or a reviewer, is credited to the Passalong account behind them.
-- GitHub and gitlab.com are linked by signing in there (`verified` 1); a self-managed GitLab by the
-- username the person typed, checked to exist through their team's connection (`verified` 0).
-- `external_id` is the provider's numeric user id, never the login, which can be renamed; one
-- identity belongs to one account.
CREATE TABLE account_identity (
  id          TEXT PRIMARY KEY,
  account_id  TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE,
  provider    TEXT NOT NULL,              -- github | gitlab
  host        TEXT NOT NULL DEFAULT '',   -- GitLab's address; '' for GitHub
  external_id TEXT NOT NULL,
  login       TEXT NOT NULL DEFAULT '',
  verified    INTEGER NOT NULL DEFAULT 1,
  linked      TEXT NOT NULL
);
CREATE UNIQUE INDEX account_identity_one ON account_identity (provider, host, external_id);
CREATE INDEX account_identity_account ON account_identity (account_id);

-- Who opened a linked change, by their login there, for the project's list of what shipped
-- (CODE-NEXT.md item 7); '' when the event did not say.
ALTER TABLE code_link ADD COLUMN who TEXT NOT NULL DEFAULT '';

-- A linked change's checks (CODE-NEXT.md item 8): JSON of each workflow or pipeline's latest state
-- on it, {"ci": "passing", "lint": "running"}; '' before any arrived.
ALTER TABLE code_link ADD COLUMN checks TEXT NOT NULL DEFAULT '';

-- A thread line GitHub or GitLab wrote (opened, merged, a review, a failed check), shown as from
-- that integration, as Linear does; '' for everything a person or agent did.
ALTER TABLE task_event ADD COLUMN via TEXT NOT NULL DEFAULT '';
