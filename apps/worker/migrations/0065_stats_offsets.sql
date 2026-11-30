-- 0065_stats_offsets.sql — Persist historical counter offsets so calibrate
-- run_stats / apply_real preserve archived/purged counts automatically.

INSERT OR IGNORE INTO settings (key, value, type, updated_at)
VALUES
  (
    'stats.offset.total_threads',
    CAST(MAX(0, COALESCE((SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'stats.total_threads'), 0) - (SELECT COUNT(*) FROM threads)) AS TEXT),
    'number',
    CAST(strftime('%s', 'now') AS INTEGER)
  ),
  (
    'stats.offset.total_posts',
    CAST(MAX(0, COALESCE((SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'stats.total_posts'), 0) - (SELECT COUNT(*) FROM posts)) AS TEXT),
    'number',
    CAST(strftime('%s', 'now') AS INTEGER)
  ),
  (
    'stats.offset.total_members',
    CAST(MAX(0, COALESCE((SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'stats.total_members'), 0) - (SELECT COUNT(*) FROM users)) AS TEXT),
    'number',
    CAST(strftime('%s', 'now') AS INTEGER)
  );
