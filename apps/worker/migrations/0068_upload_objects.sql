-- Track R2 uploads in D1 for per-user quota enforcement, owner-gated
-- pending-to-committed association, and expired orphan cleanup.
CREATE TABLE upload_objects (
	object_key TEXT PRIMARY KEY NOT NULL,
	owner_user_id INTEGER NOT NULL,
	purpose TEXT NOT NULL,
	size_bytes INTEGER NOT NULL,
	content_type TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'pending',
	target_type TEXT,
	target_id INTEGER,
	created_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL,
	committed_at INTEGER
);

CREATE INDEX idx_upload_objects_owner_status ON upload_objects(owner_user_id, status, purpose);
CREATE INDEX idx_upload_objects_pending_expires ON upload_objects(status, expires_at) WHERE status = 'pending';
