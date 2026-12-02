-- Temporary paid-start reservations. Avoiding a new research task when
-- backlog capacity is exhausted prevents 23-hour expiry from being amplified
-- by unlimited accepted paid tasks. RUNNING task metadata remains in the V5
-- task table; this gate only holds an atomic admission seat during creation.
CREATE TABLE IF NOT EXISTS hhba_v5_start_reservations (
 task_id TEXT PRIMARY KEY,
 owner_hash TEXT NOT NULL UNIQUE CHECK(length(owner_hash)=64),
 expires_at_ms INTEGER NOT NULL CHECK(expires_at_ms>=0)
);
CREATE INDEX IF NOT EXISTS hhba_v5_start_reservations_expiry
 ON hhba_v5_start_reservations(expires_at_ms);
