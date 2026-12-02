-- Optional, fail-closed global V5 paid-executor admission pool.
-- Apply BEFORE enabling HHBA_V5_ADMISSION_ENABLED=1 in Pages production.
-- Only opaque task IDs, owner-lease UUIDs and expiry times are stored here.
CREATE TABLE IF NOT EXISTS hhba_v5_admission_slots(
 slot_id INTEGER PRIMARY KEY CHECK(slot_id BETWEEN 1 AND 64),
 task_id TEXT,
 lease_owner TEXT,
 lease_until_ms INTEGER NOT NULL DEFAULT 0,
 CHECK((task_id IS NULL AND lease_owner IS NULL AND lease_until_ms=0) OR
       (task_id IS NOT NULL AND lease_owner IS NOT NULL AND lease_until_ms>0))
);
WITH RECURSIVE ids(n) AS (
 SELECT 1 UNION ALL SELECT n+1 FROM ids WHERE n<64
) INSERT OR IGNORE INTO hhba_v5_admission_slots(slot_id)
 SELECT n FROM ids;
