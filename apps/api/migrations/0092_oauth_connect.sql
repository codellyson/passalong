-- An app connecting one team (scope `connect`, see CONNECT_SCOPE in src/oauth.ts): which team the
-- person picked and where its app channel will post, as JSON. Read once, when the code is redeemed
-- for the team's inbound key and the channel's secret. Empty for every other code.
ALTER TABLE oauth_code ADD COLUMN connect TEXT NOT NULL DEFAULT '';
