// A master research checkpoint can enter WAIT_JOBS before its staged
// verification/reporting Workflows receive their initial wake. After that,
// nothing changes in the checkpoint, so the old enqueue-on-new-rows path
// never runs again. The master and both consumers wait forever.
//
// Re-check ONLY D1's already-due work; never start new research, increase
// leases or decrypt the user's CV. Signals are idempotent Workflow events.
// The master invokes this on every WAIT_JOBS continuation, which already
// uses durable 30s / 2m / 5m sleeps, not a tight polling loop.
import {v4JobWorkQueueEnabled} from './v4-job-work-queue.js';
import {stagedV4WorkflowsEnabled,stageWorkflowSignal} from './v4-stage-workflows.js';

const validTaskKey=key=>typeof key==='string'&&/^[a-f0-9]{64}$/.test(key);
const validTicket=ticket=>typeof ticket==='string'&&/^[a-f0-9]{64}$/.test(ticket);

export async function wakeDueV4IndependentJobs(env,taskKey,generation,ticket,{
 now=Date.now(),signal=stageWorkflowSignal
}={}){
 if(!v4JobWorkQueueEnabled(env)||!stagedV4WorkflowsEnabled(env)||
  !validTaskKey(taskKey)||!validTicket(ticket)||
  !Number.isSafeInteger(generation)||generation<0||typeof signal!=='function'){
  return {available:false,due:[],signaled:[],failed:[]};
 }
 // PENDING uses lease_until_ms as 'eligible after'; expired LEASED is
 // recoverable under the same atomic revision-fenced claim mechanism.
 // Ignore cooldowns and live leases: they do not need an immediate wake.
 const rows=await env.HHBA_PNVS_AUTH_DB.prepare(
  "SELECT lane FROM hhba_v4_job_work_queue WHERE task_key=? AND generation=?"+
  " AND lane IN ('verification','reporting') AND state IN ('PENDING','LEASED')"+
  " AND lease_until_ms<=? GROUP BY lane"
 ).bind(taskKey,generation,now).all();
 const due=(rows?.results||[]).map(row=>row.lane)
  .filter(lane=>lane==='verification'||lane==='reporting')
  .sort((a,b)=>a==='reporting'?-1:b==='reporting'?1:0);
 const signaled=[],failed=[];
 for(const lane of due){
  let ok=false;
  try{ok=await signal(env,ticket,{lane})===true;}catch{}
  if(ok)signaled.push(lane);
  else failed.push(lane);
 }
 return {available:true,due,signaled,failed};
}
