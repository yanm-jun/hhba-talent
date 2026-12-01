-- Private, account-scoped last-selected report state. No resume text,
-- applicant attributes, posting URL, or browser token is stored here.
CREATE TABLE IF NOT EXISTS hhba_v4_saved_report_view_state(
 phone TEXT NOT NULL REFERENCES hhba_auth_users(phone) ON DELETE CASCADE,
 run_id TEXT NOT NULL CHECK(length(run_id)=64),
 job_hash TEXT NOT NULL CHECK(length(job_hash)=64),
 updated_at TEXT NOT NULL,
 PRIMARY KEY(phone,run_id)
);
CREATE INDEX IF NOT EXISTS idx_hhba_v4_report_view_owner
 ON hhba_v4_saved_report_view_state(phone,updated_at DESC);

-- Earlier match-history records also preserve the last selected job index.
CREATE TABLE IF NOT EXISTS hhba_match_history_view_state(
 phone TEXT NOT NULL REFERENCES hhba_auth_users(phone) ON DELETE CASCADE,
 history_id TEXT NOT NULL CHECK(length(history_id)=36),
 job_index INTEGER NOT NULL CHECK(job_index>=0),
 updated_at TEXT NOT NULL,
 PRIMARY KEY(phone,history_id)
);
