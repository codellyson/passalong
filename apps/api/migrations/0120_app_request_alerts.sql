-- The team is emailed about a waiting request from a connected app, as it is about a website chat
-- (docs/REQUESTS.md §4c). Until now nothing noted when one was read, so those already here count as
-- read, or everyone would be emailed about them at once.
UPDATE request SET team_read = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE chat = '';
