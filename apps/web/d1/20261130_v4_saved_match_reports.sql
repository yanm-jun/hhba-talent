-- Durable user-owned match reports, independent of the 23-hour V4 task checkpoint.
-- No applicant CV documents, model prompts, API credentials, or public listings
-- are stored here. job_json stores only the validated report (including the
-- user's explicitly consented short resume evidence quotations).
CREATE TABLE IF NOT EXISTS hhba_v4_saved_match_reports (
 run_id TEXT NOT NULL CHECK(length(run_id)=64),
 job_hash TEXT NOT NULL CHECK(length(job_hash)=64),
 phone TEXT NOT NULL REFERENCES hhba_auth_users(phone) ON DELETE CASCADE,
 resume_id TEXT,
 role_hint TEXT NOT NULL DEFAULT '',
 report_rank INTEGER NOT NULL CHECK(report_rank IN (1,2)),
 job_json TEXT NOT NULL CHECK(json_valid(job_json)),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 PRIMARY KEY(run_id,job_hash)
);
CREATE INDEX IF NOT EXISTS hhba_v4_saved_reports_by_owner
 ON hhba_v4_saved_match_reports(phone,resume_id,created_at DESC);
CREATE INDEX IF NOT EXISTS hhba_v4_saved_reports_by_run
 ON hhba_v4_saved_match_reports(phone,run_id);
