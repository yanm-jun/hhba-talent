-- Public-only V5 search-source observations. No applicant IDs, CVs, match scores,
-- personalized reports, model prompts, or official JD claims belong here.
-- A reachable URL is NOT proof of an active vacancy or an official JD.
CREATE TABLE IF NOT EXISTS hhba_v5_public_source_hints (
 url TEXT PRIMARY KEY NOT NULL,
 company TEXT NOT NULL,
 title TEXT NOT NULL,
 location TEXT NOT NULL,
 source_status TEXT NOT NULL DEFAULT 'UNVERIFIED'
  CHECK(source_status IN ('UNVERIFIED','REACHABLE_UNVERIFIED_JD','CLOSED')),
 first_seen_at TEXT NOT NULL,
 last_seen_at TEXT NOT NULL,
 checked_at TEXT,
 observations INTEGER NOT NULL DEFAULT 1 CHECK(observations >= 1),
 reuse_count INTEGER NOT NULL DEFAULT 0 CHECK(reuse_count >= 0)
);
CREATE INDEX IF NOT EXISTS hhba_v5_source_hints_recent
 ON hhba_v5_public_source_hints(last_seen_at DESC);
CREATE INDEX IF NOT EXISTS hhba_v5_source_hints_status
 ON hhba_v5_public_source_hints(source_status,checked_at DESC);
