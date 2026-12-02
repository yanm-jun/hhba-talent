-- Opt-in recovery stampede protection. No user IDs, resume text,
-- model prompts, session hashes or payment details.
CREATE TABLE IF NOT EXISTS hhba_v5_recovery_claims (
 task_id TEXT PRIMARY KEY,
 next_attempt_ms INTEGER NOT NULL DEFAULT 0 CHECK(next_attempt_ms>=0),
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0)
);
CREATE INDEX IF NOT EXISTS hhba_v5_recovery_due
 ON hhba_v5_recovery_claims(next_attempt_ms);
