-- Private international identity store. Never apply to the job asset database.
CREATE TABLE IF NOT EXISTS international_accounts(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS international_login_links(token_hash TEXT PRIMARY KEY,email TEXT NOT NULL,expires_at INTEGER NOT NULL,consumed_at INTEGER);
CREATE INDEX IF NOT EXISTS intl_link_expiry ON international_login_links(expires_at);
CREATE TABLE IF NOT EXISTS international_sessions(token_hash TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES international_accounts(id) ON DELETE CASCADE,expires_at INTEGER NOT NULL,revoked_at INTEGER);
CREATE INDEX IF NOT EXISTS intl_session_expiry ON international_sessions(expires_at);
CREATE TABLE IF NOT EXISTS international_auth_limits(scope TEXT NOT NULL,subject_hash TEXT NOT NULL,window INTEGER NOT NULL,count INTEGER NOT NULL CHECK(count>0),PRIMARY KEY(scope,subject_hash,window));
CREATE INDEX IF NOT EXISTS intl_limit_expiry ON international_auth_limits(window);
