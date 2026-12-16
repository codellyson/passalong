-- What the reader made of a customer's request (docs/REQUESTS.md §5). Suggestions only: none of it
-- decides anything, and the app's own `type` wins over `kind`.
ALTER TABLE request ADD COLUMN kind TEXT NOT NULL DEFAULT ''
  CHECK (kind IN ('', 'feature', 'bug', 'question', 'junk', 'unsure'));
ALTER TABLE request ADD COLUMN why TEXT NOT NULL DEFAULT '';
-- The topic it looks the same as. Not a foreign key: that topic may be joined, closed or deleted.
ALTER TABLE request ADD COLUMN like_id TEXT NOT NULL DEFAULT '';

-- How many requests were read for a product today. A count of its own, so deleting one gives none back.
CREATE TABLE product_reads (
  project_id TEXT PRIMARY KEY REFERENCES project(id) ON DELETE CASCADE,
  day        TEXT NOT NULL,
  n          INTEGER NOT NULL
);

-- What a person said it is, which wins over the app and the reader.
ALTER TABLE topic ADD COLUMN kind TEXT NOT NULL DEFAULT ''
  CHECK (kind IN ('', 'feature', 'bug', 'question', 'junk'));
