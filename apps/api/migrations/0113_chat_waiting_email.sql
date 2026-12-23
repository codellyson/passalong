-- Emailing the team when a website chat's customer has waited and nobody has read it (src/chat.ts).

-- When the team was last emailed about this conversation, so each wait is emailed once.
ALTER TABLE request ADD COLUMN team_mailed TEXT NOT NULL DEFAULT '';
