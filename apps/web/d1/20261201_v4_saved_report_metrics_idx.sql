-- Additive, idempotent index for authorized aggregate delivery metrics.
-- No applicant data is copied, serialized or exported.
-- Depends on 20261130_v4_saved_match_reports.sql.
CREATE INDEX IF NOT EXISTS hhba_v4_saved_reports_metrics_created
 ON hhba_v4_saved_match_reports(created_at,run_id);
