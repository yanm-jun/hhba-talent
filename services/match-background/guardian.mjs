// HHBA always-on, no extra Cron Trigger: a durable Workflow wakes after five
// minutes, checks only encrypted-task-independent watchdog metadata, and
// rolls over to a successor before reaching platform workflow step limits.
// It never receives a resume, applicant identity, task ticket, or model key.
import {inspectWatchdogInstances} from './runner.mjs';
export async function guardianInstanceId(cycle){
 if(!Number.isSafeInteger(cycle)||cycle<0||cycle>10000000)throw Error('INVALID_GUARDIAN_CYCLE');
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('hhba:durable-guardian:20261129:'+cycle));
 return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
const exists=error=>error instanceof Error&&/instance\.already_exists|already exists/i.test(error.message);
export async function driveMatchGuardian(step,env,{cycle=0,maxTicks=96,period='5 minutes'}={}){
 if(!env?.MATCH_REGISTRY||!env?.MATCH_WORKFLOW)throw Error('GUARDIAN_BINDINGS_MISSING');
 if(!Number.isSafeInteger(maxTicks)||maxTicks<1||maxTicks>200)throw Error('GUARDIAN_STEPS_INVALID');
 for(let tick=0;tick<maxTicks;tick++){
  await step.do('v4-guardian-check-'+cycle+'-'+tick,
   {retries:{limit:6,delay:'30 seconds',backoff:'exponential'},timeout:'2 minutes'},
   async()=>{
    const result=await inspectWatchdogInstances(env.MATCH_REGISTRY,env.MATCH_WORKFLOW,
      {batch:12});
    if(result.restarted||result.awakened)console.info('HHBA_BACKGROUND_GUARDIAN_RECOVERY',
      JSON.stringify({checked:result.checked,restarted:result.restarted,awakened:result.awakened}));
    return result;
   });
  await step.sleep('v4-guardian-idle-'+cycle+'-'+tick,period);
 }
 const next=cycle+1;
 await step.do('v4-guardian-rollover-'+next,
  {retries:{limit:12,delay:'30 seconds',backoff:'exponential'},timeout:'2 minutes'},
  async()=>{
   const id=await guardianInstanceId(next);
   try{await env.MATCH_WORKFLOW.create({id,params:{mode:'guardian',cycle:next}});}
   catch(error){if(!exists(error))throw error;}
   return {created:true};
  });
 return {status:'ROLLED_OVER',cycle:next};
}
