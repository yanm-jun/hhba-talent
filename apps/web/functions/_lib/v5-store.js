// HHBA V5 independent persistence: D1 contains only anonymous metadata and
// a single atomic task lease. All CVs, evidence and reports remain AES-GCM
// encrypted in a completely separate private R2 namespace.
import {validId,v5RememberJournal} from './v5-core.js';
import {v5CheckpointEncode,v5CheckpointDecode} from './v5-checkpoint-codec.js';
const enc=new TextEncoder(),dec=new TextDecoder(),PREFIX='v5-secure-tasks/';
export const V5_TTL=23*3600*1000;
export const v5Error=(code,status=503)=>Object.assign(new Error(code),{code,status});
function secret(env){
 const s=env?.HHBA_V5_STORAGE_SECRET;
 if(typeof s!=='string'||s.length<32)throw v5Error('V5_STORAGE_SECRET_MISSING');
 return s;
}
export const v5Ready=env=>Boolean(env?.HHBA_PNVS_AUTH_DB?.prepare&&env?.HHBA_PRIVATE_RESUMES?.put&&
 typeof env?.HHBA_V5_STORAGE_SECRET==='string'&&env.HHBA_V5_STORAGE_SECRET.length>=32);
async function signingKey(env){
 return crypto.subtle.importKey('raw',enc.encode(secret(env)),{name:'HMAC',hash:'SHA-256'},false,['sign']);
}
export async function v5Digest(env,label,text){
 const digest=await crypto.subtle.sign('HMAC',await signingKey(env),enc.encode('hhba-v5:'+label+':'+text));
 return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
}
const aesKey=async env=>crypto.subtle.importKey('raw',
 await crypto.subtle.digest('SHA-256',enc.encode('hhba-v5-isolated:'+secret(env))),{name:'AES-GCM'},false,['encrypt','decrypt']);
export const v5Owner=(env,phone)=>v5Digest(env,'account-owner',phone);
export const v5InputDigest=(env,resume,role,city)=>v5Digest(env,'input',JSON.stringify([resume,role,city]));
const path=id=>PREFIX+id;
const snapshotPrefix=id=>path(id)+'/snapshots/';
const newSnapshotKey=id=>snapshotPrefix(id)+crypto.randomUUID();
export async function v5ReadState(env,id){
 if(!validId(id))throw v5Error('V5_BAD_ID',400);
 // The D1 pointer is the only committed checkpoint reference. A stale
 // executor can write an orphaned R2 object but cannot replace current state.
 const row=await env.HHBA_PNVS_AUTH_DB.prepare(
  'SELECT checkpoint_key FROM hhba_v5_tasks WHERE task_id=?'
 ).bind(id).first();
 if(!row)throw v5Error('V5_TASK_NOT_FOUND',404);
 const key=row.checkpoint_key||path(id); // read-only legacy fallback
 const object=await env.HHBA_PRIVATE_RESUMES.get(key);
 if(!object)throw v5Error('V5_STATE_MISSING',410);
 let state;try{
  const bytes=new Uint8Array(await object.arrayBuffer());
  const decrypted=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12),
   additionalData:enc.encode('v5:'+id)},await aesKey(env),bytes.subarray(12));
  state=JSON.parse(await v5CheckpointDecode(new Uint8Array(decrypted)));
 }catch{throw v5Error('V5_STATE_DECRYPT_FAILED');}
 if(!state||state.id!==id||state.version!==5)throw v5Error('V5_STATE_INVALID');
 return state;
}
export async function v5WriteState(env,state){
 if(!validId(state?.id)||state.version!==5)throw v5Error('V5_STATE_INVALID');
 const key=newSnapshotKey(state.id);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cleartext=await v5CheckpointEncode(JSON.stringify(state));
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,
  additionalData:enc.encode('v5:'+state.id)},await aesKey(env),cleartext);
 const packed=new Uint8Array(iv.length+encrypted.byteLength);
 packed.set(iv);packed.set(new Uint8Array(encrypted),iv.length);
 await env.HHBA_PRIVATE_RESUMES.put(key,packed,{httpMetadata:{contentType:'application/octet-stream'}});
 return key;
}
export async function v5FindActive(env,owner){
 return env.HHBA_PNVS_AUTH_DB.prepare(
  "SELECT task_id,state,input_digest,revision,phase FROM hhba_v5_tasks WHERE owner_hash=? AND state='RUNNING' AND expires_at_ms>? ORDER BY created_at_ms DESC LIMIT 1"
 ).bind(owner,Date.now()).first();
}
// Owner-scoped history includes stopped and completed tasks while encrypted storage is retained.
export async function v5FindHistory(env,owner){
 const rows=await env.HHBA_PNVS_AUTH_DB.prepare(
  'SELECT task_id,state,phase,created_at_ms,updated_at_ms,expires_at_ms FROM hhba_v5_tasks WHERE owner_hash=? AND expires_at_ms>? ORDER BY created_at_ms DESC LIMIT 12'
 ).bind(owner,Date.now()).all();
 return rows.results||[];
}

// Owner-scoped keyset history; no silent 12-task truncation. Expired temporary
// checkpoint rows are never presented as retrievable private R2 documents.
export async function v5TaskHistoryPage(env,owner,{cursor=null,now=Date.now()}={}){
 let after=null;
 if(cursor!==null){
  const match=typeof cursor==='string'&&/^(\d{1,16})\.([a-f0-9-]{36})$/i.exec(cursor);
  if(!match||!validId(match[2]))throw v5Error('V5_HISTORY_CURSOR_INVALID',400);
  after={time:Number(match[1]),id:match[2]};
  if(!Number.isSafeInteger(after.time)||after.time<=0)throw v5Error('V5_HISTORY_CURSOR_INVALID',400);
 }
 const sql='SELECT task_id,state,phase,created_at_ms,updated_at_ms,expires_at_ms FROM hhba_v5_tasks '+
  'WHERE owner_hash=? AND expires_at_ms>? '+
  (after?'AND (created_at_ms<? OR (created_at_ms=? AND task_id<?)) ':'')+
  'ORDER BY created_at_ms DESC,task_id DESC LIMIT 51';
 const args=after?[owner,now,after.time,after.time,after.id]:[owner,now];
 const rows=(await env.HHBA_PNVS_AUTH_DB.prepare(sql).bind(...args).all()).results||[];
 const tasks=rows.slice(0,50),last=tasks.at(-1);
 return {tasks,next_cursor:rows.length>50&&last?last.created_at_ms+'.'+last.task_id:null};
}

export async function v5Create(env,owner,inputDigest,state){
 const now=Date.now();
 if(!v5Ready(env))throw v5Error('V5_STORAGE_NOT_READY');
 // A former task whose 23-hour encrypted retention has expired must not
 // permanently block a fresh user-authorized match in the unique owner index.
 await env.HHBA_PNVS_AUTH_DB.prepare(
  "UPDATE hhba_v5_tasks SET state='CANCELLED',phase='CANCELLED',lease_owner=NULL,lease_until_ms=0 WHERE owner_hash=? AND state='RUNNING' AND expires_at_ms<=?"
 ).bind(owner,now).run();
 const key=await v5WriteState(env,state);
 try{
  await env.HHBA_PNVS_AUTH_DB.prepare(
   'INSERT INTO hhba_v5_tasks(task_id,owner_hash,state,phase,input_digest,created_at_ms,updated_at_ms,expires_at_ms,checkpoint_key) VALUES(?,?,?,?,?,?,?,?,?)'
  ).bind(state.id,owner,'RUNNING',state.stage,inputDigest,now,now,now+V5_TTL,key).run();
 }catch{
  await env.HHBA_PRIVATE_RESUMES.delete(key).catch(()=>{});
  throw v5Error('V5_ACTIVE_TASK_EXISTS',409);
 }
 return {task_id:state.id};
}
export async function v5TaskRow(env,id,owner=null){
 if(!validId(id))throw v5Error('V5_BAD_ID',400);
 const query=owner?
  env.HHBA_PNVS_AUTH_DB.prepare('SELECT * FROM hhba_v5_tasks WHERE task_id=? AND owner_hash=?').bind(id,owner):
  env.HHBA_PNVS_AUTH_DB.prepare('SELECT * FROM hhba_v5_tasks WHERE task_id=?').bind(id);
 const row=await query.first();
 if(!row||row.expires_at_ms<=Date.now())throw v5Error('V5_TASK_NOT_FOUND',404);
 return row;
}
export async function v5Acquire(env,id,owner=null,{now=Date.now(),ttl=150000}={}){
 const row=await v5TaskRow(env,id,owner);
 if(row.state!=='RUNNING')return null;
 const lease=crypto.randomUUID();
 const result=await env.HHBA_PNVS_AUTH_DB.prepare(
  "UPDATE hhba_v5_tasks SET lease_owner=?,lease_until_ms=?,updated_at_ms=? WHERE task_id=? AND state='RUNNING' AND (lease_owner IS NULL OR lease_until_ms<?)"
 ).bind(lease,now+ttl,now,id,now).run();
 if(result.meta?.changes!==1)return null;
 return {lease,revision:row.revision,task_id:id};
}
export async function v5RenewLease(env,claim,now=Date.now()){
 const updated=await env.HHBA_PNVS_AUTH_DB.prepare(
  "UPDATE hhba_v5_tasks SET lease_until_ms=? WHERE task_id=? AND lease_owner=? AND state='RUNNING' AND lease_until_ms>?"
 ).bind(now+150000,claim.task_id,claim.lease,now).run();
 return updated.meta?.changes===1;
}
export async function v5RecordFailure(env,claim,errorCode){
 await env.HHBA_PNVS_AUTH_DB.prepare(
  "UPDATE hhba_v5_tasks SET last_error_code=?,failure_streak=failure_streak+1,updated_at_ms=? WHERE task_id=? AND lease_owner=? AND state='RUNNING'"
 ).bind(errorCode,Date.now(),claim.task_id,claim.lease).run();
}
// Report counts are non-identifying and written ONLY after the encrypted
// checkpoint pointer was durably committed. Failed optional telemetry never
// changes the outcome of private AI research.
async function recordV5DeliveryProgress(env,id,state,now){
 const count=Array.isArray(state?.reports)?state.reports.length:0;
 if(count<1)return false;
 try{
  const r=await env.HHBA_PNVS_AUTH_DB.prepare(
   'INSERT INTO hhba_v5_delivery_observability(task_id,qualified_reports,last_report_at_ms) VALUES(?,?,?) '+
   'ON CONFLICT(task_id) DO UPDATE SET qualified_reports=MAX(qualified_reports,excluded.qualified_reports),'+
   'last_report_at_ms=MAX(last_report_at_ms,excluded.last_report_at_ms)'
  ).bind(id,Math.min(21,count),now).run();
  return r?.success!==false;
 }catch{return false;}
}
// Save completed parallel results immediately without releasing the exclusive task lease.
export async function v5Checkpoint(env,claim,state,{now=Date.now()}={}){
 const row=await env.HHBA_PNVS_AUTH_DB.prepare(
  'SELECT lease_owner,lease_until_ms,revision,state FROM hhba_v5_tasks WHERE task_id=?'
 ).bind(claim.task_id).first();
 if(row?.lease_owner!==claim.lease||row.state!=='RUNNING'||row.lease_until_ms<=now||
  row.revision!==claim.revision)throw v5Error('V5_LEASE_LOST',409);
 state.updated_at=now;
 v5RememberJournal(state);
 const key=await v5WriteState(env,state);
 try{
  const result=await env.HHBA_PNVS_AUTH_DB.prepare(
   "UPDATE hhba_v5_tasks SET phase=?,revision=revision+1,checkpoint_key=?,lease_until_ms=?,updated_at_ms=?,last_success_at_ms=?,last_error_code=NULL,failure_streak=0 WHERE task_id=? AND lease_owner=? AND revision=? AND state='RUNNING' AND lease_until_ms>?"
  ).bind(state.stage,key,now+150000,now,now,claim.task_id,claim.lease,claim.revision,now).run();
  if(result.meta?.changes!==1)throw v5Error('V5_LEASE_LOST',409);
  claim.revision++;
  await recordV5DeliveryProgress(env,claim.task_id,state,now);
 }catch(e){
  await env.HHBA_PRIVATE_RESUMES.delete(key).catch(()=>{});
  throw e;
 }
}
export async function v5Commit(env,claim,state,{now=Date.now()}={}){
 const row=await env.HHBA_PNVS_AUTH_DB.prepare(
  'SELECT lease_owner,lease_until_ms,revision,state FROM hhba_v5_tasks WHERE task_id=?'
 ).bind(claim.task_id).first();
 if(row?.lease_owner!==claim.lease||row.state!=='RUNNING'||row.lease_until_ms<=now||
  row.revision!==claim.revision)throw v5Error('V5_LEASE_LOST',409);
 state.updated_at=now;
 v5RememberJournal(state);
 const key=await v5WriteState(env,state);
 const finish=state.status==='COMPLETE'?'COMPLETE':'RUNNING';
 try{
  const result=await env.HHBA_PNVS_AUTH_DB.prepare(
   "UPDATE hhba_v5_tasks SET state=?,phase=?,revision=revision+1,checkpoint_key=?,lease_owner=NULL,lease_until_ms=0,updated_at_ms=?,last_success_at_ms=?,last_error_code=NULL,failure_streak=0 WHERE task_id=? AND lease_owner=? AND revision=? AND state='RUNNING' AND lease_until_ms>?"
  ).bind(finish,state.stage,key,now,now,claim.task_id,claim.lease,claim.revision,now).run();
  if(result.meta?.changes!==1)throw v5Error('V5_LEASE_LOST',409);
  await recordV5DeliveryProgress(env,claim.task_id,state,now);
 }catch(e){
  await env.HHBA_PRIVATE_RESUMES.delete(key).catch(()=>{});
  throw e;
 }
}
export async function v5Release(env,claim){
 await env.HHBA_PNVS_AUTH_DB.prepare(
  "UPDATE hhba_v5_tasks SET lease_owner=NULL,lease_until_ms=0 WHERE task_id=? AND lease_owner=? AND state IN ('RUNNING','CANCELLED')"
 ).bind(claim.task_id,claim.lease).run();
}
// Re-authorization after a normal login. The private resume never leaves
// encrypted R2; another applicant's session cannot take over a task.
export async function v5RebindSession(env,id,owner,session){
 const claim=await v5Acquire(env,id,owner);
 if(!claim)throw v5Error('V5_TASK_BUSY',409);
 let committed=false;
 try{
  const state=await v5ReadState(env,id);
  if(state.session_phone!==session.phone)throw v5Error('V5_OWNER_MISMATCH',403);
  state.session_hash=session.token_hash;
  await v5Commit(env,claim,state);committed=true;
 }finally{if(!committed)await v5Release(env,claim).catch(()=>{});}
}
export async function v5Cancel(env,id,owner){
 const result=await env.HHBA_PNVS_AUTH_DB.prepare(
  "UPDATE hhba_v5_tasks SET state='CANCELLED',phase='CANCELLED',updated_at_ms=? WHERE task_id=? AND owner_hash=? AND state='RUNNING'"
 ).bind(Date.now(),id,owner).run();
 // Stopping prevents further paid work but keeps completed encrypted reports.
 return result.meta?.changes===1;
}
// Permanent deletion is a separate explicit user action.
export async function v5Delete(env,id,owner){
 if(!validId(id))throw v5Error('V5_BAD_ID',400);
 const row=await v5TaskRow(env,id,owner);
 // An in-flight AI response still owns this task's lease after cancellation.
 // Do not erase state until that response has finished and released the lease.
 // Otherwise a stale R2 write could recreate a supposedly deleted resume.
 const now=Date.now();
 if(row.lease_owner&&row.lease_until_ms>now)throw v5Error('V5_TASK_BUSY',409);
 if(row.state!=='CANCELLED'){
  const stopped=await env.HHBA_PNVS_AUTH_DB.prepare(
   "UPDATE hhba_v5_tasks SET state='CANCELLED',phase='CANCELLED',updated_at_ms=? WHERE task_id=? AND owner_hash=? AND state IN ('RUNNING','COMPLETE') AND (lease_owner IS NULL OR lease_until_ms<=?)"
  ).bind(now,id,owner,now).run();
  if(stopped.meta?.changes!==1)throw v5Error('V5_TASK_BUSY',409);
 }
 // A completed task must be marked CANCELLED too, or the final metadata
 // DELETE would silently leave an orphaned user-history row behind.
 // Remove all versioned encrypted snapshots and any old legacy checkpoint.
 // This is page-by-page to avoid truncating a long research history.
 const bucket=env.HHBA_PRIVATE_RESUMES;
 if(typeof bucket.list==='function'){
  let cursor;
  do{
   const page=await bucket.list({prefix:snapshotPrefix(id),...(cursor?{cursor}:{})});
   const keys=(page.objects||[]).map(x=>x.key);
   if(keys.length)await bucket.delete(keys);
   cursor=page.truncated?page.cursor:null;
  }while(cursor);
 }else{
  // Fail closed rather than misleading users that all reports were deleted.
  throw v5Error('V5_DELETE_LIST_UNAVAILABLE');
 }
 await bucket.delete(path(id));
 const deleted=await env.HHBA_PNVS_AUTH_DB.prepare(
  "DELETE FROM hhba_v5_tasks WHERE task_id=? AND owner_hash=? AND state='CANCELLED'"
 ).bind(id,owner).run();
 if(deleted.meta?.changes!==1)throw v5Error('V5_DELETE_DB_FAILED');
 // The private task's non-identifying delivery-counter row must also go.
 try{await env.HHBA_PNVS_AUTH_DB.prepare('DELETE FROM hhba_v5_delivery_observability WHERE task_id=?').bind(id).run();}
 catch{/* Legacy test or pre-migration D1: private deletion has already succeeded. */}
 return true;
}
