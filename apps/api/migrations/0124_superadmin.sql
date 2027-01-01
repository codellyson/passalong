-- Superadmin asks for a code from a phone, lets an admin look at a customer's hub, and records what
-- is done there. New tables and one column with a default, so the live site carries on while the new
-- Worker goes out.

-- When this sign-in last gave a code ('' when it hasn't). Only superadmin asks.
ALTER TABLE session ADD COLUMN second TEXT NOT NULL DEFAULT '';

-- An admin's authenticator app. `secret` is encrypted (connect.ts's seal), `confirmed` is '' until the
-- first code from it is right, and `last_step` is the last code used, so none works twice.
CREATE TABLE admin_second (
  account_id   TEXT PRIMARY KEY REFERENCES account(id) ON DELETE CASCADE,
  secret       TEXT NOT NULL,
  created      TEXT NOT NULL,
  confirmed    TEXT NOT NULL DEFAULT '',
  last_step    INTEGER NOT NULL DEFAULT 0,
  tries        INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT NOT NULL DEFAULT ''
);

-- One-use codes for a lost phone, kept as hashes.
CREATE TABLE admin_recovery (
  account_id TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE,
  hash       TEXT NOT NULL,
  used       TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (account_id, hash)
);

-- An admin looking at a customer's hub. `ticket` opens it once; `hash` is the browser's cookie after.
CREATE TABLE support_view (
  id         TEXT PRIMARY KEY,
  admin_id   TEXT NOT NULL,
  account_id TEXT NOT NULL,
  reason     TEXT NOT NULL,
  created    TEXT NOT NULL,
  ticket     TEXT NOT NULL UNIQUE,
  hash       TEXT NOT NULL DEFAULT '',
  expires    TEXT NOT NULL
);
CREATE INDEX support_view_hash ON support_view(hash) WHERE hash <> '';

-- What was done in superadmin. Ids only, so deleting an account leaves no name or email here.
CREATE TABLE admin_event (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  by_account TEXT NOT NULL,
  action     TEXT NOT NULL,
  kind       TEXT NOT NULL DEFAULT '',
  subject    TEXT NOT NULL DEFAULT '',
  detail     TEXT NOT NULL DEFAULT ''
);
CREATE INDEX admin_event_subject ON admin_event(subject, id DESC) WHERE subject <> '';
