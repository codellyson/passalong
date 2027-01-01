-- Reminding a customer who hasn't answered, and closing the conversation when they don't
-- (docs/REQUESTS.md §4d).

-- When closing quiet conversations was turned on, '' while it is off: for each website chat, and for
-- what an app sends through the API. Only a reply written after it counts, so turning it on never
-- reaches back into old conversations. An app made from now on has it on from its start, '0'.
ALTER TABLE website_chat ADD COLUMN closes TEXT NOT NULL DEFAULT '';
UPDATE website_chat SET closes = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
ALTER TABLE project ADD COLUMN requests_close TEXT NOT NULL DEFAULT '0';
UPDATE project SET requests_close = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');

-- The last reminder and how many there have been. Both are about the team's last reply: an older
-- `reminded` counts for nothing.
ALTER TABLE request ADD COLUMN reminded TEXT NOT NULL DEFAULT '';
ALTER TABLE request ADD COLUMN reminders INTEGER NOT NULL DEFAULT 0;
-- A request sent through the API can be reminded two ways, so each keeps the `reminded` it last sent:
-- the event to the team's app, and the email from the team's own address.
ALTER TABLE request ADD COLUMN reminder_told TEXT NOT NULL DEFAULT '';
ALTER TABLE request ADD COLUMN reminder_mailed TEXT NOT NULL DEFAULT '';
-- When somebody on the team said to keep it open. It holds until the team's next reply.
ALTER TABLE request ADD COLUMN kept_open TEXT NOT NULL DEFAULT '';
-- 1 when it closed by itself.
ALTER TABLE request_close ADD COLUMN quiet INTEGER NOT NULL DEFAULT 0;
CREATE INDEX request_waiting ON request (id) WHERE state = 'waiting';

-- How long support waits, in minutes, set in superadmin (apps/api/src/support-times.ts). The newest row
-- is in use. The older ones stay, because a conversation goes by the times its reply was written under.
CREATE TABLE support_times (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  since   TEXT NOT NULL,
  -- After the team's reply: a reminder, another, and closing.
  remind  INTEGER NOT NULL,
  again   INTEGER NOT NULL,
  "close" INTEGER NOT NULL,
  -- Before a chat's reply is emailed to a customer who left, and before the team is emailed about a
  -- customer nobody has read.
  reply   INTEGER NOT NULL,
  alert   INTEGER NOT NULL
);
INSERT INTO support_times (since, remind, again, "close", reply, alert) VALUES ('', 1440, 4320, 10080, 3, 5);

-- Conversations waiting on a customer, with what happens next and when: a reminder when they haven't
-- opened the reply, another whether or not they have, and then it closes. Never while what they asked for is being built: they wait on the team then. Nor when the
-- reply reached neither the team's app nor an inbox, for a request sent through the API: they don't
-- know there is anything to answer. A migration that rebuilds `request`, `topic`, `project` or
-- `website_chat` drops this view first and makes it again.
CREATE VIEW quiet_request AS
  SELECT request_id, said, last_at, closes_at,
      CASE WHEN reminded > said THEN reminded ELSE '' END AS reminded,
      -- When the next reminder is due, '' once both have gone.
      CASE WHEN reminded > said AND reminders > 1 THEN ''
           WHEN reminded > said OR chat_read >= said THEN last_at
           ELSE first_at END AS due_at
    FROM (
      SELECT waits.*, strftime('%Y-%m-%dT%H:%M:%fZ', said, '+' || s.remind || ' minutes') AS first_at,
          strftime('%Y-%m-%dT%H:%M:%fZ', said, '+' || s.again || ' minutes') AS last_at,
          strftime('%Y-%m-%dT%H:%M:%fZ', said, '+' || s."close" || ' minutes') AS closes_at
        FROM (
          SELECT r.id AS request_id, r.chat, r.chat_read, r.reminded, r.reminders, r.kept_open,
              CASE WHEN r.chat = '' THEN p.requests_close ELSE COALESCE(w.closes, '') END AS closes,
              (SELECT MAX(m.created) FROM request_message m
                WHERE m.request_id = r.id AND m.author = 'team') AS said,
              (SELECT MAX(m.created) FROM request_message m
                WHERE m.request_id = r.id AND m.author = 'requester') AS wrote
            FROM request r JOIN topic t ON t.id = r.topic_id JOIN project p ON p.id = r.project_id
            LEFT JOIN conversation_chat v ON v.request_id = r.id
            LEFT JOIN website_chat w ON w.public_id = v.chat_id
           WHERE r.state = 'waiting' AND t.status NOT IN ('planned', 'started')) waits
        JOIN support_times s ON s.id = (SELECT MAX(n.id) FROM support_times n WHERE n.since <= waits.said)) quiet
   WHERE closes <> '' AND said >= closes AND said > kept_open AND said > COALESCE(wrote, '')
     -- `mailed` is a time once the reply went, and a word until then.
     AND (chat <> '' OR EXISTS (SELECT 1 FROM request_message m WHERE m.request_id = quiet.request_id
       AND m.author = 'team' AND m.created = said AND (m.told <> '' OR m.mailed GLOB '2*')));
