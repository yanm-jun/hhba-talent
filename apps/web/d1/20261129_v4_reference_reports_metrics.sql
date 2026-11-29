-- Add an independent, anonymous success counter for FIRST AI reference
-- reports. Existing completed_reports retains its original meaning:
-- independently validated FORMAL reports only.
-- This migration is applied exactly once to HHBA_METRICS_DB before deploying
-- the code that uses the new column. Existing counter rows retain defaults.
ALTER TABLE hhba_v4_job_ops_daily ADD COLUMN reference_reports INTEGER NOT NULL DEFAULT 0;
