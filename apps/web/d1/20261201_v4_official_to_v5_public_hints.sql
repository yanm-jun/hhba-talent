-- Safe, idempotent public-only backfill. Existing V5 CLOSED tombstones and
-- observations always win; no applicant, score, private research or raw JD.
-- A V4 historical OFFICIAL index is only a source hint to the next user;
-- it does NOT prove that the job remains available on this date.
INSERT INTO hhba_v5_public_source_hints
 (url,company,title,location,source_status,first_seen_at,last_seen_at,
  checked_at,observations,reuse_count)
SELECT url,company,title,location,'UNVERIFIED',checked_at,checked_at,
 checked_at,1,0
FROM hhba_v4_public_job_assets
WHERE kind='OFFICIAL'
 AND length(jd_version_id)=35 AND substr(jd_version_id,1,3)='jd_'
 AND url LIKE 'https://%' AND trim(company)<>'' AND trim(title)<>''
 AND trim(location)<>'' AND checked_at IS NOT NULL
ON CONFLICT(url) DO NOTHING;
