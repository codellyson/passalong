-- Finished work waits for review (2026-12-23). With it on, what an agent hands in stops at In review
-- until a person approves it or its pull request merges (claims.ts inReview). Off for teams that
-- exist already, so no board changes by itself; a new team starts with it on (index.ts makeTeam).
ALTER TABLE team ADD COLUMN review_first INTEGER NOT NULL DEFAULT 0;
