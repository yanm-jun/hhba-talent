// Background-only repair for reports that were completed before the new
// durable archive was deployed. Consumes *already saved* encrypted job sidecars;
// never calls any LLM, explores URLs, or reads an unrelated account.
import {sha256Hex} from './real-auth.js';
import {v4ArchiveReportDeliveryLimit} from './v4-curated-reports.js';
import {readMatchTask} from './v4-match-checkpoint-storage.js';
import {archiveAcceptedV4Report,savedV4ReportRunId,acceptedV4Report}
 from './v4-saved-match-reports.js';

const digest=/^[a-f0-9]{64}$/;
const resultKey=(taskKey,generation,jobKey,revision)=>
 sha256Hex(JSON.stringify(['HHBA_V4_INDEPENDENT_JOB_RESULT_V1',
  taskKey,generation,'reporting',jobKey,revision]));
const newer=(row,current)=>row.updated_at_ms>current.ms||
 row.updated_at_ms===current.ms&&row.job_key>current.key;
const safeReason=new Set(['SIDECAR_UNAVAILABLE','SIDECAR_INVALID','ARCHIVE_WRITE_PENDING']);
async function deferBackfill(db,{runId,phone,row,reason,now}){
 if(!safeReason.has(reason))throw Error('MATCH_REPORT_SCAN_REASON_INVALID');
 const attempts=Math.max(0,Number(row.attempts)||0);
 const after=Math.min(3600000,60000*2**Math.min(5,attempts));
 const result=await db.prepare(
  'INSERT INTO hhba_v4_saved_report_retry_backlog '+
  '(run_id,phone,job_key,revision,updated_at_ms,attempts,next_retry_at_ms,last_reason) '+
  'VALUES(?,?,?,?,?,1,?,?) '+
  'ON CONFLICT(run_id,phone,job_key,revision) DO UPDATE SET '+
  'attempts=hhba_v4_saved_report_retry_backlog.attempts+1,'+
  'next_retry_at_ms=excluded.next_retry_at_ms,last_reason=excluded.last_reason'
 ).bind(runId,phone,row.job_key,row.revision,row.updated_at_ms,now+after,reason).run();
 if(result?.success!==true)throw Error('MATCH_REPORT_SCAN_RETRY_LEDGER_WRITE_FAILED');
}
export async function backfillCompletedV4Reports(env,{
 phone,taskKey,generation,resumeId=null,roleHint='',maxPerPass=4,
 read=readMatchTask,now=Date.now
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
 const at=now();
 // Retrying old failures never starves discovery of newer completed sidecars:
 // reserve at least one fresh scan slot even when several retries are due.
 let retries=[],retryReady=true;
 try{
  const r=await db.prepare(
   'SELECT job_key,revision,updated_at_ms,attempts FROM hhba_v4_saved_report_retry_backlog '+
   'WHERE run_id=? AND phone=? AND next_retry_at_ms<=? '+
   'ORDER BY next_retry_at_ms,updated_at_ms,job_key LIMIT ?'
  ).bind(runId,phone,at,Math.max(1,Math.floor(limit/2))).all();
  if(!Array.isArray(r?.results))throw Error('MATCH_REPORT_RETRY_ROWS_UNAVAILABLE');
  retries=r.results.map(x=>({...x,retry:true}));
 }catch{
  // Deployments without the additive migration still handle successful
  // reads, but MUST NOT advance past a missing sidecar and lose paid work.
  retryReady=false;
 }
 const remaining=Math.max(1,limit-retries.length);
 const data=await db.prepare(
  "SELECT job_key,revision,updated_at_ms FROM hhba_v4_job_work_queue "+
  "WHERE task_key=? AND generation=? AND lane='reporting' AND state='COMPLETED' "+
  'AND (updated_at_ms>? OR (updated_at_ms=? AND job_key>?)) '+
  'ORDER BY updated_at_ms,job_key LIMIT ?'
 ).bind(taskKey,generation,cursor.ms,cursor.ms,cursor.key,remaining).all();
 let scanned=0,saved=0;
 for(const row of [...retries,...(data?.results||[])]){
  if(!digest.test(row.job_key)||!digest.test(row.revision)||
     (!row.retry&&!newer(row,cursor)))continue;
  const key=await resultKey(taskKey,generation,row.job_key,row.revision);
  let reason=null,stored=null;
  try{stored=await read(env,key);}catch{reason='SIDECAR_UNAVAILABLE';}
  const matches=stored?.kind==='V4_INDEPENDENT_JOB_V1'&&
   stored.complete===true&&stored.generation===generation&&
   stored.lane==='reporting'&&stored.job_key===row.job_key&&
   stored.revision===row.revision&&
   stored.source_url===(stored.job?.research_candidate_url||stored.job?.official_url);
  if(!reason&&!matches)reason=stored?'SIDECAR_INVALID':'SIDECAR_UNAVAILABLE';
  if(!reason&&acceptedV4Report(stored.job)){
   try{
    const result=await archiveAcceptedV4Report(db,{
     phone,taskKey,generation,resumeId,roleHint,job:stored.job,
     deliveryLimit:v4ArchiveReportDeliveryLimit(stored.checkpoint)
    });
    if(result.saved)saved++;
    else if(result.limitReached!==true)reason='ARCHIVE_WRITE_PENDING';
   }catch{reason='ARCHIVE_WRITE_PENDING'}
  }else if(!reason&&
   !(stored.job?.report_status==='DECLINED'&&stored.job?.curated_suitable===false)){
   reason='SIDECAR_INVALID';
  }
  if(reason){
   if(!retryReady)throw Error('MATCH_REPORT_SCAN_RETRY_LEDGER_NOT_READY');
   await deferBackfill(db,{runId,phone,row,reason,now:at});
   console.warn('HHBA_V4_BACKFILL_REPORT_DEFERRED',reason);
  }else if(row.retry){
   const deleted=await db.prepare(
    'DELETE FROM hhba_v4_saved_report_retry_backlog '+
    'WHERE run_id=? AND phone=? AND job_key=? AND revision=?'
   ).bind(runId,phone,row.job_key,row.revision).run();
   if(deleted?.success!==true)throw Error('MATCH_REPORT_SCAN_RETRY_LEDGER_DELETE_FAILED');
  }
  if(!row.retry){
   // Cursor only advances AFTER a successful archive, a safe terminal
   // exclusion or a durable retry-ledger write for an unavailable sidecar.
   const updated=await db.prepare(
    'INSERT INTO hhba_v4_saved_report_scan_state(run_id,phone,cursor_ms,cursor_key,updated_at) '+
    'VALUES(?,?,?,?,?) ON CONFLICT(run_id) DO UPDATE SET '+
    'cursor_ms=excluded.cursor_ms,cursor_key=excluded.cursor_key,updated_at=excluded.updated_at '+
    'WHERE hhba_v4_saved_report_scan_state.phone=excluded.phone '+
    'AND (excluded.cursor_ms>hhba_v4_saved_report_scan_state.cursor_ms OR '+
    '(excluded.cursor_ms=hhba_v4_saved_report_scan_state.cursor_ms AND '+
    'excluded.cursor_key>hhba_v4_saved_report_scan_state.cursor_key))'
   ).bind(runId,phone,row.updated_at_ms,row.job_key,new Date(at).toISOString()).run();
   if(updated?.success!==true)throw Error('MATCH_REPORT_SCAN_CURSOR_WRITE_FAILED');
   cursor.ms=row.updated_at_ms;cursor.key=row.job_key;
  }
  scanned++;
 }
 return {scanned,saved};
}
