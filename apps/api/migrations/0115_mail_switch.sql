-- Stopping outgoing email (src/mail-send.ts, allowMail): a switch for all of it, and a limit for each
-- address. On 2026-12-26 one person was sent 155 emails in nine minutes, and the only way to stop it
-- was a deploy.

-- One row. `paused_at` is '' while email goes out.
CREATE TABLE mail_switch (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  paused_at  TEXT NOT NULL DEFAULT '',
  -- The admin's account id.
  paused_by  TEXT NOT NULL DEFAULT '',
  -- Emails not sent since the pause began.
  held       INTEGER NOT NULL DEFAULT 0,
  -- When admins were last emailed that an address reached its limit: at most once an hour.
  alerted_at TEXT NOT NULL DEFAULT ''
);
INSERT INTO mail_switch (id) VALUES (1);

-- How many emails each address was sent in its current hour. Rows go once the hour is over.
CREATE TABLE mail_count (
  address   TEXT NOT NULL,
  -- 1 for password resets, email confirmations and the alert to admins. Counted on their own, so a
  -- flood of the rest never stops somebody getting back into their account.
  essential INTEGER NOT NULL DEFAULT 0,
  -- When the hour began: the first email of it.
  since     TEXT NOT NULL,
  -- Sent and stopped together, so anything past the limit is what was stopped.
  sent      INTEGER NOT NULL DEFAULT 0,
  -- When admins were told it reached the limit, '' until they are.
  told      TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (address, essential)
);
