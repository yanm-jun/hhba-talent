import {v5AdmissionAcquire} from '../../_lib/v5-admission.js';
const TEST_BRANCH='chore/hhba-capacity-smoke-20261208';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const withTiming=(response,startedAt)=>{
 const duration=Math.max(0,performance.now()-startedAt).toFixed(1);
 const headers=new Headers(response.headers);
 headers.set('Server-Timing',`hhba-edge;dur=${duration}`);
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{
 'Content-Type':'application/json; charset=utf-8',
 'Cache-Control':'no-store',
 'X-Content-Type-Options':'nosniff',
 'X-Robots-Tag':'noindex, nofollow',
}});

// Edge-local backpressure: reject excess in-flight requests immediately and,
// once the authoritative coordinator confirms a full pool, coalesce the burst
// for a short window. This cache can only reject; it can never grant a permit.
const LOCAL_FULL_CACHE_MS=75;
const LOCAL_MAX_INFLIGHT=8;
let localFullUntil=0;
let localRequestSequence=0;
let localLastAdmittedSequence=0;
let localInflight=0;

export function __resetCapacityAdmissionEdgeStateForTests(){
 localFullUntil=0;localRequestSequence=0;localLastAdmittedSequence=0;
 localInflight=0;
}
function acquireLocalGate(){
 if(localInflight>=LOCAL_MAX_INFLIGHT)return null;
 localInflight++;
 return releaseLocalGate;
}
function releaseLocalGate(){
 localInflight=Math.max(0,localInflight-1);
}

function previewOnly(request,env){
 const branch=typeof env?.CF_PAGES_BRANCH==='string'?env.CF_PAGES_BRANCH:'';
 const host=new URL(request.url).hostname.toLowerCase();
 return branch===TEST_BRANCH&&host!=='hhba-talent.pages.dev'&&host.endsWith('.hhba-talent.pages.dev');
}
async function callCoordinator(env,body){
 const service=env?.HHBA_V5_MATCH_BACKGROUND;
 if(!service?.fetch)throw Object.assign(Error('V5_ADMISSION_COORDINATOR_NOT_BOUND'),{code:'V5_ADMISSION_COORDINATOR_NOT_BOUND'});
 const response=await service.fetch(new Request('https://hhba-internal.invalid/v5/admission',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
 }));
 let data=null;try{data=await response.json();}catch{}
 if(!response.ok||data?.ok!==true)throw Object.assign(Error(data?.error||'V5_ADMISSION_COORDINATOR_FAILED'),{
  code:String(data?.error||'V5_ADMISSION_COORDINATOR_FAILED'),status:response.status||503,
 });
 return data;
}
export async function onRequest(context){
 const startedAt=performance.now();
 const respond=response=>withTiming(response,startedAt);
 const reply=(value,status=200)=>respond(json(value,status));
 const failReply=(code,status=503)=>reply({ok:false,error:code},status);
 let phase='context_validation';
 try{
  const request=context?.request;
  const env=context?.env;
  if(!request||typeof request.url!=='string')return failReply('V5_PREVIEW_REQUEST_CONTEXT_INVALID',503);
  phase='preview_guard';
  if(!previewOnly(request,env))return respond(new Response(null,{status:404,headers:{'Cache-Control':'no-store'}}));
  const branch=typeof env?.CF_PAGES_BRANCH==='string'?env.CF_PAGES_BRANCH:'';
  phase='environment_guard';
  if(env?.HHBA_V5_ADMISSION_ENABLED!=='1'||!env?.HHBA_V5_MATCH_BACKGROUND?.fetch)
   return failReply('V5_PREVIEW_ADMISSION_NOT_READY',503);
  phase='request_validation';
  if(request.method==='GET'){
   phase='coordinator_preflight';
   const state=await callCoordinator(env,{action:'status'});
   const total=Number(state.totalSlots||0),occupied=Number(state.occupiedSlots||0),limit=Number(state.globalActiveLimit||0);
   if(total!==4||limit!==4)return failReply('V5_PREVIEW_ADMISSION_SCHEMA_INVALID',503);
   if(occupied!==0)return failReply('V5_PREVIEW_ADMISSION_SLOTS_BUSY',409);
   return reply({ok:true,environment:'preview',branch,commitSha:String(env?.CF_PAGES_COMMIT_SHA||''),
    mode:'v5-admission-do-smoke',readOnly:false,totalSlots:total,occupiedSlots:occupied,
    globalActiveLimit:limit,expectedAdmissions:4});
  }
  if(request.method!=='POST')return failReply('METHOD_NOT_ALLOWED',405);
  if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json'))
   return failReply('JSON_REQUIRED',415);
  const raw=await request.text();
  if(raw.length>1024)return failReply('REQUEST_TOO_LARGE',413);
  let body;try{body=JSON.parse(raw);}catch{return failReply('BAD_JSON',400);}
  if(!body||!UUID.test(body.run_id||''))return failReply('BAD_RUN_ID',400);
  if(body.action==='claim'){
   if(!UUID.test(body.request_id||''))return failReply('BAD_REQUEST_ID',400);
   phase='coordinator_claim';
   const requestSequence=++localRequestSequence;
   if(Date.now()<localFullUntil)return reply({ok:true,outcome:'CAPACITY',admitted:false,edgeCached:true});
   const releaseGate=acquireLocalGate();
   if(!releaseGate)return reply({ok:true,outcome:'CAPACITY',admitted:false,edgeCached:true});
   try{
    if(Date.now()<localFullUntil)return reply({ok:true,outcome:'CAPACITY',admitted:false,edgeCached:true});
    const lease='capacity-test:'+body.run_id+':'+body.request_id;
    const permit=await v5AdmissionAcquire(env,body.request_id,lease,{ttl:120000});
    if(permit&&permit.backend!=='durable-object')return failReply('V5_ADMISSION_BACKEND_NOT_DO',503);
    const outcome=permit?'ADMITTED':'CAPACITY';
    if(outcome==='ADMITTED'){
     localLastAdmittedSequence=Math.max(localLastAdmittedSequence,requestSequence);
     localFullUntil=0;
    }else if(requestSequence>localLastAdmittedSequence){
     localFullUntil=Date.now()+LOCAL_FULL_CACHE_MS;
    }
    return reply({ok:true,outcome,admitted:Boolean(permit)});
   }finally{releaseGate();}
  }
  if(body.action==='cleanup'){
   phase='coordinator_cleanup';
   const result=await callCoordinator(env,{action:'cleanup',lease_prefix:'capacity-test:'+body.run_id+':'});
   if(Number(result.released||0)>0){
    localLastAdmittedSequence=++localRequestSequence;
    localFullUntil=0;
   }
   return reply({ok:true,released:Number(result.released||0),remaining_occupied:Number(result.remaining_occupied||0)});
  }
  return failReply('UNKNOWN_ACTION',400);
 }catch(error){
  const detail={
   phase,
   name:String(error?.name||'Error').slice(0,80),
   code:String(error?.code??'').slice(0,80),
   message:String(error?.message||'unknown').slice(0,240),
   stack:String(error?.stack||'').slice(0,1600),
  };
  console.warn('HHBA_CAPACITY_V5_DO_SMOKE_ERROR',JSON.stringify(detail));
  return reply({ok:false,error:'V5_ADMISSION_SMOKE_FAILED',debug:detail},503);
 }
}
