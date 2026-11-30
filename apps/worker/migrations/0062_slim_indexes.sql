-- 0062_slim_indexes.sql — Drop unused indexes and convert high-selectivity /
-- time-trend indexes to partial indexes to reclaim D1 storage.

DROP INDEX IF EXISTS idx_posts_forum_created;
DROP INDEX IF EXISTS idx_threads_last_poster_id;

DROP INDEX IF EXISTS idx_threads_sticky;
CREATE INDEX idx_threads_sticky
  ON threads(sticky, last_post_at DESC, id DESC)
  WHERE sticky > 0;

DROP INDEX IF EXISTS idx_threads_forum_type;
CREATE INDEX idx_threads_forum_type
  ON threads(forum_id, type_id, last_post_at DESC, id DESC)
  WHERE sticky >= 0 AND type_id > 0;

DROP INDEX IF EXISTS idx_threads_created;
CREATE INDEX idx_threads_created
  ON threads(created_at DESC)
  WHERE created_at >= 1704067200;

DROP INDEX IF EXISTS idx_users_reg_date;
CREATE INDEX idx_users_reg_date
  ON users(reg_date)
  WHERE reg_date >= 1704067200;

PRAGMA optimize;
