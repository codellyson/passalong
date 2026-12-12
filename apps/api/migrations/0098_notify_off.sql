-- Settings › Notifications: which groups of notifications an account turned off, on which channel.
-- Comma-separated `group:channel` pairs (NOTIFY_GROUPS in src/notify.ts; channel feed, push or
-- email), so SQL can test one with instr. '' is everything on, as it was before.
ALTER TABLE account ADD COLUMN notify_off TEXT NOT NULL DEFAULT '';
