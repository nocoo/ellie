-- Refresh tokens moved from KV to D1 so token rotation is atomic and
-- replay of a consumed/revoked token revokes the entire token family.
CREATE TABLE refresh_tokens (
	token_hash TEXT PRIMARY KEY NOT NULL,
	family_id TEXT NOT NULL,
	user_id INTEGER NOT NULL,
	created_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL,
	consumed_at INTEGER,
	revoked_at INTEGER
);

CREATE INDEX idx_refresh_tokens_family ON refresh_tokens(family_id);
CREATE INDEX idx_refresh_tokens_expires ON refresh_tokens(expires_at);
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);
