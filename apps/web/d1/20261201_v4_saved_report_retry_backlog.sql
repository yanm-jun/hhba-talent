-- Retry ledger for completed report sidecars temporarily unavailable in R2.
-- Keep only account-scoped content-free keys, dates and retry counts;
-- never persist resume text, applicant evidence or complete AI output.
CREATE TABLE IF NOT EXISTS hhba_v4_saved_report_retry_backlog(
 run_id TEXT NOT NULL CHECK(length(run_id)=64),
 phone TEXT NOT NULL REFERENCES hhba_auth_users(phone) ON DELETE CASCADE,
 job_key TEXT NOT NULL CHECK(length(job_key)=64),
 revision TEXT NOT NULL CHECK(length(revision)=64),
 updated_at_ms INTEGER NOT NULL CHECK(updated_at_ms>=0),
 attempts INTEGER NOT NULL DEFAULT 1 CHECK(attempts>=1),
 next_retry_at_ms INTEGER NOT NULL CHECK(next_retry_at_ms>=0),
 last_reason TEXT NOT NULL CHECK(last_reason IN ('SIDECAR_UNAVAILABLE','SIDECAR_INVALID','ARCHIVE_WRITE_PENDING')),
 PRIMARY KEY(run_id,phone,job_key,revision)
);
CREATE INDEX IF NOT EXISTS idx_hhba_saved_report_retry_due
 ON hhba_v4_saved_report_retry_backlog(run_id,phone,next_retry_at_ms);
