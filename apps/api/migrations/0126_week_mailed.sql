-- The last week each person was sent the Monday email about, as the Monday it began, so nobody is sent
-- one twice now that superadmin can send it too (apps/api/src/week.ts).
ALTER TABLE account ADD COLUMN week_mailed TEXT NOT NULL DEFAULT '';

-- Monday's run, a little after 8:00 UTC, has already sent everybody the latest one. Nine hours back, a
-- Monday morning before that run still counts as the week before.
UPDATE account SET week_mailed = date('now', '-9 hours', 'weekday 0', '-13 days') || 'T00:00:00.000Z';
