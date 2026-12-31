-- What people call a project: a job the team is doing, with an end (docs/APPS.md). It is `job` here
-- because the table `project` is what people call an app. A new table and nothing moved, so the live
-- site reads everything it did before while the new Worker goes out.
CREATE TABLE job (
  id          TEXT PRIMARY KEY,
  created_by  TEXT NOT NULL,
  -- '' for one person's own, as on project and work.
  team_id     TEXT NOT NULL DEFAULT '',
  title       TEXT NOT NULL,
  -- What done means, in the team's words.
  done_means  TEXT NOT NULL DEFAULT '',
  -- '' while it is open. The only two states it has.
  finished    TEXT NOT NULL DEFAULT '',
  finished_by TEXT NOT NULL DEFAULT '',
  created     TEXT NOT NULL,
  updated     TEXT NOT NULL
);
CREATE INDEX job_team ON job (team_id, finished);
CREATE INDEX job_maker ON job (created_by);

-- One piece of work is for one project at most: the primary key says so.
CREATE TABLE job_work (
  work_id  TEXT PRIMARY KEY REFERENCES work(id) ON DELETE CASCADE,
  job_id   TEXT NOT NULL REFERENCES job(id) ON DELETE CASCADE,
  added_by TEXT NOT NULL,
  added    TEXT NOT NULL
);
CREATE INDEX job_work_job ON job_work (job_id);
