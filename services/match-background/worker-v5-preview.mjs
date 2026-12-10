import {WorkflowEntrypoint} from 'cloudflare:workers';
import {V5AdmissionCoordinator} from './admission-do.mjs';
export {V5AdmissionCoordinator};
import {driveV5Background} from './runner-v5.mjs';
import {registerWatchdogInstance,inspectWatchdogInstances} from './runner.mjs';

const hex64=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const validId=value=>typeof value==='string'&&
 /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
const validPreviewApiBase=value=>{
 try{
  const url=new URL(value);
  return url.protocol==='https:'&&url.hostname.endsWith('.hhba-talent.pages.dev')&&
   !url.username&&!url.password&&!url.port&&url.pathname==='/'&&!url.search&&!url.hash;
 }catch{return false;}
};
const response=(body,status=200)=>Response.json(body,{status});
const alreadyExists=error=>error instanceof Error&&error.message.includes('instance.already_exists');

export class MatchBackgroundPreviewWorkflow extends WorkflowEntrypoint{
 async run(event,step){
  const payload=event.payload||{};
  if(payload.mode!=='v5'||!hex64(payload.ticket)||!validId(payload.taskId))
   return {status:'INVALID_CAPABILITY'};
  const cycle=Number.isSafeInteger(payload.cycle)?payload.cycle:0;
  const apiBaseUrl=this.env.HHBA_V5_API_BASE_URL;
  if(!validPreviewApiBase(apiBaseUrl))return {status:'PREVIEW_API_ORIGIN_INVALID'};
  return driveV5Background(step,payload.ticket,payload.taskId,fetch,{
   apiBaseUrl,
   rollover:async()=>{
    if(!this.env.MATCH_WORKFLOW||!this.env.MATCH_REGISTRY||!Number.isSafeInteger(cycle+1))return false;
    const bytes=new TextEncoder().encode('hhba-v5-rollover:'+payload.ticket+':'+(cycle+1));
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    const id=Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join('');
    try{
     await registerWatchdogInstance(this.env.MATCH_REGISTRY,id);
     await this.env.MATCH_WORKFLOW.create({id,params:{...payload,cycle:cycle+1}});
     return true;
    }catch(error){
     if(alreadyExists(error))return true;
     console.warn('HHBA_V5_PREVIEW_WORKFLOW_ROLLOVER_FAILED');
     return false;
    }
   }
  });
 }
}

// This Worker is a V5-only, non-public service target for Pages Preview.
// It deliberately has no V4 routes and rejects every request outside the
// private service-binding origin. Production keeps its existing Worker.
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(url.origin!=='https://hhba-internal.invalid'||request.method!=='POST')
   return new Response('Not found',{status:404});
  if(url.pathname==='/v5/admission'){
   if(!env.V5_ADMISSION_DO)return response({ok:false,error:'V5_ADMISSION_COORDINATOR_NOT_READY'},503);
   const id=env.V5_ADMISSION_DO.idFromName('hhba-v5-global-admission');
   return env.V5_ADMISSION_DO.get(id).fetch(request);
  }
  if(url.pathname==='/v5/ready'){
   return response({ok:!!env.MATCH_WORKFLOW&&!!env.MATCH_REGISTRY&&
    validPreviewApiBase(env.HHBA_V5_API_BASE_URL)});
  }
  if(url.pathname==='/watchdog'){
   if(!env.MATCH_REGISTRY||!env.MATCH_WORKFLOW)return response({ok:false},503);
   const summary=await inspectWatchdogInstances(env.MATCH_REGISTRY,env.MATCH_WORKFLOW);
   console.info('HHBA_V5_PREVIEW_WATCHDOG',JSON.stringify(summary));
   return response({ok:true,...summary});
  }
  if(url.pathname!=='/v5/start')return new Response('Not found',{status:404});
  if(!env.MATCH_WORKFLOW||!env.MATCH_REGISTRY||
   !validPreviewApiBase(env.HHBA_V5_API_BASE_URL))return response({ok:false},503);
  let body;
  try{
   const raw=await request.text();
   if(raw.length>512)return new Response('Invalid',{status:400});
   body=JSON.parse(raw);
  }catch{return new Response('Invalid',{status:400});}
  if(!hex64(body?.ticket)||!hex64(body?.instance)||!validId(body?.task_id))
   return new Response('Invalid',{status:400});
  try{
   await registerWatchdogInstance(env.MATCH_REGISTRY,body.instance);
   await env.MATCH_WORKFLOW.create({id:body.instance,params:{
    mode:'v5',ticket:body.ticket,taskId:body.task_id,cycle:0}});
   return response({ok:true});
  }catch(error){
   if(!alreadyExists(error))return response({ok:false,error:'V5_WORKFLOW_CREATE_FAILED'},503);
   const old=await env.MATCH_WORKFLOW.get(body.instance),status=await old.status();
   if(['queued','running','waiting'].includes(status?.status))
    return response({ok:true,reused:true});
   if(status?.status==='complete'&&status?.output?.status==='ROLLED_OVER')
    return response({ok:true,rolled_over:true});
   if(['errored','complete'].includes(status?.status)&&status?.output?.status!=='COMPLETE'&&
    typeof old.restart==='function'){
    try{await old.restart();return response({ok:true,recovered:true});}catch{}
   }
   return response({ok:false,error:'V5_WORKFLOW_NOT_ACTIVE'},409);
  }
 },
 async scheduled(_event,env){
  if(!env.MATCH_REGISTRY||!env.MATCH_WORKFLOW)return;
  const summary=await inspectWatchdogInstances(env.MATCH_REGISTRY,env.MATCH_WORKFLOW);
  console.info('HHBA_V5_PREVIEW_WATCHDOG',JSON.stringify(summary));
 }
};