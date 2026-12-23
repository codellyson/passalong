-- A website chat's own page (docs/REQUESTS.md §4c): a link to share, and a business's own domain
-- pointed at it, for a business with no website to paste the script into (src/chat.ts).

-- passalong.dev/chat/<slug>. '' while the link is off.
ALTER TABLE website_chat ADD COLUMN slug TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX website_chat_slug ON website_chat (slug) WHERE slug <> '';

-- The domain they asked for, and when they asked. It serves nothing until `domain_live`, which is set
-- once its DNS names this chat, so two chats may ask for one domain and only its owner gets it.
ALTER TABLE website_chat ADD COLUMN domain TEXT NOT NULL DEFAULT '';
ALTER TABLE website_chat ADD COLUMN domain_asked TEXT NOT NULL DEFAULT '';
-- When its DNS was right, and when its certificate was too.
ALTER TABLE website_chat ADD COLUMN domain_found TEXT NOT NULL DEFAULT '';
ALTER TABLE website_chat ADD COLUMN domain_live TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX website_chat_domain ON website_chat (domain) WHERE domain_live <> '';
