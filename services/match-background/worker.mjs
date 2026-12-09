import {WorkflowEntrypoint} from 'cloudflare:workers';
import {V5AdmissionCoordinator} from './admission-do.mjs';
export {V5AdmissionCoordinator};
import {driveV5Background} from './runner-v5.mjs';
import {driveBackgroundMatch,scheduleWorkflowInstance,registerWatchdogInstance,inspectWatchdogInstances,restartRecoveredWorkflowOnAuthorizedStart} from './runner.mjs';
import {STAGE_LANES,validStageLane,stageWorkflowId,startStageWorkflows,sendStageEvent} from './stages.mjs';
const hex64=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export class MatchBackgroundWorkflow extends WorkflowEntrypoint{
 async run(event,step){
  if(!hex64(event.payload?.ticket))return {status:'INVALID_TICKET'};
  if(event.payload?.mode==='v5'){
   const payload=event.payload,cycle=Number.isSafeInteger(payload.cycle)?payload.cycle:0;
   return driveV5Background(step,payload.ticket,payload.taskId,fetch,{
    rollover:async()=>{
     if(!this.env.MATCH_WORKFLOW||!Number.isSafeInteger(cycle+1))return false;
     const bytes=new TextEncoder().encode('hhba-v5-rollover:'+payload.ticket+':'+(cycle+1));
     const digest=await crypto.subtle.digest('SHA-256',bytes);
     const id=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
     try{
      await registerWatchdogInstance(this.env.MATCH_REGISTRY,id);
      await this.env.MATCH_WORKFLOW.create({id,params:{...payload,cycle:cycle+1}});
      return true;
     }catch(e){
      if(e instanceof Error&&e.message.includes('instance.already_exists'))return true;
      console.warn('HHBA_V5_WORKFLOW_ROLLOVER_FAILED');return false;
     }
    }
   });
  }
  return driveBackgroundMatch(step,event.payload.ticket,fetch,{lane:event.payload?.lane,jobsEnabled:event.payload?.jobsEnabled===true});
 }
}
// Only the Pages service binding may reach this Worker. Deployment must
// disable workers.dev and Preview URLs; no public route is configured.
export default {async scheduled(event,env){
 const summary=await inspectWatchdogInstances(env.MATCH_REGISTRY,env.MATCH_WORKFLOW);
 console.info('HHBA_MATCH_WATCHDOG',JSON.stringify(summary));
},async fetch(request,env){
 const url=new URL(request.url);
 if(url.origin!=='https://hhba-internal.invalid'||request.method!=='POST')return new Response('Not found',{status:404});
 // V5 uses the existing private service binding and Workflow storage, but
 // never runs the V4 stage fan-out or leases. The Pages API owns auth/tickets.
 if(url.pathname==='/v5/admission'){
  if(!env.V5_ADMISSION_DO)return Response.json({ok:false,error:'V5_ADMISSION_COORDINATOR_NOT_READY'},{status:503});
  const id=env.V5_ADMISSION_DO.idFromName('hhba-v5-global-admission');
  return env.V5_ADMISSION_DO.get(id).fetch(request);
 }
 if(url.pathname==='/v5/ready')return Response.json({ok:!!env.MATCH_WORKFLOW&&!!env.MATCH_REGISTRY});
 if(url.pathname==='/v5/start'){
  if(!env.MATCH_WORKFLOW||!env.MATCH_REGISTRY)return Response.json({ok:false},{status:503});
  let body;try{const raw=await request.text();if(raw.length>512)return new Response('Invalid',{status:400});body=JSON.parse(raw);}
  catch{return new Response('Invalid',{status:400});}
  if(!hex64(body?.ticket)||!hex64(body?.instance)||
   typeof body?.task_id!=='string'||!/^[0-9a-f-]{36}$/.test(body.task_id))return new Response('Invalid',{status:400});
  try{
   await registerWatchdogInstance(env.MATCH_REGISTRY,body.instance);
   await env.MATCH_WORKFLOW.create({id:body.instance,params:{
    mode:'v5',ticket:body.ticket,taskId:body.task_id,cycle:0}});
   return Response.json({ok:true});
  }catch(e){
   if(!(e instanceof Error)||!e.message.includes('instance.already_exists'))
    return Response.json({ok:false,error:'V5_WORKFLOW_CREATE_FAILED'},{status:503});
   const old=await env.MATCH_WORKFLOW.get(body.instance),status=await old.status();
   if(['queued','running','waiting'].includes(status?.status))return Response.json({ok:true,reused:true});
   // This Workflow may have finished successfully by creating its next
   // rollover cycle. Never restart that completed predecessor: the new cycle
   // already holds the same D1-guarded business task.
   if(status?.status==='complete'&&status?.output?.status==='ROLLED_OVER')
    return Response.json({ok:true,rolled_over:true});
   if(['errored','complete'].includes(status?.status)&&status?.output?.status!=='COMPLETE'&&
    typeof old.restart==='function'){
    try{await old.restart();return Response.json({ok:true,recovered:true});}catch{}
   }
   return Response.json({ok:false,error:'V5_WORKFLOW_NOT_ACTIVE'},{status:409});
  }
 }
 if(url.pathname==='/watchdog'){
  if(!env.MATCH_REGISTRY)return Response.json({ok:false},{status:503});
  const summary=await inspectWatchdogInstances(env.MATCH_REGISTRY,env.MATCH_WORKFLOW);
  console.info('HHBA_MATCH_WATCHDOG',JSON.stringify(summary));
  return Response.json({ok:true,...summary});
 }
 // Pages calls this only after checking the still-authorized session task.
 if(url.pathname==='/renew-watchdog'){
  if(!env.MATCH_REGISTRY)return Response.json({ok:false},{status:503});
  let body;try{body=await request.json();}catch{return new Response('Invalid',{status:400});}
  if(!hex64(body.instance))return new Response('Invalid',{status:400});
  if(body.staged===true){for(const lane of STAGE_LANES)await registerWatchdogInstance(env.MATCH_REGISTRY,await stageWorkflowId(body.instance,lane),Date.now(),lane);}
  else await registerWatchdogInstance(env.MATCH_REGISTRY,body.instance);
  return Response.json({ok:true});
 }
 if(url.pathname==='/wake'||url.pathname==='/finish'){
   if(!env.MATCH_WORKFLOW)return Response.json({ok:false},{status:503});
   let body;try{body=await request.json();}catch{return new Response('Invalid',{status:400});}
   if(!hex64(body.instance)||url.pathname==='/wake'&&!validStageLane(body.lane))return new Response('Invalid',{status:400});
   const status=await sendStageEvent(env.MATCH_WORKFLOW,body.instance,{lane:body.lane,finish:url.pathname==='/finish'});
   return Response.json(status,{status:status.ok?200:503});
  }
  if(url.pathname!=='/start')return new Response('Not found',{status:404});
 let body;try{body=await request.json();}catch{return new Response('Invalid',{status:400});}
 if(!hex64(body.instance)||!hex64(body.ticket))return new Response('Invalid',{status:400});
 // Do not report a recoverable instance as active unless its watchdog is
 // registered. Pages may fall back to the same leased checkpoint driver.
 if(!env.MATCH_REGISTRY||!env.MATCH_WORKFLOW)return Response.json({ok:false},{status:503});
 if(body.mode==='staged'){
  // A misconfigured staging rollout must not create verification/reporting
  // instances which would fall back to the discovery/master-checkpoint lock.
  if(body.job_executor!==true)return Response.json({ok:false,error:'AI_JOB_EXECUTOR_DISABLED'},{status:503});
   try{const status=await startStageWorkflows(env.MATCH_WORKFLOW,env.MATCH_REGISTRY,body.instance,body.ticket,{register:registerWatchdogInstance,jobsEnabled:body.job_executor===true,schedule:async (workflow,id,ticket,opts)=>{
     const result=await scheduleWorkflowInstance(workflow,id,ticket,opts);
     if(result?.status==='RECOVERING')await restartRecoveredWorkflowOnAuthorizedStart(env.MATCH_REGISTRY,workflow,id);
     return result;
    }});return Response.json(status,{status:status.ok?200:503});}
   catch{await sendStageEvent(env.MATCH_WORKFLOW,body.instance,{finish:true}).catch(()=>{});console.warn('HHBA_STAGE_WORKFLOW_START_FAILED');return Response.json({ok:false},{status:503});}
  }
  try{await registerWatchdogInstance(env.MATCH_REGISTRY,body.instance);}
 catch{console.warn('HHBA_MATCH_WATCHDOG_REGISTER_FAILED');return Response.json({ok:false},{status:503});}
 const active=await scheduleWorkflowInstance(env.MATCH_WORKFLOW,body.instance,body.ticket,{diagnostic:true,jobsEnabled:body.job_executor===true});
 if(active?.status==='RECOVERING'){
  await restartRecoveredWorkflowOnAuthorizedStart(env.MATCH_REGISTRY,env.MATCH_WORKFLOW,body.instance);
  return Response.json({ok:true,recovering:true,error:active.error});
 }
 if(!active){
  const previous=await env.MATCH_WORKFLOW.get(body.instance),state=await previous.status();
  const safeError=typeof state?.output?.error==='string'&&/^AI_[A-Z0-9_]{3,90}$/.test(state.output.error)?state.output.error:null;
  if(state?.status==='complete'&&['FAILED','STOP'].includes(state.output?.status))return Response.json({ok:false,terminal_failure:true,error:safeError||(state.output.status==='STOP'?'AI_AGENT_CANCELLED':'AI_BACKGROUND_EXECUTION_FAILED')},{status:422});
  if(['terminated','paused','waitingForPause'].includes(state?.status))return Response.json({ok:false,terminal_failure:true,error:state.status==='terminated'?'AI_AGENT_CANCELLED':'AI_BACKGROUND_TASK_PAUSED'},{status:422});
 }
 return Response.json({ok:active===true},{status:active===true?200:409});
}};
