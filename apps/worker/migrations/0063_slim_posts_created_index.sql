-- 0063_slim_posts_created_index.sql — Convert idx_posts_created to a partial
-- index starting at 2024-01-01T00:00:00Z (1704067200). Separated from 0062 so
-- scanning the posts table runs in its own migration step on D1.

DROP INDEX IF EXISTS idx_posts_created;
CREATE INDEX idx_posts_created
  ON posts(created_at DESC)
  WHERE created_at >= 1704067200;

PRAGMA optimize;
