-- How a website chat looks and what customers can choose in it, as JSON (`Look` in src/chat.ts).
-- '{}' is the look every chat had before this. Its logo and header image are chat_photo rows with
-- chat = 'look'.
ALTER TABLE website_chat ADD COLUMN look TEXT NOT NULL DEFAULT '{}';
