-- "Is this an app or a project?", asked once of each older item that could be either (docs/APPS.md, step
-- 3). Two columns and no row changed, so the live site carries on while the new Worker goes out.

-- When somebody answered, or when it was made if that was after the two words were told apart.
ALTER TABLE project ADD COLUMN kind_answered TEXT NOT NULL DEFAULT '';

-- The item a project was made from, which keeps its documents, archived. '' for every other project.
ALTER TABLE job ADD COLUMN app_id TEXT NOT NULL DEFAULT '';
CREATE INDEX job_app ON job (app_id) WHERE app_id <> '';
