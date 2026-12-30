-- Guides customers read in the chat (docs/REQUESTS.md §4c): the version of a project's document
-- somebody chose to show, under the name it had then. The document can go on changing; customers
-- see this one until a person shows a newer one. The words themselves are the revision's.
CREATE TABLE chat_guide (
  document_id TEXT PRIMARY KEY REFERENCES document(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  title TEXT NOT NULL,
  -- When it was first shown, which is the order customers see guides in.
  created TEXT NOT NULL,
  updated TEXT NOT NULL
);
