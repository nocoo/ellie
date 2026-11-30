-- 0064_threads_fts_external_content.sql — Rebuild threads_fts as an
-- external-content FTS5 table indexing only visible threads (sticky >= 0).
-- Eliminates threads_fts_content duplication and excludes hidden/placeholder
-- threads from the inverted index.

DROP TRIGGER IF EXISTS threads_fts_ai;
DROP TRIGGER IF EXISTS threads_fts_ad;
DROP TRIGGER IF EXISTS threads_fts_au;
DROP TRIGGER IF EXISTS threads_fts_au_del;
DROP TRIGGER IF EXISTS threads_fts_au_ins;
DROP TABLE IF EXISTS threads_fts;

CREATE VIRTUAL TABLE threads_fts USING fts5(
  subject,
  content='threads',
  content_rowid='id',
  tokenize='unicode61'
);

INSERT INTO threads_fts(rowid, subject)
  SELECT id, subject FROM threads WHERE sticky >= 0;

CREATE TRIGGER threads_fts_ai AFTER INSERT ON threads WHEN new.sticky >= 0 BEGIN
  INSERT INTO threads_fts(rowid, subject) VALUES (new.id, new.subject);
END;

CREATE TRIGGER threads_fts_ad AFTER DELETE ON threads WHEN old.sticky >= 0 BEGIN
  INSERT INTO threads_fts(threads_fts, rowid, subject) VALUES ('delete', old.id, old.subject);
END;

CREATE TRIGGER threads_fts_au_del AFTER UPDATE OF subject, sticky ON threads
  WHEN old.sticky >= 0 AND (new.sticky < 0 OR new.subject != old.subject)
BEGIN
  INSERT INTO threads_fts(threads_fts, rowid, subject) VALUES ('delete', old.id, old.subject);
END;

CREATE TRIGGER threads_fts_au_ins AFTER UPDATE OF subject, sticky ON threads
  WHEN new.sticky >= 0 AND (old.sticky < 0 OR new.subject != old.subject)
BEGIN
  INSERT INTO threads_fts(rowid, subject) VALUES (new.id, new.subject);
END;
