-- Customer email (docs/REQUESTS.md §4b): a project emails its customers from its own address, and
-- their replies come back to the request. Sent through Amazon SES (src/customer-email.ts).

CREATE TABLE customer_email (
  project_id  TEXT PRIMARY KEY REFERENCES project(id) ON DELETE CASCADE,
  -- What customers see: support@company.com, as "Company Support".
  address     TEXT NOT NULL,
  name        TEXT NOT NULL DEFAULT '',
  -- One project per domain: whoever verified it is the only one who sends as it.
  domain      TEXT NOT NULL UNIQUE,
  -- JSON: the DNS records the domain's owner adds (DKIM CNAMEs, the reply MX).
  records     TEXT NOT NULL DEFAULT '[]',
  dkim        TEXT NOT NULL DEFAULT 'pending' CHECK (dkim IN ('pending', 'verified', 'failed')),
  -- Whether reply.<domain> points at SES receiving.
  replies     INTEGER NOT NULL DEFAULT 0,
  checked     TEXT NOT NULL DEFAULT '',
  -- When both were first seen. Only what happens after it is emailed, never a backlog.
  verified_at TEXT NOT NULL DEFAULT '',
  created     TEXT NOT NULL
);

-- Where a customer's reply goes: <token>@reply.<domain>. Random, made on the first email.
ALTER TABLE request ADD COLUMN reply_token TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX request_reply_token ON request (reply_token) WHERE reply_token <> '';
-- The topic status last emailed (shipped, declined), so each decision is emailed once.
ALTER TABLE request ADD COLUMN mailed_status TEXT NOT NULL DEFAULT '';
-- JSON: every Message-ID in the email conversation, ours and the customer's, oldest first.
ALTER TABLE request ADD COLUMN mail_ids TEXT NOT NULL DEFAULT '[]';
-- Why this customer isn't emailed any more (a hard bounce, a spam complaint). '' while they are.
ALTER TABLE request ADD COLUMN mail_stopped TEXT NOT NULL DEFAULT '';

-- When a team reply was emailed. '' until then, 'sending' while it is, 'failed' when SES refused it.
ALTER TABLE request_message ADD COLUMN mailed TEXT NOT NULL DEFAULT '';
CREATE INDEX request_message_unmailed ON request_message (created) WHERE author = 'team' AND mailed = '';
