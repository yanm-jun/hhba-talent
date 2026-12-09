// HHBA V5 durable single-driver Workflow. Only opaque task_id and signed ticket
// cross the service binding. No CVs, bearer tokens, company records, reports,
// secrets or model prompts are sent to Workflows or written to its logs.
const validId=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const hex64=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const apiOrigin=value=>{
 try{
  const url=new URL(value);
  if(url.protocol!=='https:'||url.username||url.password||url.port||
   url.pathname!=='/'||url.search||url.hash)return null;
  return url.origin;
 }catch{return null;}
};
export async function callV5Step(fetcher,ticket,taskId,{apiBaseUrl='https://hhba.work'}={}){
 if(!hex64(ticket)||!validId(taskId))return {status:'FAILED',error:'V5_INVALID_CAPABILITY'};
 const origin=apiOrigin(apiBaseUrl);
 if(!origin)return {status:'FAILED',error:'V5_API_ORIGIN_INVALID'};
 let response;
 try{response=await fetcher(origin+'/api/match-v5/background-step',{
  method:'POST',redirect:'manual',headers:{'content-type':'application/json'},
  body:JSON.stringify({task_id:taskId,ticket})});
 }catch{return {status:'RETRY',error:'V5_TRANSPORT_INTERRUPTED'};}
 if(response.status>=300&&response.status<400)return {status:'FAILED',error:'V5_TRANSPORT_REDIRECT'};
 if(!response.ok){
  if(response.status===401||response.status===403||response.status===404)
   return {status:'FAILED',error:'V5_CAPABILITY_OR_TASK_INVALID'};
  return {status:'RETRY',error:'V5_BACKEND_UNAVAILABLE'};
 }
 let data;try{data=await response.json();}catch{return {status:'RETRY',error:'V5_INVALID_STEP_RESPONSE'};}
 const status=data?.status;
 if(!['CONTINUE','WAIT','RETRY','COMPLETE','CANCELLED','FAILED'].includes(status))
  return {status:'RETRY',error:'V5_INVALID_STEP_RESPONSE'};
 return {status,reason:typeof data.reason==='string'?data.reason.slice(0,80):null,
  retry_after:Number.isInteger(data.retry_after)?Math.min(900,Math.max(5,data.retry_after)):null,
  qualified_reports:Number.isInteger(data.qualified_reports)?data.qualified_reports:null,
  next_step_after:Number.isSafeInteger(data.next_step_after)?data.next_step_after:0};
}
export async function driveV5Background(step,ticket,taskId,fetcher,{
 maxSteps=180,rollover=async()=>false,apiBaseUrl='https://hhba.work'}={}){
 if(!hex64(ticket)||!validId(taskId))return {status:'INVALID_CAPABILITY'};
 let errors=0,capacityWaits=0;
 // Deterministic per-task jitter spreads thousands of waiting workflows over
 // different seconds without logging IDs or capping AI research work.
 const jitter=Number.parseInt(taskId.slice(0,8),16)%17;
 for(let index=0;index<maxSteps;index++){
  const state=await step.do('v5-single-durable-job-'+index,
   {retries:{limit:4,delay:'15 seconds',backoff:'exponential'},timeout:'30 minutes'},
   async()=>callV5Step(fetcher,ticket,taskId,{apiBaseUrl}));
  if(state.status==='COMPLETE')return {status:'COMPLETE',qualified_reports:state.qualified_reports};
  if(state.status==='CANCELLED'||state.status==='FAILED')return {status:state.status};
  if(state.status==='CONTINUE')errors=0;
  else if(state.status==='RETRY')errors=Math.min(8,errors+1);
  capacityWaits=state.status==='WAIT'&&state.reason==='CAPACITY'?
   Math.min(5,capacityWaits+1):0;
  const after=state.next_step_after>0?
   Math.max(0,Math.ceil((state.next_step_after-Date.now())/1000)):0;
  const delay=state.status==='CONTINUE'?Math.max(2,after):
   state.status==='WAIT'?Math.max(15,state.retry_after||30,after,
    capacityWaits?Math.min(180,20*Math.pow(2,capacityWaits-1))+jitter:0):
   Math.max(45,Math.min(600,(state.retry_after||30)*Math.pow(2,Math.max(0,errors-1))));
  await step.sleep('v5-durable-idle-'+index,delay+' seconds');
 }
 // Workflow runtime steps are finite, but the USER'S research is not:
 // create a new Workflow instance holding the same signed task capability.
 // A failed rollover must leave an errored, watchdog-recoverable instance,
 // never a silently completed Workflow with a still-RUNNING database task.
 await step.do('v5-rollover-continue',
  {retries:{limit:8,delay:'1 minute',backoff:'exponential'},timeout:'5 minutes'},
  async()=>{if(!await rollover())throw Error('V5_ROLLOVER_RETRY');return true;});
 return {status:'ROLLED_OVER'};
}
