-- Following work: people who hear when its code merges or closes and when it is finished, without
-- being its author, the person it was sent to or whoever holds it (claims.ts `workPeople`).
CREATE TABLE work_follow (
  work_id    TEXT NOT NULL,
  account_id TEXT NOT NULL,
  at         TEXT NOT NULL,
  PRIMARY KEY (work_id, account_id)
);
CREATE INDEX work_follow_account ON work_follow (account_id);

-- Which way of reading mentions a connection's recent changes were last looked through with
-- (CODE_MATCH_VERSION in src/code.ts). 0 is never, so the hourly sweep links what was missed.
ALTER TABLE code_connection ADD COLUMN matched INTEGER NOT NULL DEFAULT 0;
