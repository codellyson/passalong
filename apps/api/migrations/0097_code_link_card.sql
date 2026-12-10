-- What a linked change's hover card says beyond its title and state: whether it is a draft, and its
-- size as GitHub and GitLab count it. -1 until an event (GitHub) or a read of its diffs (GitLab)
-- says.
ALTER TABLE code_link ADD COLUMN draft INTEGER NOT NULL DEFAULT 0;
ALTER TABLE code_link ADD COLUMN additions INTEGER NOT NULL DEFAULT -1;
ALTER TABLE code_link ADD COLUMN deletions INTEGER NOT NULL DEFAULT -1;
ALTER TABLE code_link ADD COLUMN files INTEGER NOT NULL DEFAULT -1;
