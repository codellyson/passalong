-- The nightly recap by email (apps/api/src/recap.ts), off until someone turns it on. Two columns and
-- no row changed, so the live site carries on while the new Worker goes out.

-- Whose evening it is sent in, like 'Africa/Lagos'. '' sends nothing.
ALTER TABLE account ADD COLUMN recap_zone TEXT NOT NULL DEFAULT '';

-- When a night was last dealt with, so none is ever sent twice.
ALTER TABLE account ADD COLUMN recap_sent TEXT NOT NULL DEFAULT '';
