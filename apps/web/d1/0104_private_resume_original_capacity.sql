-- HHBA private resume vault capacity migration (additive to existing users/assets).
-- Apply to HHBA_PNVS_AUTH_DB BEFORE publishing the larger-file upload handler.
-- Take a D1 point-in-time recovery bookmark and verify row counts beforehand.
-- Original PDF/DOCX objects and saved Word revisions remain in private R2.
PRAGMA defer_foreign_keys=ON;
CREATE TABLE hhba_candidate_resumes_capacity_v2 (
 id TEXT PRIMARY KEY,
 phone TEXT NOT NULL REFERENCES hhba_auth_users(phone) ON DELETE CASCADE,
 storage_key TEXT NOT NULL UNIQUE,
 filename TEXT NOT NULL,
 media_type TEXT NOT NULL CHECK(media_type IN (
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
 )),
 size_bytes INTEGER NOT NULL CHECK (
  (media_type='application/pdf' AND size_bytes BETWEEN 1 AND 67108864) OR
  (media_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
   AND size_bytes BETWEEN 1 AND 12582912)
 ),
 sha256 TEXT NOT NULL,
 storage_consent_version TEXT NOT NULL CHECK(storage_consent_version='private-resume-storage-v1'),
 storage_consent_at TEXT NOT NULL,
 created_at TEXT NOT NULL,
 UNIQUE(phone,sha256)
);
INSERT INTO hhba_candidate_resumes_capacity_v2
 (id,phone,storage_key,filename,media_type,size_bytes,sha256,storage_consent_version,storage_consent_at,created_at)
SELECT id,phone,storage_key,filename,media_type,size_bytes,sha256,storage_consent_version,storage_consent_at,created_at
FROM hhba_candidate_resumes;
DROP TABLE hhba_candidate_resumes;
ALTER TABLE hhba_candidate_resumes_capacity_v2 RENAME TO hhba_candidate_resumes;
CREATE INDEX idx_hhba_candidate_resumes_owner_time
 ON hhba_candidate_resumes(phone,created_at DESC);
