-- V5: opt-in long-term private report archive. No resume text, JD content,
-- scores, bearer tokens or source URLs appear in SQL metadata.
CREATE TABLE IF NOT EXISTS hhba_v5_report_archives (
 task_id TEXT PRIMARY KEY,
 owner_hash TEXT NOT NULL CHECK(length(owner_hash)=64),
 snapshot_key TEXT NOT NULL,
 report_count INTEGER NOT NULL CHECK(report_count BETWEEN 1 AND 20),
 archived_at_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS hhba_v5_report_archives_owner
 ON hhba_v5_report_archives(owner_hash,archived_at_ms DESC);
