-- HHBA opcpay edit operations v2. Additive migration: original edit table retained.
-- Three separate user-initiated AI optimizations per paid deep match, even on
-- the same job; batches and signed resume continuations reuse one operation.
-- Fenced lease prevents delayed older worker responses from completing a newer retry.
CREATE TABLE IF NOT EXISTS hhba_opcpay_edit_operations (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL,
 operation_key TEXT NOT NULL,
 lease_id TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('IN_PROGRESS','PARTIAL','COMPLETED','FAILED')),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(user_id,operation_key)
);
CREATE INDEX IF NOT EXISTS idx_hhba_opcpay_edits_v2_user ON hhba_opcpay_edit_operations(user_id,status);
