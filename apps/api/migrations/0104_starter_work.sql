-- A Starter team's work, counted on the team (2026-12-17). Every password sign-up starts in a
-- Starter team of up to four people, and its free work is the team's: 100 pieces, ever made, so
-- deleting gives none back (quota.ts STARTER_WORK). Work outside any team still counts on the account.
ALTER TABLE team ADD COLUMN work_made INTEGER NOT NULL DEFAULT 0;
