-- Pull requests and merge requests linked to work, as GitHub and GitLab webhooks report them
-- (src/code.ts). One row per change and piece of work. `closes` is 1 when the change says it
-- finishes the work (a closing word, or the work's branch name), 0 when it only refers to it.
-- `state` is open, merged or closed (closed without merging). A hand-in waits in review while
-- any closing change is still open, and the work goes to Done when the last one merges.
CREATE TABLE code_link (
  work_id   TEXT NOT NULL,
  url       TEXT NOT NULL,
  provider  TEXT NOT NULL,             -- github | gitlab
  repo      TEXT NOT NULL DEFAULT '',
  number    INTEGER NOT NULL DEFAULT 0,
  title     TEXT NOT NULL DEFAULT '',
  branch    TEXT NOT NULL DEFAULT '',
  state     TEXT NOT NULL DEFAULT 'open',
  closes    INTEGER NOT NULL DEFAULT 1,
  at        TEXT NOT NULL,             -- first seen
  updated   TEXT NOT NULL,
  PRIMARY KEY (work_id, url)
);
CREATE INDEX code_link_open ON code_link (state, updated);
