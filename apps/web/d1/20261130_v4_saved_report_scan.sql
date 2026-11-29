-- Bounded resume-report recovery progress: metadata only, never resume content.
CREATE TABLE IF NOT EXISTS hhba_v4_saved_report_scan_state(
 run_id TEXT PRIMARY KEY CHECK(length(run_id)=64),
 phone TEXT NOT NULL REFERENCES hhba_auth_users(phone) ON DELETE CASCADE,
 cursor_ms INTEGER NOT NULL DEFAULT 0,
 cursor_key TEXT NOT NULL DEFAULT '',
 updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS hhba_v4_saved_report_scan_owner ON hhba_v4_saved_report_scan_state(phone);
