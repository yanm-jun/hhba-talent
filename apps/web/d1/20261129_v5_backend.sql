-- HHBA V5: an entirely independent, owner-scoped, durable single-driver task.
-- No resumes, employer URLs, scores, provider content or bearer tokens in D1.
-- Encrypted report and resume state is stored in private R2 only.
CREATE TABLE IF NOT EXISTS hhba_v5_tasks (
 task_id TEXT PRIMARY KEY,
 owner_hash TEXT NOT NULL CHECK(length(owner_hash)=64),
 state TEXT NOT NULL DEFAULT 'RUNNING' CHECK(state IN ('RUNNING','COMPLETE','CANCELLED')),
 phase TEXT NOT NULL DEFAULT 'PROFILE' CHECK(phase IN ('PROFILE','SEARCH','REPORT','COMPLETE','CANCELLED')),
 input_digest TEXT NOT NULL CHECK(length(input_digest)=64),
 revision INTEGER NOT NULL DEFAULT 0,
 checkpoint_key TEXT,
 last_error_code TEXT,
 failure_streak INTEGER NOT NULL DEFAULT 0,
 last_success_at_ms INTEGER,
 lease_owner TEXT,
 lease_until_ms INTEGER NOT NULL DEFAULT 0,
 created_at_ms INTEGER NOT NULL,
 updated_at_ms INTEGER NOT NULL,
 expires_at_ms INTEGER NOT NULL,
 CHECK((lease_owner IS NULL AND lease_until_ms=0) OR
       (lease_owner IS NOT NULL AND lease_until_ms>0))
);
CREATE INDEX IF NOT EXISTS hhba_v5_tasks_owner
 ON hhba_v5_tasks(owner_hash,created_at_ms DESC);
CREATE UNIQUE INDEX IF NOT EXISTS hhba_v5_one_live_task_per_account
 ON hhba_v5_tasks(owner_hash) WHERE state='RUNNING';
CREATE INDEX IF NOT EXISTS hhba_v5_tasks_due
 ON hhba_v5_tasks(state,lease_until_ms,updated_at_ms);
