-- Passalong's one comment on each linked pull or merge request (connect.ts githubComment,
-- gitlabComment), edited in place as the work moves. `connection_id` is the GitHub or GitLab
-- connection the change arrived through ('' for a pasted webhook URL, which cannot write back);
-- `comment` is the comment's id there, and `said` the stage it last showed, so an edit is sent only
-- when the stage changes. `comments` on a connection is its switch, on by default as in Linear.
ALTER TABLE code_link ADD COLUMN connection_id TEXT NOT NULL DEFAULT '';
ALTER TABLE code_link ADD COLUMN comment TEXT NOT NULL DEFAULT '';
ALTER TABLE code_link ADD COLUMN said TEXT NOT NULL DEFAULT '';
ALTER TABLE code_connection ADD COLUMN comments INTEGER NOT NULL DEFAULT 1;

-- Which set of events a GitLab webhook was last given (`GITLAB_HOOK_EVENTS` in connect.ts). The
-- hourly sweep brings every hook below the current set up to it in place, so a new event reaches
-- projects already watched without anyone picking them again.
ALTER TABLE code_repo ADD COLUMN events INTEGER NOT NULL DEFAULT 0;
