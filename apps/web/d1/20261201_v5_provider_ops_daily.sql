-- V5 model-stage aggregate only: never persist private task IDs, resume
-- text, prompts, job URLs or session/account identifiers.
CREATE TABLE IF NOT EXISTS hhba_v5_provider_ops_daily (
 day TEXT NOT NULL,
 stage TEXT NOT NULL CHECK(stage IN ('resume-profile','job-discovery','reference-report')),
 outcome TEXT NOT NULL CHECK(outcome IN ('SUCCESS','ERROR')),
 error_code TEXT NOT NULL DEFAULT '-',
 attempts INTEGER NOT NULL DEFAULT 0,
 total_elapsed_ms INTEGER NOT NULL DEFAULT 0,
 max_elapsed_ms INTEGER NOT NULL DEFAULT 0,
 known_input_tokens INTEGER NOT NULL DEFAULT 0,
 known_output_tokens INTEGER NOT NULL DEFAULT 0,
 usage_unknown_attempts INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(day,stage,outcome,error_code)
);
CREATE INDEX IF NOT EXISTS idx_hhba_v5_provider_ops_day ON hhba_v5_provider_ops_daily(day);
