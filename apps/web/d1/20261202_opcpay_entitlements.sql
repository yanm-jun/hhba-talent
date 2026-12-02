-- One-time opcpay 19.90 CNY COUNT package: one match consumes one provider quota.
-- Three document optimizations per successfully-started matching task are
-- local, separately accounted, with atomic limits and immutable recovery IDs.
-- Never put API keys, resumes, access tokens or webhook payloads in these tables.
CREATE TABLE IF NOT EXISTS hhba_opcpay_purchases (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL,
 action_id TEXT NOT NULL,
 sku_id TEXT NOT NULL,
 callback_url TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('NEW','UNKNOWN','READY','FAILED','PAID','REFUNDED')),
 purchase_url TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(user_id,action_id)
);
CREATE INDEX IF NOT EXISTS idx_hhba_opcpay_purchases_user ON hhba_opcpay_purchases(user_id,created_at);
CREATE TABLE IF NOT EXISTS hhba_opcpay_matches (
 task_id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL,
 consumption_id TEXT NOT NULL UNIQUE,
 status TEXT NOT NULL CHECK(status IN ('NEW','UNKNOWN','FAILED','CONFIRMED','STARTED')),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hhba_opcpay_matches_user ON hhba_opcpay_matches(user_id,status,created_at);
CREATE TABLE IF NOT EXISTS hhba_opcpay_edits (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL,
 job_key TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('IN_PROGRESS','COMPLETED','FAILED')),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(user_id,job_key)
);
CREATE INDEX IF NOT EXISTS idx_hhba_opcpay_edits_user ON hhba_opcpay_edits(user_id,status);
