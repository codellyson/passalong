-- What a team calls its board's columns, and what an account calls them for its own work in no
-- team, as a JSON object of stage to name; a stage it leaves out keeps its original name. Only the
-- words change: `stage` on work, and everything agents say, do not.
ALTER TABLE team ADD COLUMN columns TEXT NOT NULL DEFAULT '{}';
ALTER TABLE account ADD COLUMN columns TEXT NOT NULL DEFAULT '{}';
