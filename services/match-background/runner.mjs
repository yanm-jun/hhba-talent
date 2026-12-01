import {validStageLane} from './stages.mjs';
// Independent driver. Only sanitized control status and error codes are
// persisted by the workflow; resumes, provider replies and tickets stay private.
const safeCode=(v,fallback)=>typeof v==='string'&&/^(?:AI_[A-Z0-9_]{3,90}|BACKGROUND_[A-Z0-9_]{3,90})$/.test(v)?v:fallback;
const retry=code=>Object.assign(Error('BACKGROUND_PHASE_RETRY:'+code),{code});
const retryCode=e=>safeCode(e?.code||String(e?.message||'').match(/^BACKGROUND_PHASE_RETRY:([A-Z0-9_]+)$/)?.[1],'AI_BACKGROUND_TRANSPORT_INTERRUPTED');
const stopCodes=new Set(['AI_AGENT_CANCELLED','AI_TASK_USER_CANCELLED','AI_AUTH_SESSION_EXPIRED','AI_TASK_SUPERSEDED','AI_TASK_CLOSED','AI_TASK_NOT_ACTIVE','AI_BACKGROUND_TICKET_INVALID','AI_CHECKPOINT_EXPIRED']);
const permanentCodes=new Set(['AI_PROVIDER_KEY_REJECTED','AI_PROVIDER_BALANCE_INSUFFICIENT','AI_PROVIDER_NOT_CONFIGURED','AI_PROVIDER_UNSUPPORTED','AI_PROVIDER_REQUEST_REJECTED','AI_PROVIDER_REDIRECT_BLOCKED','AI_BACKGROUND_REQUEST_INVALID','AI_BACKGROUND_REDIRECT_BLOCKED','AI_CHECKPOINT_INVALID','AI_BACKGROUND_TASK_PAUSED','AI_CHECKPOINT_ALREADY_USED','AI_JOB_LANE_REQUIRES_JOB_STEP','AI_JOB_EXECUTOR_DISABLED']);
const recoverableCodes=new Set(['AI_PHASE_RESOURCE_YIELD','AI_PIPELINE_STATE_INVALID','AI_BACKGROUND_EXECUTION_FAILED','AI_BACKGROUND_HTTP_408','AI_BACKGROUND_HTTP_425','AI_PROVIDER_NETWORK_ERROR','AI_PROVIDER_UPSTREAM_ERROR','AI_PROVIDER_TIMEOUT','AI_PROVIDER_RATE_LIMITED','AI_PROVIDER_UNAVAILABLE','AI_PROVIDER_RESPONSE_INVALID','AI_PROVIDER_RESPONSE_EMPTY','AI_PROVIDER_INCOMPLETE','AI_CHECKPOINT_DB_UNAVAILABLE','AI_CHECKPOINT_LEASE_LOST','AI_CHECKPOINT_STORAGE_UNAVAILABLE','AI_BACKGROUND_SCHEDULE_UNAVAILABLE','AI_EDGE_RESOURCE_EXHAUSTED','AI_EDGE_DAILY_LIMIT','AI_BACKGROUND_RESPONSE_INVALID','AI_BACKGROUND_TRANSPORT_INTERRUPTED','AI_BACKGROUND_RESPONSE_INCOMPLETE','AI_TASK_IN_PROGRESS']);
const pending=(error)=>({status:'RECOVERING',error});
export function recoveryDelaySeconds(code,streak=1){
 // A lease is released by its owner or expires after a few minutes. Do not
 // turn temporary ownership contention into a half-hour research delay.
 if(code==='AI_TASK_IN_PROGRESS')return Math.min(60,15*Math.max(1,streak));
 // Transient network, provider or Cloudflare resource trouble must not park
 // the matching workflow for a half hour. The sleep is durable and does not
 // consume paid AI calls while waiting; there is no task-wide attempt cap.
 const ordinary=[15,30,60,120,300,600,1800][Math.min(6,Math.max(0,streak-1))];
 if(code==='AI_EDGE_DAILY_LIMIT')return 3600;
 if(code==='AI_PROVIDER_RATE_LIMITED')return Math.min(600,Math.max(60,ordinary));
 if(code==='AI_EDGE_RESOURCE_EXHAUSTED')return Math.min(300,Math.max(180,ordinary));
 return Math.min(300,ordinary);
}
export async function requestPhase(fetcher,ticket,{diagnostic=false,recovery,lane,stagedFallback=false}={}){
 const terminal=(status,error)=>diagnostic?{status,...(error?{error}: {})}:status;
 let response;
 try{response=await fetcher('https://hhba.work/api/match-v4/background-step',{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket,...(recovery&&recoverableCodes.has(recovery)?{recovery}:{}),...(validStageLane(lane)?{lane}:{}),...(stagedFallback===true?{staged_fallback:true}:{})})});}
 catch(e){if(e instanceof TypeError&&/invalid redirect|invalid url|invalid header/i.test(e.message))return terminal('FAILED','AI_BACKGROUND_REQUEST_INVALID');throw retry('AI_BACKGROUND_TRANSPORT_INTERRUPTED');}
 if(response.status>=300&&response.status<400){await response.body?.cancel().catch(()=>{});return terminal('FAILED','AI_BACKGROUND_REDIRECT_BLOCKED');}
 if(!response.ok){
  let raw='';try{raw=await response.text();}catch{}
  let body={};try{body=JSON.parse(raw)||{};}catch{}
  const code=safeCode(body.error,/\b1102\b|exceededResources|worker exceeded resource/i.test(raw)?'AI_EDGE_RESOURCE_EXHAUSTED':/\b1027\b/i.test(raw)?'AI_EDGE_DAILY_LIMIT':'AI_BACKGROUND_HTTP_'+response.status);
  if(stopCodes.has(code))return terminal('STOP',code);
  if(permanentCodes.has(code))return terminal('FAILED',code);
  if(code==='AI_TASK_IN_PROGRESS'&&diagnostic){
   const delay=Number(body.retry_after_seconds),lease=body.lease_state;
   return {status:'RECOVERING',error:code,...(Number.isSafeInteger(delay)&&delay>=3&&delay<=60?{retry_after_seconds:delay}:{}),...(['ACTIVE','EXPIRED','FREE'].includes(lease)?{lease_state:lease}:{})};
  }
  if(recoverableCodes.has(code)||response.status===408||response.status===425||response.status===429||response.status>=500)throw retry(code);
  return terminal('FAILED',code);
 }
 // Consume SSE incrementally: a committed terminal event is authoritative even
 // if the connection subsequently drops during metrics or cleanup.
 const reader=response.body?.getReader();if(!reader)throw retry('AI_BACKGROUND_RESPONSE_INCOMPLETE');
 const decoder=new TextDecoder();let buffer='';
 try{while(true){
  let chunk;try{chunk=await reader.read();}catch{throw retry('AI_BACKGROUND_TRANSPORT_INTERRUPTED');}
  buffer+=(chunk.done?decoder.decode():decoder.decode(chunk.value,{stream:true}));
  buffer=buffer.replace(/\r\n/g,'\n');
  const frames=buffer.split('\n\n');buffer=frames.pop()||'';
  if(chunk.done&&buffer.trim())frames.push(buffer);
  for(const event of frames){
  const kind=event.split('\n').find(x=>x.startsWith('event: '))?.slice(7);
  if(kind!=='complete'&&kind!=='failure')continue;
  const line=event.split('\n').find(x=>x.startsWith('data: '));
  if(!line)continue;
  let value;try{value=JSON.parse(line.slice(6));}catch{throw retry('AI_BACKGROUND_RESPONSE_INVALID');}
  if(kind==='failure'){
   const code=safeCode(value?.error,'AI_BACKGROUND_EXECUTION_FAILED');
   if(stopCodes.has(code))return terminal('STOP',code);
   if(permanentCodes.has(code))return terminal('FAILED',code);
   if(value?.retryable||recoverableCodes.has(code))throw retry(code);
   return terminal('FAILED',code);
  }
  if(value?.status==='COMPLETE')return terminal('COMPLETE');
  if(value?.status==='HANDOFF')return diagnostic&&validStageLane(value.next_lane)?{status:'HANDOFF',next_lane:value.next_lane}:terminal('HANDOFF');
   if(value?.status==='CONTINUE'&&value?.waiting_for_jobs===true)return terminal('WAIT_JOBS');
   if(value?.status==='CONTINUE')return value?.fallback===true&&diagnostic?{status:'CONTINUE',fallback:true}:terminal('CONTINUE');
  }
  if(chunk.done)break;
 }}finally{try{reader.releaseLock();}catch{}}
 throw retry('AI_BACKGROUND_RESPONSE_INCOMPLETE');
}
// Each job-step is a distinct Pages invocation with its own resource budget,
// encrypted continuation and revision-fenced D1 lease. The Workflow carries
// only an opaque ticket; no CV, job URL or model response leaves Pages.
const jdControl=(value)=>{
 const status=['DONE','CONTINUE','EMPTY','WAIT','RETRY','STALE','DISABLED','FINISHED'].includes(value?.status)?value.status:'DEFERRED';
 return {status,...(['WAIT','RETRY','DEFERRED'].includes(status)?{error:safeCode(value?.error,'AI_BACKGROUND_RESPONSE_INVALID')}: {})};
};
// A JD may take minutes of real employer research and model reasoning.
// Consume heartbeat frames without buffering private data or waiting for
// the socket to close; the first terminal frame is authoritative even if
// Cloudflare leaves the stream open for metrics flushing.
export async function readIndependentJobControlResponse(response){
 if(!(response.headers.get('content-type')||'').toLowerCase().includes('text/event-stream')){
  const data=await response.json().catch(()=>null);
  return jdControl(data);
 }
 const reader=response.body?.getReader();
 if(!reader)return {status:'DEFERRED',error:'AI_BACKGROUND_RESPONSE_INCOMPLETE'};
 const decoder=new TextDecoder();let buffer='';
 try{
  while(true){
   let chunk;try{chunk=await reader.read();}catch{return {status:'DEFERRED',error:'AI_BACKGROUND_TRANSPORT_INTERRUPTED'};}
   buffer+=(chunk.done?decoder.decode():decoder.decode(chunk.value,{stream:true}));
   buffer=buffer.replace(/\r\n/g,'\n');
   const frames=buffer.split('\n\n');buffer=frames.pop()||'';
   if(chunk.done&&buffer.trim())frames.push(buffer);
   for(const frame of frames){
    const lines=frame.split('\n');
    const kind=lines.find(x=>x.startsWith('event:'))?.slice(6).trim();
    if(kind!=='complete'&&kind!=='failure')continue;
    const payloadLine=lines.find(x=>x.startsWith('data:'));
    if(!payloadLine)return {status:'DEFERRED',error:'AI_BACKGROUND_RESPONSE_INVALID'};
    let data;try{data=JSON.parse(payloadLine.slice(5).trim());}catch{return {status:'DEFERRED',error:'AI_BACKGROUND_RESPONSE_INVALID'};}
    if(kind==='complete')return jdControl(data);
    const code=safeCode(data?.error,'AI_BACKGROUND_EXECUTION_FAILED');
    if(stopCodes.has(code))return {status:'STOP',error:code};
    if(permanentCodes.has(code))return {status:'FAILED',error:code};
    return {status:'DEFERRED',error:code};
   }
   if(chunk.done)break;
   // Bound memory if an unexpected source streams no valid frame delimiter.
   if(buffer.length>8192)return {status:'DEFERRED',error:'AI_BACKGROUND_RESPONSE_INVALID'};
  }
 }finally{try{reader.releaseLock();}catch{}}
 return {status:'DEFERRED',error:'AI_BACKGROUND_RESPONSE_INCOMPLETE'};
}
// Canonical Cloudflare Pages production and the same project's verified custom
// hostname are the only two job-step destinations. Background tickets never
// leave HHBA-owned origins and redirects are never followed.
const V4_JOB_PAGES_ORIGIN='https://hhba-talent.pages.dev';
const V4_JOB_CUSTOM_ORIGIN='https://hhba.work';
export async function requestIndependentJobPhase(fetcher,ticket,lane){
 if(!['verification','reporting'].includes(lane))return {status:'INVALID'};
 const pathname='/api/match-v4/background-job-step';
 const init={method:'POST',redirect:'manual',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket,lane,stream:true})};
 let response;
 try{
  // Pages' own production hostname bypasses optional custom-domain routing.
  // One origin fetch is the normal case: NO extra calls or model work.
  response=await fetcher(V4_JOB_PAGES_ORIGIN+pathname,init);
 }catch{
  // Production observation: dozens of repeated Worker-to-Pages transport
  // interruptions while both workflows stayed "running" but delivered 0
  // reports. Only a failure before receiving any HTTP response may invoke
  // this same-project transport fallback. D1 lease fencing protects against
  // a delayed first request, and only the original job ticket is reused.
  console.warn('HHBA_V4_JOB_TRANSPORT_PRIMARY_INTERRUPTED',JSON.stringify({lane}));
  try{response=await fetcher(V4_JOB_CUSTOM_ORIGIN+pathname,init);}
  catch{return {status:'DEFERRED',error:'AI_BACKGROUND_TRANSPORT_INTERRUPTED'};}
 }
 try{
  if(response.status>=300&&response.status<400){
   await response.body?.cancel().catch(()=>{});
   return {status:'FAILED',error:'AI_BACKGROUND_REDIRECT_BLOCKED'};
  }
  if(!response.ok){
   const raw=(await response.text().catch(()=>'' )).slice(0,4096);
   let body=null;try{body=JSON.parse(raw);}catch{}
   const code=safeCode(body?.error,/1102|exceededResources|worker exceeded resource/i.test(raw)
    ?'AI_EDGE_RESOURCE_EXHAUSTED':response.status>=500?'AI_BACKGROUND_HTTP_'+response.status:'AI_BACKGROUND_EXECUTION_FAILED');
   if(stopCodes.has(code))return {status:'STOP',error:code};
   if(permanentCodes.has(code))return {status:'FAILED',error:code};
   return {status:'DEFERRED',error:code};
  }
  return await readIndependentJobControlResponse(response);
 }catch{return {status:'DEFERRED',error:'AI_BACKGROUND_TRANSPORT_INTERRUPTED'};}
}
// Dedicated verification and reporting Workflows MUST NEVER call
// /background-step: it holds the discovery/master-checkpoint D1 lease.
// They consume only revision-fenced per-job reservations, so a long AI
// discovery call cannot block JD verification and neither side steals a lease.
export async function driveIndependentJobLane(step,ticket,fetcher,{lane,maxSteps=400}={}){
 if(!['verification','reporting'].includes(lane))return {status:'FAILED',error:'AI_BACKGROUND_REQUEST_INVALID'};
 // Probe one slot while contended; regain two sibling calls after work advances.
 let contentionProbe=false;
 for(let phase=0;phase<maxSteps;phase++){
  let state;
  try{
   state=await step.do('independent-'+lane+'-'+phase,{retries:{limit:5,delay:'15 seconds',backoff:'exponential'},timeout:'30 minutes'},async()=>{
    const responses=await Promise.allSettled(Array.from({length:contentionProbe?1:2},()=>requestIndependentJobPhase(fetcher,ticket,lane)));
    const values=responses.map(x=>x.status==='fulfilled'?x.value:{status:'DEFERRED'});
    const stopping=values.find(x=>x.status==='STOP'||x.status==='FAILED');
    if(stopping)return stopping;
    if(values.some(x=>x.status==='FINISHED'))return {status:'COMPLETE'};
    const completed=values.filter(x=>x.status==='DONE').length;
    if(completed)console.info('HHBA_V4_INDEPENDENT_JOB_COMPLETED',JSON.stringify({count:completed,lane}));
    if(values.some(x=>x.status==='DONE'||x.status==='CONTINUE'))return {status:'CONTINUE'};
    if(values.every(x=>x.status==='DISABLED'))return {status:'FAILED',error:'AI_JOB_EXECUTOR_DISABLED'};
    if(values.some(x=>x.status==='RETRY'||x.status==='DEFERRED')){
     const code=values.find(x=>x.status==='RETRY'&&x.error)?.error||values.find(x=>x.error)?.error||'AI_BACKGROUND_EXECUTION_FAILED';
     console.warn('HHBA_V4_INDEPENDENT_JOB_RETRY',JSON.stringify({lane,error:code}));
     return {status:'RETRY',error:code};
    }
    if(values.some(x=>x.status==='WAIT'))return {status:'WAIT',error:values.find(x=>x.status==='WAIT')?.error||'AI_JOB_LEASE_WAIT'};
    return {status:'IDLE'};
   });
  }catch(e){
   const error=retryCode(e);
   console.warn('HHBA_V4_INDEPENDENT_LANE_RECOVERY',JSON.stringify({lane,phase,error}));
   state={status:'RETRY'};
  }
  if(state?.status==='COMPLETE'||state?.status==='STOP'||state?.status==='FAILED')return state;
  contentionProbe=state?.status==='WAIT';
  if(state?.status==='CONTINUE')continue;
  if(state?.status==='IDLE'&&typeof step.waitForEvent==='function'){
   // No eligible/leased/pending job exists. Discovery signals wake_<lane>
   // as soon as it persists more work; do not waste hundreds of 30-second
   // Workflow steps and then claim a workflow rollover is research progress.
   // A timeout is only a durability recheck, not a research or model cap.
   try{await step.waitForEvent('independent-'+lane+'-wake-'+phase,{
    type:'wake_'+lane,timeout:'5 minutes'
   });}catch{console.info('HHBA_V4_INDEPENDENT_IDLE_RECHECK',JSON.stringify({lane}));}
   continue;
  }
  // Busy/cooling-down job queues need a timed retry, not an idle event wait.
  // A renewed lease or retry window can become ready without a queue wake.
  const cooldown=state?.error==='AI_PROVIDER_RATE_LIMITED'?'120 seconds':
   state?.error==='AI_EDGE_RESOURCE_EXHAUSTED'?'90 seconds':
   state?.status==='WAIT'?'45 seconds':
   state?.status==='RETRY'?'45 seconds':'30 seconds';
  await step.sleep('independent-'+lane+'-idle-'+phase,cooldown);
 }
 return pending('AI_BACKGROUND_WORKFLOW_ROLLOVER');
}

// Rotate before the free Workflow step ceiling; the Pages checkpoint, not
// the Workflow step history, is authoritative. This is not a task-wide cap.
export async function driveBackgroundMatch(step,ticket,fetcher,{maxSteps=400,lane,jobsEnabled=false}={}){
 let streak=0,waitJobsStreak=0,recovery,currentLane=validStageLane(lane)?lane:null,stagedOrigin=validStageLane(lane);
 // A sleeping stage consumes no new AI requests or repeated polling steps.
 // Cloudflare buffers an event even if it arrives before waitForEvent.
 if(currentLane&&currentLane!=='discovery'){
  // Old Workflows could remain blocked for 24 hours when the initial stage
  // wake was missed. A timeout here is only an idle check; D1 still owns
  // every queue claim and the session is revalidated before every AI call.
  let wake=null;
  try{wake=await step.waitForEvent('initial-'+currentLane,
   {type:'wake_'+currentLane,timeout:'5 minutes'});}
  catch{console.info('HHBA_V4_STAGE_INITIAL_WAKE_TIMEOUT',JSON.stringify({lane:currentLane}));}
  if(wake?.done||wake?.payload?.done)return {status:'COMPLETE'};
  // Hard fence: stage Workflows are NEVER allowed to become master-phase
  // drivers, even when a rollout accidentally omits jobsEnabled.
  if(!jobsEnabled)return {status:'FAILED',error:'AI_JOB_EXECUTOR_DISABLED'};
  return driveIndependentJobLane(step,ticket,fetcher,{lane:currentLane,maxSteps});
 }
 for(let phase=0;phase<maxSteps;phase++){
  let state;
  try{
   state=await step.do('resume-research-phase-'+phase,{retries:{limit:5,delay:'15 seconds',backoff:'exponential'},timeout:'30 minutes'},async()=>{
    try{
     const primary=requestPhase(fetcher,ticket,{diagnostic:true,recovery,lane:currentLane,stagedFallback:stagedOrigin&&!currentLane});
     // A staged discovery worker must not await expensive JD invocations.
     // Verification has its own durable Workflow, awakened as soon as the
     // first encrypted candidate checkpoint is queued. Legacy single-driver
     // mode still fans out work here for backward compatibility.
     if(!jobsEnabled||currentLane==='discovery')return await primary;
     // Keep the primary discovery phase moving. Large parallel Pages/model
     // bursts risk exhausting a Cloudflare Free invocation and delaying the
     // workflow even when its own research step has already finished. Spread
     // the *same queued jobs* across future durable phases (no task/job cap).
     const jobs=currentLane==='reporting'?['reporting','reporting']:
      currentLane==='verification'?['verification','reporting']:
      phase%3===2?['verification','reporting']:['verification','verification'];
     const result=await Promise.allSettled([primary,...jobs.map(name=>requestIndependentJobPhase(fetcher,ticket,name))]);
     const main=result[0];
     if(main.status==='rejected')throw main.reason;
     const completed=result.slice(1).filter(x=>x.status==='fulfilled'&&x.value.status==='DONE').length;
     if(completed)console.info('HHBA_V4_INDEPENDENT_JOB_COMPLETED',JSON.stringify({count:completed}));
     return main.value;
    }
    catch(e){
     const error=retryCode(e);
     // Expected transport/host/provider failure is a durable recovery outcome,
     // NOT a terminal Workflow failure or a discarded research task.
     console.warn('HHBA_MATCH_RECOVERY_WAIT',JSON.stringify({phase,error}));
     return pending(error);
    }
   });
  }catch(e){
   // Actual Workflow/runtime failure leaves an errored instance for the
   // registered watchdog. Never turn it into a terminal successful instance.
   const error=retryCode(e);console.warn('HHBA_MATCH_WORKFLOW_INTERRUPTED',JSON.stringify({phase,error}));throw retry(error);
  }
  const result=typeof state==='string'?{status:state}:state;
  if(result?.status==='WAIT_JOBS'){
    // Independent job invocations were already dispatched during this
    // phase. Sleep durably rather than hot-looping on the same R2 checkpoint.
    // There is no cap on jobs or total research rounds.
    streak=0;recovery=undefined;waitJobsStreak++;
    // The independent result stream already delivers directly to the user.
    // Reduce background coordinator polling after prolonged unchanged waits,
    // preserving both queued work and unrestricted model research.
    const wait=waitJobsStreak<=2?'30 seconds':waitJobsStreak<=8?'2 minutes':'5 minutes';
    await step.sleep('wait-independent-jobs-'+phase,wait);
    continue;
   }
  if(result?.status==='CONTINUE'){
    if(result.fallback===true)currentLane=null;
    waitJobsStreak=0;streak=0;recovery=undefined;continue;
   }
   if(result?.status==='HANDOFF'){
    if(currentLane==='verification'&&jobsEnabled&&result.next_lane==='discovery'){
     // Verification is allowed to research already queued JDs before the
     // discovery stage finishes. Never take over its main checkpoint lease.
     // The two revision-fenced job calls above are independent and persisted.
     await step.sleep('early-verification-'+phase,'30 seconds');
     streak=0;recovery=undefined;continue;
    }
    if(!currentLane){streak=0;continue;}
    const wake=await step.waitForEvent('next-'+currentLane+'-'+phase,{type:'wake_'+currentLane,timeout:'24 hours'});
    if(wake?.done||wake?.payload?.done)return {status:'COMPLETE'};
    streak=0;recovery=undefined;continue;
   }
  if(['COMPLETE','STOP','FAILED'].includes(result?.status))return result;
  const error=safeCode(result?.error,'AI_BACKGROUND_RESPONSE_INVALID');
  recovery=error;
  const ordinaryDelay=recoveryDelaySeconds(error,++streak);
  const seconds=error==='AI_TASK_IN_PROGRESS'&&Number.isSafeInteger(result?.retry_after_seconds)?Math.max(3,Math.min(60,result.retry_after_seconds)):ordinaryDelay;
  console.info('HHBA_MATCH_RECOVERY_SCHEDULED',JSON.stringify({phase,error,streak,seconds,...(result?.lease_state?{lease_state:result.lease_state}:{})}));
  // Durable sleep releases the execution slot. On wake, Pages re-checks
  // session authorization and acquires the same exclusive research lease.
  // Cloudflare WorkflowStep.sleep(number) interprets numbers as MILLISECONDS,
  // while recoveryDelaySeconds deliberately computes SECONDS. An old 1800
  // second backoff became a 1.8 second busy loop and exhausted recovery steps.
  // Use the explicit duration string to preserve the intended pacing.
  await step.sleep('recover-research-phase-'+phase,seconds+' seconds');
 }
 return pending('AI_BACKGROUND_WORKFLOW_ROLLOVER');
}

// The registered watchdog remains the primary recovery authority. An
// explicitly authorized task request may also claim a due restart atomically,
// so an interrupted research task need not wait for a scheduled cron tick.
const recoverableInstance=state=>state?.status==='errored'||(state?.status==='complete'&&(['RECOVERING','RECOVERY_REQUIRED'].includes(state.output?.status)||state.output?.status==='FAILED'&&(!state.output?.error||recoverableCodes.has(state.output.error))));
export async function scheduleWorkflowInstance(workflow,instance,ticket,{diagnostic=false,lane,jobsEnabled=false}={}){
 try{await workflow.create({id:instance,params:{ticket,...(validStageLane(lane)?{lane}:{}),...(jobsEnabled?{jobsEnabled:true}:{})}});return true;}
 catch(e){if(!(e instanceof Error)||!e.message.includes('(instance.already_exists)'))throw e;}
 const existing=await workflow.get(instance),current=await existing.status();
 if(current?.status==='waiting'||recoverableInstance(current)){
  const error=safeCode(current?.output?.error,current?.output?.status==='FAILED'?'AI_BACKGROUND_EXECUTION_FAILED':'AI_BACKGROUND_RECOVERING');
  return diagnostic?pending(error):true;
 }
 return ['queued','running'].includes(current?.status);
}

 // Registry stores only opaque workflow instance IDs, not tickets, CVs,
 // applicant identities or session tokens. Restart uses the original workflow
 // parameters and Pages independently checks the active authorization.
// A due recoverable instance may be restarted when a Pages-authorized task
// asks to resume. The same D1 compare-and-set as the cron watchdog fences
// concurrent callers; Workflow itself never decides task authorization.
export async function restartRecoveredWorkflowOnAuthorizedStart(db,workflow,id,{now=Date.now()}={}){
 if(!db?.prepare||!workflow||! /^[a-f0-9]{64}$/.test(id))return false;
 try{
  const instance=await workflow.get(id),state=await instance.status();
  if(!recoverableInstance(state)||typeof instance.restart!=='function')return false;
  const claim=await db.prepare('UPDATE match_watchdog_instances SET next_check=? WHERE instance_id=? AND next_check<=? AND expires_at>?')
   .bind(now+5*60000,id,now,now).run();
  if(claim?.meta?.changes!==1)return false;
  await instance.restart();
  console.info('HHBA_MATCH_AUTHORIZED_WORKFLOW_RESUME',JSON.stringify({state:state.status}));
  return true;
 }catch{console.warn('HHBA_MATCH_AUTHORIZED_WORKFLOW_RESUME_DEFERRED');return false;}
}
export async function registerWatchdogInstance(db,instance,now=Date.now(),lane=null){
 if(!db||! /^[a-f0-9]{64}$/.test(instance))return;
 const stageLane=['verification','reporting','discovery'].includes(lane)?lane:null;
 // The stage lane is not personal information. A dormant verification/reporting
 // Workflow has no reliable wake source if its first event was missed.
 const registered=await db.prepare(
  'INSERT INTO match_watchdog_instances (instance_id,next_check,expires_at,stage_lane) VALUES (?,?,?,?) '+
  'ON CONFLICT(instance_id) DO UPDATE SET expires_at=excluded.expires_at,stage_lane=COALESCE(excluded.stage_lane,stage_lane)'
 ).bind(instance,now,now+24*3600000,stageLane).run();
 if(registered?.success!==true)throw Error('AI_BACKGROUND_WATCHDOG_UNAVAILABLE');
}
export async function inspectWatchdogInstances(db,workflow,{now=Date.now(),batch=8}={}){
 if(!db||!workflow)return {checked:0,restarted:0,awakened:0};
 // Fair, due-time pagination. A subsequent cron pass handles remaining rows.
 const result=await db.prepare('SELECT instance_id,expires_at,stage_lane FROM match_watchdog_instances WHERE next_check<=? ORDER BY next_check,instance_id LIMIT ?').bind(now,batch).all();
 let checked=0,restarted=0,awakened=0;
 for(const row of result.results||[]){
  const id=row.instance_id;checked++;
  if(!/^[a-f0-9]{64}$/.test(id)){await db.prepare('DELETE FROM match_watchdog_instances WHERE instance_id=?').bind(id).run();continue;}
  if(row.expires_at<=now){await db.prepare('DELETE FROM match_watchdog_instances WHERE instance_id=? AND expires_at<=?').bind(id,now).run();continue;}
  // Atomically claim the due check before attempting restart. A concurrent
  // cron or manual watchdog invocation cannot start another recovery.
  const claim=await db.prepare('UPDATE match_watchdog_instances SET next_check=? WHERE instance_id=? AND next_check<=? AND expires_at>?').bind(now+5*60000,id,now,now).run();
  if(claim?.meta?.changes!==1)continue;
  try{
   const instance=await workflow.get(id),state=await instance.status();
   if(recoverableInstance(state)){
    if(typeof instance.restart==='function'){await instance.restart();restarted++;}
   }else if(state?.status==='waiting'&&['verification','reporting'].includes(row.stage_lane)){
    // All queued/leased claims remain fenced by D1 and session authorization.
    // This event cannot manufacture a report or start a duplicate model call.
    // It fixes missed wake events and old 24h initial waitForEvent timeouts.
    await instance.sendEvent({type:'wake_'+row.stage_lane,payload:{done:false}});
    awakened++;
   }else if(['complete','terminated','paused'].includes(state?.status)){
    await db.prepare('DELETE FROM match_watchdog_instances WHERE instance_id=?').bind(id).run();continue;
   }
   if(['running','waiting','queued'].includes(state?.status)){
    // 20 reports can take more than one day. Keep only still-existing,
    // nonterminal Workflow entries enrolled instead of silently dropping
    // every authorized recovery after the first 24 hours.
    await db.prepare('UPDATE match_watchdog_instances SET expires_at=? WHERE instance_id=? AND expires_at>?')
     .bind(now+24*3600000,id,now).run();
   }
  }catch{/* a temporary platform failure must not discard an authorized instance */}

 }
 return {checked,restarted,awakened};
}
