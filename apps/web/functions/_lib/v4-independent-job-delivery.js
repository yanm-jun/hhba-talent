// Read-only delivery of newly COMPLETED independent job results. Called only
// after the existing managed match endpoint has authenticated the exact user,
// task and active generation. No job text or resume is written to D1.
import {sha256Hex} from './real-auth.js';
import {candidateRevision} from './v4-research-pipeline.js';
import {reportWorkRevision,referenceWorkRevision} from './v4-job-work-queue.js';
import {v4ReportFirstTask} from './v4-curated-reports.js';
import {independentJobKey} from './v4-job-executor.js';
import {locateV4ClaimCandidate} from './v4-job-locator.js';
import {readMatchTask} from './v4-match-checkpoint-storage.js';

const safeKey=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const itemUrl=x=>x?.research_candidate_url||x?.official_url||x?.url||'';
export const v4JobDeltaCursor=(value)=>{
 if(!value||!Number.isSafeInteger(value.ms)||value.ms<0||!['verification','reporting',''].includes(value.lane)||
   typeof value.key!=='string'||value.key.length>64||value.key!==''&&!safeKey(value.key))return {ms:0,lane:'',key:''};
 return {ms:value.ms,lane:value.lane,key:value.key};
};
export function v4CompactProgress(progress,previousStamp){
 if(!progress||typeof previousStamp!=='string'||!previousStamp)return progress;
 const stamp=progress.delivery_stamp;
 const key=stamp&&Number.isSafeInteger(stamp.phase_started_at)&&Number.isSafeInteger(stamp.version)?stamp.phase_started_at+':'+stamp.version:null;
 if(!key||previousStamp!==key)return progress;
 const {jobs,job_events,...metadata}=progress;
 return metadata; // unchanged snapshots still include fresh heartbeat/activity
}
// Truthful independent-worker liveness for a sleeping master Workflow.
// The master's 2-5 minute durable WAIT_JOBS sleep is NOT evidence that
// independent verification/report jobs stopped. Report real, refreshed D1
// leases without fabricating a heartbeat or touching encrypted CV data.
export async function v4IndependentJobRuntime(env,taskKey,generation,{now=Date.now()}={}){
 if(!safeKey(taskKey)||!Number.isSafeInteger(generation)||generation<0||
    !env?.HHBA_PNVS_AUTH_DB?.prepare)return null;
 const row=await env.HHBA_PNVS_AUTH_DB.prepare(
  "SELECT COUNT(*) AS outstanding,"+
  " SUM(CASE WHEN state='LEASED' AND lease_until_ms>? AND updated_at_ms>? THEN 1 ELSE 0 END) AS active,"+
  " MAX(CASE WHEN state='LEASED' AND lease_until_ms>? AND updated_at_ms>? THEN updated_at_ms ELSE 0 END) AS refreshed_at,"+
  " SUM(CASE WHEN state='LEASED' AND lease_until_ms>? THEN 1 ELSE 0 END) AS live_leases,"+
  " MAX(updated_at_ms) AS latest_update,"+
  " SUM(CASE WHEN lane='reporting' AND lease_until_ms<=? THEN 1 ELSE 0 END) AS report_due,"+
  " SUM(CASE WHEN lane='verification' AND lease_until_ms<=? THEN 1 ELSE 0 END) AS verify_due"+
  " FROM hhba_v4_job_work_queue WHERE task_key=? AND generation=? AND state IN ('PENDING','LEASED')"
 ).bind(now,now-150000,now,now-150000,now,now,now,taskKey,generation).first();
 // A browser may assist only when every lease has expired, the entire
 // outstanding queue is stale, and an original job is actually eligible.
 // A valid lease or retry cooldown must never be bypassed.
 const recoveryLane=Number(row?.live_leases)===0&&Number(row?.latest_update)>0&&Number(row.latest_update)<=now-120000
  ?Number(row?.report_due)>0?'reporting':Number(row?.verify_due)>0?'verification':null:null;
 return {outstanding:Math.max(0,Number(row?.outstanding)||0),
  active:Math.max(0,Number(row?.active)||0),
  refreshed_at:Math.max(0,Number(row?.refreshed_at)||0),
  recovery_lane:recoveryLane};
}

// Affordable, read-only, account-authorized first-look material pickup.
// Never claim these incomplete dossiers are finished match reports.
// One D1 lookup + at most two already-encrypted sidecar reads per optional
// browser probe; no model calls, no new storage service or D1 migration.
export async function referenceV4MaterialPreview(env,taskKey,generation,{read=readMatchTask}={}){
 if(!safeKey(taskKey)||!Number.isSafeInteger(generation)||generation<0||!env?.HHBA_PNVS_AUTH_DB?.prepare)return [];
 const rows=await env.HHBA_PNVS_AUTH_DB.prepare(
  "SELECT lane,job_key,revision FROM hhba_v4_job_work_queue WHERE task_key=? AND generation=? AND lane='reporting' AND state IN ('PENDING','LEASED') ORDER BY attempts DESC,updated_at_ms DESC,job_key LIMIT 2"
 ).bind(taskKey,generation).all();
 if(!rows?.results?.length)return [];
 const current=await read(env,taskKey);
 if(current?.generation!==generation||current.result||!current.checkpoint||!v4ReportFirstTask(current.checkpoint))return [];
 for(const record of rows.results){
  const found=await locateV4ClaimCandidate(current.checkpoint,taskKey,record.job_key);
  if(!found)continue;
  const expected=await sha256Hex('HHBA_V4_JOB_REV:'+referenceWorkRevision(found.source));
  if(record.revision!==expected)continue;
  const resultKey=await independentJobKey(taskKey,generation,'reporting',record.job_key,record.revision);
  const saved=await read(env,resultKey);
  if(saved?.kind!=='V4_INDEPENDENT_JOB_V1'||saved.generation!==generation||
   saved.lane!=='reporting'||saved.reference_first!==true||
   saved.job_key!==record.job_key||saved.revision!==record.revision||
   saved.source_url!==found.url)continue;
  const item=saved.job||saved.checkpoint?.matches?.[0];
  if(itemUrl(item)!==found.url||item.reference_jd_kind!=='AI_GENERATED_REFERENCE'||
   typeof item.reference_jd!=='string'||!item.reference_jd.trim()||
   typeof item.reference_jd_basis!=='string'||!item.reference_jd_basis.trim()||
   item.report_status==='COMPLETE'||item.excluded_closed||item.excluded_board)continue;
  // Return only the public research material and job identity. The resumable
  // encrypted job checkpoint may include the user's CV and must never leave R2.
  return [{
   official_url:found.url,company:found.source.company,title:found.source.title||found.source.role,
   location:found.source.location||found.source.city,
   research_candidate_url:found.url,
   reference_jd_kind:'AI_GENERATED_REFERENCE',reference_jd:item.reference_jd,
   reference_jd_basis:item.reference_jd_basis,report_status:'UNAVAILABLE',
   material_stage:'MATERIAL_READY',match_score:null,
   availability_status:item.availability_status||'UNKNOWN',
   source_type:item.source_type||'站外招聘职位'
  }];
 }
 return [];
}
export async function completedV4JobDeltas(env,taskKey,generation,cursorValue,{read=readMatchTask,pageSize=12}={}){
 if(!safeKey(taskKey)||!Number.isSafeInteger(generation)||generation<0||
   !env?.HHBA_PNVS_AUTH_DB?.prepare)return {cursor:v4JobDeltaCursor(cursorValue),jobs:[],more:false};
 const cursor=v4JobDeltaCursor(cursorValue),limit=Math.max(1,Math.min(24,Math.floor(pageSize)||12));
 const result=await env.HHBA_PNVS_AUTH_DB.prepare(
  "SELECT lane,job_key,revision,updated_at_ms FROM hhba_v4_job_work_queue WHERE task_key=? AND generation=? AND state='COMPLETED' AND (updated_at_ms>? OR (updated_at_ms=? AND lane>?) OR (updated_at_ms=? AND lane=? AND job_key>?)) ORDER BY updated_at_ms,lane,job_key LIMIT ?"
 ).bind(taskKey,generation,cursor.ms,cursor.ms,cursor.lane,cursor.ms,cursor.lane,cursor.key,limit).all();
 const records=result?.results||[];
 if(!records.length)return {cursor,jobs:[],more:false};
 // Reading the large encrypted research head happens only when D1 confirms
 // a newly completed job. The main research Workflow remains the sole writer.
 const current=await read(env,taskKey);
 if(current?.generation!==generation||current.result||!current.checkpoint)return {cursor,jobs:[],more:false};
 const checkpoint=current.checkpoint,jobs=[];
 let acknowledged={...cursor},blocked=false;
 const ack=record=>{acknowledged={ms:record.updated_at_ms,lane:record.lane,key:record.job_key};};
 for(const record of records){
  const found=await locateV4ClaimCandidate(checkpoint,taskKey,record.job_key);
  if(!found){ack(record);continue;} // superseded/deleted source revision
  const score=[...(checkpoint.priorState?.matches||[]),...(checkpoint.matches||[])]
   .find(x=>itemUrl(x)===found.url);
  const revisions=record.lane==='reporting'?
   [reportWorkRevision(found.source,score),...(v4ReportFirstTask(checkpoint)?[referenceWorkRevision(found.source)]:[])]:
   [candidateRevision(found.source)];
  const expected=await Promise.all(revisions.filter(Boolean).map(x=>sha256Hex('HHBA_V4_JOB_REV:'+x)));
  if(!expected.includes(record.revision)){ack(record);continue;} // stale revision
  const key=await independentJobKey(taskKey,generation,record.lane,record.job_key,record.revision);
  const saved=await read(env,key);
  // D1 completion can become visible slightly before the encrypted sidecar
  // on a different storage read. Never acknowledge a live revision until its
  // actual evidence is readable; otherwise a composite cursor skips it forever.
  if(!saved||saved.kind==='V4_INDEPENDENT_JOB_V1'&&!saved.complete){
   blocked=true;break;
  }
  if(saved.kind!=='V4_INDEPENDENT_JOB_V1'||saved.generation!==generation||
   saved.lane!==record.lane||saved.revision!==record.revision||
   saved.source_url!==found.url||!saved.job||itemUrl(saved.job)!==found.url){
   ack(record);continue; // invalid or mismatched proof is never delivered.
  }
  jobs.push(saved.job);
  ack(record);
 }
 return {cursor:acknowledged,jobs,more:blocked||records.length>=limit,blocked};
}
