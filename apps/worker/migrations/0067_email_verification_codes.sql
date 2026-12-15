-- Email verification codes and send locks moved from KV to D1 so
-- attempt counting, lockout, and one-time consumption are atomic.
CREATE TABLE email_verification_codes (
	user_id INTEGER PRIMARY KEY NOT NULL,
	code_hmac TEXT NOT NULL,
	pending_email TEXT NOT NULL,
	pending_email_normalized TEXT NOT NULL,
	attempts INTEGER NOT NULL DEFAULT 0,
	expires_at INTEGER NOT NULL,
	last_sent_at INTEGER NOT NULL,
	locked_at INTEGER,
	consumed_at INTEGER
);

CREATE INDEX idx_email_verification_codes_expires ON email_verification_codes(expires_at);

CREATE TABLE email_verification_send_locks (
	user_id INTEGER PRIMARY KEY NOT NULL,
	expires_at INTEGER NOT NULL
);
