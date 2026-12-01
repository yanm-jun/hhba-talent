-- Shared *public verified* job identity. Only independently checked
-- official JD postings can create entries. No person/resume/prompt/score data.
-- A normalized employer name is a grouping key, NOT a legal entity certificate.
CREATE TABLE IF NOT EXISTS hhba_public_employer_entities (
 employer_id TEXT PRIMARY KEY CHECK(length(employer_id)=68 AND substr(employer_id,1,4)='emp_'),
 canonical_label TEXT NOT NULL,
 display_name TEXT NOT NULL,
 evidence_class TEXT NOT NULL DEFAULT 'VERIFIED_POSTING_EMPLOYER_LABEL'
  CHECK(evidence_class='VERIFIED_POSTING_EMPLOYER_LABEL'),
 first_seen_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS hhba_public_posting_entities (
 posting_id TEXT PRIMARY KEY CHECK(length(posting_id)=69 AND substr(posting_id,1,5)='post_'),
 employer_id TEXT NOT NULL REFERENCES hhba_public_employer_entities(employer_id),
 canonical_url TEXT NOT NULL UNIQUE,
 title TEXT NOT NULL,
 location TEXT NOT NULL,
 first_seen_at TEXT NOT NULL,
 last_verified_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hhba_public_postings_by_employer
 ON hhba_public_posting_entities(employer_id,last_verified_at DESC);
CREATE TABLE IF NOT EXISTS hhba_public_posting_jd_versions (
 posting_id TEXT NOT NULL REFERENCES hhba_public_posting_entities(posting_id),
 jd_version_id TEXT NOT NULL CHECK(length(jd_version_id)=35 AND substr(jd_version_id,1,3)='jd_'),
 first_verified_at TEXT NOT NULL,
 last_verified_at TEXT NOT NULL,
 PRIMARY KEY(posting_id,jd_version_id)
);
CREATE INDEX IF NOT EXISTS idx_hhba_public_jd_versions_recent
 ON hhba_public_posting_jd_versions(last_verified_at DESC);
