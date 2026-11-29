-- The Workflow guardian stores stage identifiers only; no resume, token or applicant data.
-- Existing instances are NULL until a safe Cloudflare metadata-only backfill.
ALTER TABLE match_watchdog_instances ADD COLUMN stage_lane TEXT CHECK(stage_lane IN ('discovery','verification','reporting') OR stage_lane IS NULL);
CREATE INDEX IF NOT EXISTS match_watchdog_due_lane ON match_watchdog_instances(next_check,stage_lane);
