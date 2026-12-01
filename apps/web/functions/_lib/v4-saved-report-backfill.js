// Background-only repair for reports that were completed before the new
// durable archive was deployed. Consumes *already saved* encrypted job sidecars;
// never calls any LLM, explores URLs, or reads an unrelated account.
import {sha256Hex} from './real-auth.js';
import {v4TaskTargets,v4ReportDeliveryLimit} from './v4-curated-reports.js';
import {readMatchTask} from './v4-match-checkpoint-storage.js';
import {archiveAcceptedV4Report,savedV4ReportRunId,acceptedV4Report}
 from './v4-saved-match-reports.js';

const digest=/^[a-f0-9]{64}$/;
const resultKey=(taskKey,generation,jobKey,revision)=>
 sha256Hex(JSON.stringify(['HHBA_V4_INDEPENDENT_JOB_RESULT_V1',
  taskKey,generation,'reporting',jobKey,revision]));
const newer=(row,current)=>row.updated_at_ms>current.ms||
 row.updated_at_ms===current.ms&&row.job_key>current.key;
export async function backfillCompletedV4Reports(env,{
 phone,taskKey,generation,resumeId=null,roleHint='',maxPerPass=4,read=readMatchTask
}={}){
 if(typeof phone!=='string'||!phone||!digest.test(taskKey)||
  !Number.isSafeInteger(generation)||generation<0)return {scanned:0,saved:0};
 const db=env?.HHBA_PNVS_AUTH_DB;
 if(typeof db?.prepare!=='function'||typeof env?.HHBA_PRIVATE_RESUMES?.get!=='function')
  return {scanned:0,saved:0};
 const runId=await savedV4ReportRunId(taskKey,generation);
 const current=await db.prepare(
  'SELECT cursor_ms,cursor_key FROM hhba_v4_saved_report_scan_state WHERE run_id=? AND phone=?'
 ).bind(runId,phone).first();
 const cursor={ms:Math.max(0,Number(current?.cursor_ms)||0),key:current?.cursor_key||''};
 const limit=Math.max(1,Math.min(6,Number.isSafeInteger(maxPerPass)?maxPerPass:4));
 const data=await db.prepare(
  "SELECT job_key,revision,updated_at_ms FROM hhba_v4_job_work_queue "+
  "WHERE task_key=? AND generation=? AND lane='reporting' AND state='COMPLETED' "+
  'AND (updated_at_ms>? OR (updated_at_ms=? AND job_key>?)) '+
  'ORDER BY updated_at_ms,job_key LIMIT ?'
 ).bind(taskKey,generation,cursor.ms,cursor.ms,cursor.key,limit).all();
 let scanned=0,saved=0;
 for(const row of data?.results||[]){
  if(!digest.test(row.job_key)||!digest.test(row.revision)||!newer(row,cursor))continue;
  const key=await resultKey(taskKey,generation,row.job_key,row.revision);
  const stored=await read(env,key);
  if(stored?.kind==='V4_INDEPENDENT_JOB_V1'&&
   stored.complete===true&&stored.generation===generation&&
   stored.lane==='reporting'&&stored.job_key===row.job_key&&
   stored.revision===row.revision&&
   stored.source_url===(stored.job?.research_candidate_url||stored.job?.official_url)&&
   acceptedV4Report(stored.job)){
   const result=await archiveAcceptedV4Report(db,{
    phone,taskKey,generation,resumeId,roleHint,job:stored.job,
    deliveryLimit:v4TaskTargets(stored.checkpoint).employerDriven?
     v4ReportDeliveryLimit(stored.checkpoint):null
   });
   if(result.saved)saved++;
  }
  // Advance only after a successful archive or a terminal, unusable
  // completion; failure preserves this cursor for a later bounded retry.
  const updated=await db.prepare(
   'INSERT INTO hhba_v4_saved_report_scan_state(run_id,phone,cursor_ms,cursor_key,updated_at) '+
   'VALUES(?,?,?,?,?) ON CONFLICT(run_id) DO UPDATE SET '+
   'cursor_ms=excluded.cursor_ms,cursor_key=excluded.cursor_key,updated_at=excluded.updated_at '+
   'WHERE hhba_v4_saved_report_scan_state.phone=excluded.phone '+
   'AND (excluded.cursor_ms>hhba_v4_saved_report_scan_state.cursor_ms OR '+
   '(excluded.cursor_ms=hhba_v4_saved_report_scan_state.cursor_ms AND '+
   'excluded.cursor_key>hhba_v4_saved_report_scan_state.cursor_key))'
  ).bind(runId,phone,row.updated_at_ms,row.job_key,new Date().toISOString()).run();
  if(updated?.success!==true)throw Error('MATCH_REPORT_SCAN_CURSOR_WRITE_FAILED');
  cursor.ms=row.updated_at_ms;cursor.key=row.job_key;
  scanned++;
 }
 return {scanned,saved};
}
