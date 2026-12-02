-- Only one unstarted charge intent per candidate across V4 and V5.
-- Prevents two browser tabs racing to consume separate paid quotas before an
-- exclusive V5 task slot has been durably created. Existing STARTED tasks and
-- repeated purchases remain unlimited. Requires existing duplicate check.
CREATE UNIQUE INDEX IF NOT EXISTS idx_hhba_opcpay_one_pending_per_user
ON hhba_opcpay_matches(user_id)
WHERE status IN ('NEW','UNKNOWN','CONFIRMED');
