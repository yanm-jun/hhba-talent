-- Anonymous aggregate latency/cached-token observations, no prompts or task IDs.
-- Apply to the METRICS (JD) D1 database. Buckets approximate P50/P95.
CREATE TABLE IF NOT EXISTS hhba_v5_provider_latency_buckets (
 day TEXT NOT NULL,stage TEXT NOT NULL,outcome TEXT NOT NULL,
 ceiling_ms INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,
 known_cached_input_tokens INTEGER NOT NULL DEFAULT 0,
 cache_usage_reported_calls INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(day,stage,outcome,ceiling_ms)
);
CREATE INDEX IF NOT EXISTS idx_hhba_v5_latency_day ON hhba_v5_provider_latency_buckets(day);
