// HHBA V5 standalone API: no V4 task table, queue, checkpoint, provider
// state machine, or legacy resume-match endpoint. Candidate accounts only.
// GET  /api/match-v5/status
// POST /api/match-v5/start       (consented redacted resume text)
// GET  /api/match-v5/task?id=... (read-only, authenticated)
// GET  /api/match-v5/active     (read-only, authenticated)
// POST /api/match-v5/step      (authorized recovery, one leased phase)
// POST /api/match-v5/cancel    (revokes one task)
// POST /api/match-v5/background-step (opaque Workflow capability, no bearer)
import {sessionOfBearer,getUserByPhone} from '../../_lib/real-auth.js';
import {paymentEnabled} from '../../_lib/opcpay-bridge.js';
import {paidCutover,assertV5PaidTask,reserveV5PaidMatch,activateV5PaidMatch} from '../../_lib/opcpay-v5.js';
import {redactForModel} from '../../_lib/resume-match-core.js';
import {V5_MAX_RESUME_LENGTH} from '../../_lib/v5-resume-segments.js';
import {validId,newV5State} from '../../_lib/v5-core.js';
import {v5Provider} from '../../_lib/v5-provider.js';
import {v5Ready,v5Owner,v5InputDigest,v5FindActive,v5Create,v5TaskRow,v5ReadState,
 v5Digest,v5Cancel,v5Delete,v5FindHistory,v5TaskHistoryPage,v5RebindSession} from '../../_lib/v5-store.js';
import {v5Execute,v5Progress,v5ArchiveOnCompletion} from '../../_lib/v5-executor.js';
import {v5EventStream} from '../../_lib/v5-events.js';
import {v5RecoveryEnabled,v5ClaimRecovery,v5ReleaseRecoveryClaim} from '../../_lib/v5-recovery.js';
import {v5StartAdmissionAcquire,v5StartAdmissionRelease} from '../../_lib/v5-start-admission.js';
import {v5ArchiveCreate,v5ArchiveGet,v5ArchivePage,v5ArchiveList,v5ArchiveDelete} from '../../_lib/v5-archive.js';
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{
 'content-type':'application/json; charset=utf-8','cache-control':'no-store',
 'x-content-type-options':'nosniff'}});
const fail=(code,status=503)=>reply({ok:false,error:code},status);
const ENABLED=env=>env?.HHBA_V5_ENABLED==='1'&&v5Ready(env)&&Boolean(v5Provider(env));
const backgroundBinding=env=>typeof env?.HHBA_V5_MATCH_BACKGROUND?.fetch==='function'?
 env.HHBA_V5_MATCH_BACKGROUND:env?.HHBA_MATCH_BACKGROUND;
const allowedOrigin=(request,env)=>{
 const u=new URL(request.url);
 const configured=String(env?.HHBA_V5_ALLOWED_HOSTS||'').split(',')
  .map(x=>x.trim().toLowerCase()).filter(x=>/^[a-z0-9.-]+$/.test(x));
 return u.protocol==='https:'&&['hhba.work','www.hhba.work','hhba-talent.pages.dev',...configured].includes(u.hostname.toLowerCase());
};
const sameOrigin=request=>{
 const origin=request.headers.get('Origin'),u=new URL(request.url);
 return origin===u.origin&&request.headers.get('Sec-Fetch-Site')!=='cross-site';
};
const secureEqual=(a,b)=>{
 if(typeof a!=='string'||typeof b!=='string'||a.length!==64||b.length!==64)return false;
 let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
 return diff===0;
};
const taskTicket=(env,row)=>v5Digest(env,'background-ticket',row.task_id+':'+row.owner_hash);
const workflowInstance=(env,row)=>v5Digest(env,'workflow-instance',row.task_id+':'+row.owner_hash);
async function driverReady(env){
 const binding=backgroundBinding(env);
 if(typeof binding?.fetch!=='function')return false;
 try{
  const response=await binding.fetch('https://hhba-internal.invalid/v5/ready',{method:'POST'});
  return response.ok&&(await response.json().catch(()=>null))?.ok===true;
 }catch{return false;}
}
// The instance ID is deterministic: retrying a lost acknowledgement cannot
// create a second workflow or consume a second paid match. A transient service
// binding failure must not immediately strand an already persisted task.
export async function scheduleV5Background(env,row,{attempts=3,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 const binding=backgroundBinding(env);
 if(typeof binding?.fetch!=='function')return false;
 const [instance,ticket]=await Promise.all([workflowInstance(env,row),taskTicket(env,row)]);
 const requestBody=JSON.stringify({instance,ticket,task_id:row.task_id});
 const total=Math.min(3,Math.max(1,Number.isInteger(attempts)?attempts:3));
 const jitter=Number.parseInt(row.task_id.slice(0,8),16)%71;
 for(let attempt=0;attempt<total;attempt++){
  try{
   const response=await binding.fetch('https://hhba-internal.invalid/v5/start',{
    method:'POST',headers:{'content-type':'application/json'},body:requestBody});
   if(response.ok&&(await response.json().catch(()=>null))?.ok===true)return true;
   // A deterministic permanent client error is not fixed by repeating it.
   if([400,401,403,404].includes(response.status))return false;
  }catch{/* retry the identical opaque task capability, never its payment */}
  if(attempt+1<total)await wait(150*(attempt+1)+jitter);
 }
 return false;
}
const schedule=scheduleV5Background;
async function backgroundStep(env,request){
 if(!ENABLED(env)||request.method!=='POST')return fail('V5_DISABLED',503);
 let body;try{const text=await request.text();if(text.length>500)return fail('V5_BAD_REQUEST',400);body=JSON.parse(text);}catch{return fail('V5_BAD_REQUEST',400);}
 if(!validId(body?.task_id)||typeof body?.ticket!=='string')return fail('V5_BAD_REQUEST',400);
 try{
  const row=await v5TaskRow(env,body.task_id);
  const expected=await taskTicket(env,row);
  if(!secureEqual(body.ticket,expected))return fail('V5_BAD_TICKET',403);
  await assertV5PaidTask(env,row);
  const output=await v5Execute(env,row.task_id);
  return reply(output);
 }catch(e){return fail(/^(?:V5|PAYMENT)_[A-Z0-9_]+$/.test(e?.code||'')?e.code:'V5_BACKGROUND_FAILED',e?.status||503);}
}
export async function onRequest(context){
 const {request,env}=context;
 const path=new URL(request.url).pathname,route=path.slice('/api/match-v5'.length).replace(/\/$/,'')||'/';
 if(route==='/status'&&request.method==='GET')return reply({
  engine:'HHBA_V5',version:5,enabled:ENABLED(env),
  readiness:{database:!!env?.HHBA_PNVS_AUTH_DB?.prepare,
   encrypted_private_storage:v5Ready(env),provider:!!v5Provider(env),
   background_binding:typeof backgroundBinding(env)?.fetch==='function',
   background_driver_ready:await driverReady(env)},
  target_reports:20,rollout:'OPT_IN_ONLY',v4_unchanged:true});
 if(!allowedOrigin(request,env))return fail('V5_HOST_FORBIDDEN',403);
 if(route==='/background-step')return backgroundStep(env,request);
 if(!['/start','/task','/active','/history','/events','/archives','/archive','/archive/delete','/step','/recover','/cancel','/delete'].includes(route))return fail('V5_NOT_FOUND',404);
 if(!ENABLED(env))return fail('V5_DISABLED',503);
 if(request.method==='POST'&&(!sameOrigin(request)||!(request.headers.get('Content-Type')||'').startsWith('application/json')))
  return fail('V5_ORIGIN_OR_CONTENT_TYPE_INVALID',403);
 if((route==='/task'||route==='/active'||route==='/history'||route==='/events'||route==='/archives')&&request.method!=='GET')return fail('V5_METHOD',405);
 if((route==='/start'||route==='/step'||route==='/recover'||route==='/cancel'||route==='/delete'||route==='/archive/delete')&&request.method!=='POST')return fail('V5_METHOD',405);
 let session;try{
  session=await sessionOfBearer(env.HHBA_PNVS_AUTH_DB,request,Date.now());
  const person=session&&await getUserByPhone(env.HHBA_PNVS_AUTH_DB,session.phone);
  if(!session||person?.role!=='candidate')return fail('V5_SESSION_REQUIRED',401);
 }catch{return fail('V5_SESSION_REQUIRED',401);}
 try{
  const owner=await v5Owner(env,session.phone);
  if(route==='/active'){
   const row=await v5FindActive(env,owner);return reply({ok:true,task_id:row?.task_id||null,phase:row?.phase||null});
  }
  if(route==='/history')return reply({ok:true,...await v5TaskHistoryPage(env,owner,{cursor:new URL(request.url).searchParams.get('cursor')})});
  if(route==='/archives')return reply({ok:true,...await v5ArchivePage(env,owner,{cursor:new URL(request.url).searchParams.get('cursor')})});
  if(route==='/archive'&&request.method==='GET')
   return reply({ok:true,...await v5ArchiveGet(env,new URL(request.url).searchParams.get('id'),owner)});
  if(route==='/task'){
   const id=new URL(request.url).searchParams.get('id');
   return reply({ok:true,...await v5Progress(env,id,owner)});
  }
  if(route==='/events'){
   const u=new URL(request.url),id=u.searchParams.get('id');
   const since=Number(u.searchParams.get('since')??'-1');
   if(!Number.isSafeInteger(since)||since< -1||since>1000000000)return fail('V5_BAD_REVISION',400);
   const priorState=u.searchParams.get('state')||'',priorPhase=u.searchParams.get('phase')||'';
   if(priorState&&!['RUNNING','COMPLETE','CANCELLED'].includes(priorState)||
      priorPhase&&!['PROFILE','SEARCH','REPORT','COMPLETE','CANCELLED'].includes(priorPhase))
    return fail('V5_BAD_CURSOR',400);
   await v5TaskRow(env,id,owner); // do not create streaming response before owner check
   return v5EventStream(env,id,owner,{since,priorState,priorPhase});
  }
  let body;try{
   const text=await request.text();
   if(text.length>140000)return fail('V5_REQUEST_TOO_LARGE',413);
   body=JSON.parse(text);
  }catch{return fail('V5_BAD_REQUEST',400);}
  if(route==='/start'){
   // New paid tasks use one client-stable UUID for recovery, never a different
   // consumption key per retry. Before cutover V5 still generates its own ID.
   if(paymentEnabled(env)){
    paidCutover(env);
    if(!validId(body?.match_intent_id))return fail('PAYMENT_TASK_ID_INVALID',400);
   }
   // Never acknowledge a task which has no durable executor: this was a
   // production V4 failure mode and V5 makes readiness a hard precondition.
   if(!await driverReady(env))return fail('V5_BACKGROUND_NOT_READY',503);
   if(body?.consent!==true||body?.recovery_consent!==true)return fail('V5_EXPLICIT_CONSENT_REQUIRED',403);
   const rawResume=String(body?.resume_text||body?.text||'');
    // Never silently discard later work or education paragraphs.
    if(rawResume.length>V5_MAX_RESUME_LENGTH)return fail('V5_RESUME_TOO_LONG',413);
    const resume=redactForModel(rawResume,rawResume.length);
   if(resume.replace(/\s/g,'').length<40)return fail('V5_RESUME_REQUIRED',400);
   const role=typeof body.role==='string'?body.role.trim().slice(0,300):'',
    city=typeof body.city==='string'?body.city.trim().slice(0,150):'';
   const digest=await v5InputDigest(env,resume,role,city),existing=await v5FindActive(env,owner);
   if(existing){
    if(existing.input_digest!==digest)return fail('V5_OTHER_ACTIVE_TASK',409);
    const row=await v5TaskRow(env,existing.task_id,owner);
    if(paymentEnabled(env))await activateV5PaidMatch(env,session.phone,row);
    const saved=await v5ReadState(env,existing.task_id);
    if(saved.session_hash!==session.token_hash)
     await v5RebindSession(env,existing.task_id,owner,session);
    return reply({ok:true,task_id:existing.task_id,reused:true,background_scheduled:await schedule(env,row),auto_archive_authorized:saved.auto_archive_consent===true});
   }
   if(paymentEnabled(env)){
    // A lost response after creating a valid V5 task must never bill again.
    const prior=await env.HHBA_PNVS_AUTH_DB.prepare(
     'SELECT task_id,input_digest FROM hhba_v5_tasks WHERE task_id=? AND owner_hash=?'
    ).bind(body.match_intent_id,owner).first();
    if(prior){
     if(prior.input_digest!==digest)return fail('V5_OTHER_ACTIVE_TASK',409);
     const row=await v5TaskRow(env,body.match_intent_id,owner);
     await activateV5PaidMatch(env,session.phone,row);
     return reply({ok:true,task_id:row.task_id,reused:true,
      background_scheduled:row.state==='RUNNING'?await schedule(env,row):false,
      auto_archive_authorized:(await v5ReadState(env,row.task_id)).auto_archive_consent===true});
    }
   }
   // Claim a temporary queue seat BEFORE the external paid-match consume.
   // If the 23-hour running-task backlog is already full, the customer
   // retains their purchased credit and can retry after capacity clears.
   const taskId=paymentEnabled(env)?body.match_intent_id:crypto.randomUUID();
   const admission=await v5StartAdmissionAcquire(env,taskId,owner);
   if(admission===false)return fail('V5_QUEUE_BUSY',503);
   try{
    if(paymentEnabled(env))await reserveV5PaidMatch(env,session.phone,taskId);
    const state=newV5State(taskId,resume,role,city);
    state.auto_archive_consent=body.archive_consent===true; // separate explicit authorization
    // This 23-hour consent boundary is unchanged; pending admissions are
    // bounded before payment, not extended by silently retaining private CVs.
    state.recovery_consent=true;
    state.background_authorized_until_ms=state.created_at+23*3600*1000;
    state.session_hash=session.token_hash;state.session_phone=session.phone;
    await v5Create(env,owner,digest,state);
    const row=await v5TaskRow(env,state.id,owner);
    if(paymentEnabled(env))await activateV5PaidMatch(env,session.phone,row);
    const scheduled=await schedule(env,row);
    return reply({ok:true,task_id:state.id,target:20,background_scheduled:scheduled,auto_archive_authorized:state.auto_archive_consent===true,
     ...(scheduled?{}:{warning:'V5_BACKGROUND_NOT_SCHEDULED'})},202);
   }finally{
    // The durable RUNNING row now accounts for the backlog. Release the
    // temporary reservation even if an upstream payment/storage call failed;
    // a crashed request's abandoned seat expires automatically after 10m.
    if(admission)await v5StartAdmissionRelease(env,admission).catch(()=>{});
   }
  }
  if(!validId(body?.task_id))return fail('V5_BAD_ID',400);
  if(route==='/recover'){
   // Only the authenticated owner of an existing authorized paid V5 task
   // may wake its deterministic Workflow. This never consumes another credit.
   const row=await v5TaskRow(env,body.task_id,owner);
   await assertV5PaidTask(env,row);
   if(row.state!=='RUNNING')return reply({ok:true,recovery_requested:false,status:row.state});
   if(row.lease_until_ms>Date.now())return reply({ok:true,recovery_requested:false,reason:'EXECUTING'});
   if(!v5RecoveryEnabled(env))return fail('V5_RECOVERY_NOT_ENABLED',503);
   if(!await v5ClaimRecovery(env,row.task_id))
    return reply({ok:true,recovery_requested:false,reason:'RECOVERY_COOLDOWN',retry_after:120});
   const scheduled=await schedule(env,row);
   if(!scheduled){await v5ReleaseRecoveryClaim(env,row.task_id).catch(()=>{});
    return fail('V5_RECOVERY_SCHEDULE_RETRY',503);}
   return reply({ok:true,recovery_requested:true,background_scheduled:true});
  }
  if(route==='/cancel'){
    const cancelled=await v5Cancel(env,body.task_id,owner);
    const saved=await v5ArchiveOnCompletion(env,body.task_id,owner);
    return reply({ok:true,cancelled,reports_preserved:true,
     auto_archive_enabled:saved.enabled,auto_archive_saved:saved.archived,
     ...(saved.retry?{warning:'V5_ARCHIVE_RETRY'}:{})});
   }
  if(route==='/archive')return reply({ok:true,...await v5ArchiveCreate(env,body.task_id,owner,{consent:body.archive_consent===true})});
  if(route==='/archive/delete')return reply({ok:true,deleted:await v5ArchiveDelete(env,body.task_id,owner)});
  if(route==='/delete'){
   const deleted=await v5Delete(env,body.task_id,owner);
   if(deleted)await v5ArchiveDelete(env,body.task_id,owner);
   return reply({ok:true,deleted});
  }
  const row=await v5TaskRow(env,body.task_id,owner);
  await assertV5PaidTask(env,row);
  return reply({ok:true,...await v5Execute(env,body.task_id,{owner})});
 }catch(e){return fail(/^(?:V5|PAYMENT)_[A-Z0-9_]+$/.test(e?.code||'')?e.code:'V5_BACKEND_FAILED',e?.status||503);}
}
