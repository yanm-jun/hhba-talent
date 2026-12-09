import {v5AdmissionAcquire} from '../../_lib/v5-admission.js';

const TEST_BRANCH='chore/hhba-capacity-smoke-20261208';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{
 'Content-Type':'application/json; charset=utf-8',
 'Cache-Control':'no-store',
 'X-Content-Type-Options':'nosniff',
 'X-Robots-Tag':'noindex, nofollow',
}});
const fail=(code,status=503)=>json({ok:false,error:code},status);

function previewOnly(request,env){
 const branch=typeof env?.CF_PAGES_BRANCH==='string'?env.CF_PAGES_BRANCH:'';
 const host=new URL(request.url).hostname.toLowerCase();
 return branch===TEST_BRANCH&&host!=='hhba-talent.pages.dev'&&host.endsWith('.hhba-talent.pages.dev');
}

export async function onRequest({request,env}){
 if(!previewOnly(request,env))return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
 const branch=typeof env?.CF_PAGES_BRANCH==='string'?env.CF_PAGES_BRANCH:'';
 const db=env?.HHBA_PNVS_AUTH_DB;
 if(!db?.prepare||env?.HHBA_V5_ADMISSION_ENABLED!=='1')return fail('V5_PREVIEW_ADMISSION_NOT_READY',503);

 try{
  if(request.method==='GET'){
   const row=await db.prepare(
    'SELECT COUNT(*) AS total,SUM(CASE WHEN lease_owner IS NOT NULL THEN 1 ELSE 0 END) AS occupied '+
    'FROM hhba_v5_admission_slots'
   ).first();
   const total=Number(row?.total||0),occupied=Number(row?.occupied||0);
   if(total!==64)return fail('V5_PREVIEW_ADMISSION_SCHEMA_INVALID',503);
   if(occupied!==0)return fail('V5_PREVIEW_ADMISSION_SLOTS_BUSY',409);
   return json({ok:true,environment:'preview',branch,mode:'v5-admission-write-smoke',
    readOnly:false,totalSlots:total,occupiedSlots:occupied,globalActiveLimit:4,
    expectedAdmissions:4});
  }
  if(request.method!=='POST')return fail('METHOD_NOT_ALLOWED',405);
  if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json'))
   return fail('JSON_REQUIRED',415);
  const raw=await request.text();
  if(raw.length>1024)return fail('REQUEST_TOO_LARGE',413);
  let body;try{body=JSON.parse(raw);}catch{return fail('BAD_JSON',400);}
  if(!body||!UUID.test(body.run_id||''))return fail('BAD_RUN_ID',400);
  if(body.action==='claim'){
   if(!UUID.test(body.request_id||''))return fail('BAD_REQUEST_ID',400);
   const started=Date.now();
   const lease='capacity-test:'+body.run_id+':'+body.request_id;
   const testEnv={HHBA_PNVS_AUTH_DB:db,HHBA_V5_ADMISSION_ENABLED:'1',HHBA_V5_GLOBAL_ACTIVE_LIMIT:'4'};
   const permit=await v5AdmissionAcquire(testEnv,body.request_id,lease,{ttl:120000});
   const outcome=permit?'ADMITTED':'CAPACITY';
   await db.prepare(
    'INSERT INTO hhba_capacity_v5_smoke_events(event_id,run_id,outcome,created_at_ms) VALUES(?,?,?,?)'
   ).bind(body.request_id,body.run_id,outcome,Date.now()).run();
   return json({ok:true,outcome,admitted:Boolean(permit),durationMs:Date.now()-started});
  }
  if(body.action==='cleanup'){
   const summary=await db.prepare(
    "SELECT COUNT(*) AS total,SUM(CASE WHEN outcome='ADMITTED' THEN 1 ELSE 0 END) AS admitted,"+
    "SUM(CASE WHEN outcome='CAPACITY' THEN 1 ELSE 0 END) AS capacity_rejected "+
    'FROM hhba_capacity_v5_smoke_events WHERE run_id=?'
   ).bind(body.run_id).first();
   const prefix='capacity-test:'+body.run_id+':';
   const released=await db.prepare(
    'UPDATE hhba_v5_admission_slots SET task_id=NULL,lease_owner=NULL,lease_until_ms=0 WHERE substr(lease_owner,1,?)=?'
   ).bind(prefix.length,prefix).run();
   const deleted=await db.prepare(
    'DELETE FROM hhba_capacity_v5_smoke_events WHERE run_id=?'
   ).bind(body.run_id).run();
   const remaining=await db.prepare(
    'SELECT COUNT(*) AS occupied FROM hhba_v5_admission_slots WHERE lease_owner IS NOT NULL'
   ).first();
   return json({ok:true,summary:{
    total:Number(summary?.total||0),admitted:Number(summary?.admitted||0),
    capacity_rejected:Number(summary?.capacity_rejected||0)},
    released:Number(released?.meta?.changes||0),
    deleted_events:Number(deleted?.meta?.changes||0),
    remaining_occupied:Number(remaining?.occupied||0)});
  }
  return fail('UNKNOWN_ACTION',400);
 }catch(error){
  console.warn('HHBA_CAPACITY_V5_SMOKE_ERROR',String(error?.message||'unknown').slice(0,160));
  return fail('V5_ADMISSION_SMOKE_FAILED',503);
 }
}
