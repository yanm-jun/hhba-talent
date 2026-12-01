-- V5 report delivery counters without applicant text or job details.
-- Apply to the AUTH D1 database before releasing code that reports these.
CREATE TABLE IF NOT EXISTS hhba_v5_delivery_observability (
 task_id TEXT PRIMARY KEY NOT NULL REFERENCES hhba_v5_tasks(task_id) ON DELETE CASCADE,
 qualified_reports INTEGER NOT NULL DEFAULT 0 CHECK(qualified_reports BETWEEN 0 AND 21),
 last_report_at_ms INTEGER NOT NULL DEFAULT 0
);
