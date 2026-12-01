-- Archive storage v2 lifts the obsolete 20-report metadata ceiling.
-- A genuine 21st report must be saved and counted, not dropped or falsified.
-- Keep the old encrypted archive metadata table intact/readable for rollback.
CREATE TABLE IF NOT EXISTS hhba_v5_report_archives_v2 (
 task_id TEXT PRIMARY KEY,
 owner_hash TEXT NOT NULL CHECK(length(owner_hash)=64),
 snapshot_key TEXT NOT NULL,
 report_count INTEGER NOT NULL CHECK(report_count>=1),
 archived_at_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS hhba_v5_report_archives_v2_owner
 ON hhba_v5_report_archives_v2(owner_hash,archived_at_ms DESC,task_id DESC);
