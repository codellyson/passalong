-- Asking a website chat's customer how it went by email (docs/REQUESTS.md §4c).

-- As request_message.mailed is: '' until an email has asked about this close, then when it did, or
-- 'held' for one stopped by Passalong. Closes from before this are never asked about.
ALTER TABLE request_close ADD COLUMN mailed TEXT NOT NULL DEFAULT '';
UPDATE request_close SET mailed = 'before';
CREATE INDEX request_close_unasked ON request_close (at) WHERE mailed = '' AND stars = 0;

-- The close an email may still ask about: the newest one, while the conversation is closed, not
-- rated and not asked about. `answered` is whether the team told them anything since the close
-- before it; without that there is nothing new to rate, so it gets no email of its own. A migration
-- that rebuilds `request`, `request_close` or `topic` drops this view first and makes it again.
CREATE VIEW close_to_ask AS
  SELECT c.id, c.request_id, c.at,
      EXISTS (SELECT 1 FROM request_message m WHERE m.request_id = c.request_id AND m.author = 'team'
          AND m.created <= c.at AND m.created > COALESCE(
            (SELECT MAX(b.at) FROM request_close b WHERE b.request_id = c.request_id AND b.id < c.id), ''))
        OR (t.status IN ('shipped', 'declined') AND t.decided_at > COALESCE(
            (SELECT MAX(b.at) FROM request_close b WHERE b.request_id = c.request_id AND b.id < c.id), ''))
        AS answered
    FROM request_close c JOIN request r ON r.id = c.request_id JOIN topic t ON t.id = r.topic_id
   WHERE c.mailed = '' AND c.stars = 0 AND r.state = 'resolved'
     AND c.id = (SELECT MAX(n.id) FROM request_close n WHERE n.request_id = c.request_id);
