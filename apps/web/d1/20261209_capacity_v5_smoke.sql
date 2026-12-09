-- Preview-only telemetry for synthetic V5 admission pressure tests.
-- Apply ONLY to hhba-pnvs-auth-staging-20261103, never production.
CREATE TABLE IF NOT EXISTS hhba_capacity_v5_smoke_events (
 event_id TEXT PRIMARY KEY,
 run_id TEXT NOT NULL,
 outcome TEXT NOT NULL CHECK(outcome IN ('ADMITTED','CAPACITY')),
 created_at_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS hhba_capacity_v5_smoke_events_run
 ON hhba_capacity_v5_smoke_events(run_id,created_at_ms);
