// Validated, durable account-owned report archive. Unlike temporary 23h
// workflow checkpoints these rows have no expiry; account deletion still
// removes them. Only server-side, already-authorized V4 execution can write.
import {sha256Hex} from './real-auth.js';
import {qualifiedReport,completedReferenceReport} from './v4-curated-reports.js';
import {safeHistoryJobs} from './match-history.js';

const digest=/^[a-f0-9]{64}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const iso=()=>new Date().toISOString();
const sqlReady=db=>!!db&&typeof db.prepare==='function';

export const acceptedV4Report=job=>qualifiedReport(job)||completedReferenceReport(job);
export async function savedV4ReportRunId(taskKey,generation){
 if(!digest.test(taskKey)||!Number.isSafeInteger(generation)||generation<0)
  throw Error('MATCH_REPORT_RUN_INVALID');
 return sha256Hex('hhba:private-v4-report-run:v1:'+taskKey+':'+generation);
}
async function ownerResume(db,phone,resumeId){
 if(!resumeId||!uuid.test(resumeId))return null;
 const row=await db.prepare('SELECT id FROM hhba_candidate_resumes WHERE phone=? AND id=?')
  .bind(phone,resumeId).first();
 return row?.id||null;
}
export async function archiveAcceptedV4Report(db,{phone,taskKey,generation,resumeId=null,roleHint='',job,deliveryLimit=null}){
 if(!sqlReady(db)||typeof phone!=='string'||!phone||!acceptedV4Report(job))
  return {saved:false};
 const safe=safeHistoryJobs([{...job,v4_source:true}])[0];
 if(!safe||safe.report_status!=='COMPLETE'||!Number.isInteger(safe.match_score))
  return {saved:false};
 // The legacy history view intentionally redacts every resume quotation.
 // This separate owner-scoped archive is explicitly requested as a COMPLETE
 // report: retain the precise, already-model-validated resume evidence only
 // inside the private report. Never persist the uploaded CV, raw prompts,
 // session credentials, or unrelated applicant data.
 if(safe.research_detail&&Array.isArray(job.research_detail?.comparisons)){
  const originals=job.research_detail.comparisons.filter(c=>c&&
   ['supported','partial','missing'].includes(c.status));
  safe.research_detail.comparisons=safe.research_detail.comparisons.map((c,i)=>({
   ...c,
   resume_evidence:typeof originals[i]?.resume_evidence==='string'?
    originals[i].resume_evidence.slice(0,8000):null
  }));
 }
 if(typeof job.resume_quote==='string')safe.resume_quote=job.resume_quote.slice(0,8000);
 if(typeof job.jd_quote==='string')safe.jd_quote=job.jd_quote.slice(0,8000);
 if(safe.jd_source_status==='VERIFIED_JD'&&typeof job.full_jd==='string'&&job.full_jd.trim())
  safe.official_jd=job.full_jd.slice(0,200000);
 const run=await savedV4ReportRunId(taskKey,generation);
 const jobHash=await sha256Hex('hhba:private-job:v1:'+safe.official_url);
 const owned=await ownerResume(db,phone,resumeId);
 const payload=JSON.stringify(safe);
 if(new TextEncoder().encode(payload).byteLength>1500000)throw Error('MATCH_REPORT_TOO_LARGE');
 const rank=safe.jd_source_status==='VERIFIED_JD'?2:1;
 const now=iso();
 // Only explicitly marked employer-first sessions have a 21-report delivery
 // contract. Legacy 20/30/50-result tasks never inherit a new cap.
 const cap=Number.isSafeInteger(deliveryLimit)&&deliveryLimit===21?21:null;
 const columns='(run_id,job_hash,phone,resume_id,role_hint,report_rank,job_json,created_at,updated_at) ';
 const placeholders=cap?
  'SELECT ?,?,?,?,?,?,?,?,? WHERE ('+
   '(SELECT COUNT(*) FROM hhba_v4_saved_match_reports WHERE run_id=? AND phone=?)<? '+
   'OR EXISTS (SELECT 1 FROM hhba_v4_saved_match_reports WHERE run_id=? AND job_hash=? AND phone=?)) ':
  'VALUES(?,?,?,?,?,?,?,?,?) ';
 // The INSERT ... SELECT predicate and its cardinality test execute inside
 // one atomic SQLite write. Two independent job workers cannot both consume
 // the 21st slot. Existing URL/hash upgrades remain allowed at full capacity.
 const statement='INSERT INTO hhba_v4_saved_match_reports '+columns+placeholders+
  'ON CONFLICT(run_id,job_hash) DO UPDATE SET '+
  'resume_id=COALESCE(hhba_v4_saved_match_reports.resume_id,excluded.resume_id),'+
  "role_hint=CASE WHEN hhba_v4_saved_match_reports.role_hint<>'' THEN hhba_v4_saved_match_reports.role_hint ELSE excluded.role_hint END,"+
  'report_rank=excluded.report_rank,job_json=excluded.job_json,updated_at=excluded.updated_at '+
  'WHERE hhba_v4_saved_match_reports.phone=excluded.phone '+
  'AND excluded.report_rank>=hhba_v4_saved_match_reports.report_rank';
 const args=[run,jobHash,phone,owned,String(roleHint||'').slice(0,160),rank,payload,now,now];
 if(cap)args.push(run,phone,cap,run,jobHash,phone);
 const result=await db.prepare(statement).bind(...args).run();
 if(result?.success!==true)throw Error('MATCH_REPORT_SAVE_FAILED');
 if(cap&&result.meta?.changes===0){
  const existing=await db.prepare(
   'SELECT 1 AS present FROM hhba_v4_saved_match_reports WHERE phone=? AND run_id=? AND job_hash=?'
  ).bind(phone,run,jobHash).first();
  if(!existing)return {saved:false,limitReached:true,run_id:run,job_hash:jobHash};
 }
 return {saved:true,run_id:run,job_hash:jobHash};
}
export async function listSavedV4Reports(db,phone,{cursor=null,limit=1000}={}){
 if(!sqlReady(db))throw Error('MATCH_REPORT_DB_UNAVAILABLE');
 const r=await db.prepare(
  'SELECT run_id,job_hash,resume_id,role_hint,created_at,updated_at,report_rank,'+
  "json_extract(job_json,'$.company') company,"+
  "json_extract(job_json,'$.title') title,"+
  "json_extract(job_json,'$.location') location,"+
  "json_extract(job_json,'$.match_score') match_score,"+
  "json_extract(job_json,'$.reference_jd_kind') reference_jd_kind "+
  'FROM hhba_v4_saved_match_reports WHERE phone=? '+
   (cursor?'AND (created_at<? OR (created_at=? AND (run_id<? OR (run_id=? AND job_hash<?)))) ':'')+
   'ORDER BY created_at DESC,run_id DESC,job_hash DESC LIMIT ?'
  ).bind(...(cursor?[phone,cursor.created_at,cursor.created_at,cursor.run_id,cursor.run_id,cursor.job_hash,Math.max(1,Math.min(200,limit))]:
   [phone,Math.max(1,Math.min(1000,limit))])).all();
 let viewed=new Map();
 try{
  const state=await db.prepare('SELECT run_id,job_hash FROM hhba_v4_saved_report_view_state WHERE phone=?')
   .bind(phone).all();
  viewed=new Map((state?.results||[]).map(x=>[x.run_id,x.job_hash]));
 }catch{/* Additive migration may not have run yet; existing reports remain readable. */}
 return (r?.results||[]).map(x=>({
  id:x.run_id+'-'+x.job_hash,run_id:x.run_id,resume_id:x.resume_id||null,
  role_hint:x.role_hint,created_at:x.created_at,updated_at:x.updated_at,
  company:x.company,title:x.title,location:x.location,match_score:x.match_score,
  reference_only:x.report_rank===1,last_viewed:viewed.get(x.run_id)===x.job_hash
 }));
}
export async function getSavedV4Report(db,phone,id){
 if(!/^[a-f0-9]{64}-[a-f0-9]{64}$/.test(id))return null;
 const row=await db.prepare(
  'SELECT job_json,resume_id,created_at,updated_at FROM hhba_v4_saved_match_reports '+
  'WHERE phone=? AND run_id=? AND job_hash=?'
 ).bind(phone,id.slice(0,64),id.slice(65)).first();
 if(!row)return null;
 return {id,resume_id:row.resume_id||null,created_at:row.created_at,
  updated_at:row.updated_at,job:JSON.parse(row.job_json)};
}
export async function attachSavedV4Run(db,phone,runId,resumeId){
 if(!digest.test(runId)||!uuid.test(resumeId)||!await ownerResume(db,phone,resumeId))
  throw Error('RESUME_NOT_OWNED');
 const existing=await db.prepare(
  'SELECT COUNT(*) n,MAX(CASE WHEN resume_id IS NOT NULL AND resume_id<>? THEN 1 ELSE 0 END) other '+
  'FROM hhba_v4_saved_match_reports WHERE phone=? AND run_id=?'
 ).bind(resumeId,phone,runId).first();
 if(!Number(existing?.n))return false;
 if(Number(existing.other)>0)throw Error('MATCH_REPORT_ALREADY_LINKED');
 const r=await db.prepare(
  'UPDATE hhba_v4_saved_match_reports SET resume_id=? WHERE phone=? AND run_id=? AND resume_id IS NULL'
 ).bind(resumeId,phone,runId).run();
 if(r?.success!==true)throw Error('MATCH_REPORT_LINK_FAILED');
 return true;
}

// Store only the last visited report hash for this same authenticated owner.
// Never accept a client-provided job body, URL, candidate resume or score.
export async function rememberSavedV4ReportView(db,phone,id){
 if(!sqlReady(db)||typeof phone!=='string'||!phone||
    typeof id!=='string'||!/^([a-f0-9]{64})-([a-f0-9]{64})$/.test(id))return false;
 const run=id.slice(0,64),hash=id.slice(65);
 const owned=await db.prepare(
  'SELECT job_hash FROM hhba_v4_saved_match_reports WHERE phone=? AND run_id=? AND job_hash=?'
 ).bind(phone,run,hash).first();
 if(owned?.job_hash!==hash)return false;
 const updated=await db.prepare(
  'INSERT INTO hhba_v4_saved_report_view_state(phone,run_id,job_hash,updated_at) VALUES(?,?,?,?) '+
  'ON CONFLICT(phone,run_id) DO UPDATE SET job_hash=excluded.job_hash,updated_at=excluded.updated_at'
 ).bind(phone,run,hash,iso()).run();
 return updated?.success===true;
}
