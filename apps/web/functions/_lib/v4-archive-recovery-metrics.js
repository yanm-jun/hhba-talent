// Read-only, private D1 recovery ledger aggregates for administrators.
// No candidate phone, run key, posting URL, job ID, resume or sidecar payload.
const unavailable=()=>({quality:'unavailable',scope:'DURABLE_RETRY_LEDGER_SNAPSHOT_ONLY'});
const safeCount=v=>Number.isSafeInteger(Number(v))&&Number(v)>=0?Number(v):0;
export async function readV4ArchiveRecovery(db,{now=Date.now()}={}){
 if(typeof db?.prepare!=='function'||!Number.isSafeInteger(now)||now<0)
  return unavailable();
 try{
  const row=await db.prepare(`SELECT COUNT(*) AS pending,
   COUNT(DISTINCT run_id) AS impacted_runs,
   COALESCE(SUM(CASE WHEN next_retry_at_ms<=? THEN 1 ELSE 0 END),0) AS due,
   COALESCE(SUM(attempts),0) AS attempts,
   COALESCE(MAX(attempts),0) AS max_attempts,
   COALESCE(SUM(CASE WHEN last_reason='SIDECAR_UNAVAILABLE' THEN 1 ELSE 0 END),0) AS missing_sidecar,
   COALESCE(SUM(CASE WHEN last_reason='SIDECAR_INVALID' THEN 1 ELSE 0 END),0) AS invalid_sidecar,
   COALESCE(SUM(CASE WHEN last_reason='ARCHIVE_WRITE_PENDING' THEN 1 ELSE 0 END),0) AS archive_write_pending,
   MIN(updated_at_ms) AS oldest_sidecar_updated_ms
   FROM hhba_v4_saved_report_retry_backlog`).bind(now).first();
  const age=Number(row?.oldest_sidecar_updated_ms);
  return {
   quality:'collected',
   scope:'CURRENT_D1_BACKFILL_RETRY_LEDGER_NOT_ALL_BACKGROUND_TASKS_OR_FAILURE_RATE',
   pendingSidecars:safeCount(row?.pending),
   impactedRuns:safeCount(row?.impacted_runs),
   dueNow:safeCount(row?.due),
   retryAttemptsRecorded:safeCount(row?.attempts),
   maxAttemptsForOneSidecar:safeCount(row?.max_attempts),
   missingSidecars:safeCount(row?.missing_sidecar),
   invalidSidecars:safeCount(row?.invalid_sidecar),
   archiveWritePending:safeCount(row?.archive_write_pending),
   oldestPendingAgeHours:safeCount(row?.pending)&&Number.isFinite(age)&&age>=0&&age<=now?
    Math.floor((now-age)/3600000):null
  };
 }catch{return unavailable()}
}
