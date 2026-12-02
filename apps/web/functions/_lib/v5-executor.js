// HHBA V5 deterministic single-step backend. A durable Workflow invokes this
// endpoint repeatedly; no browser session or JD verifier owns a child queue.
import {internationalContext,internationalCandidateAllowed} from './v5-international.js';
import {internationalAssetDb,internationalAssetHints} from './v5-international-assets.js';
import {v5ReportTarget,eligibleJob,addResearchBatch,addStreamedJob,normalizeJob,acceptsReport,putReport,publicSnapshot} from './v5-core.js';
import {discoveryPrompt,reportPrompt,profilePrompt,v5Call} from './v5-provider.js';
import {sessionValid} from './real-auth.js';
import {v5Acquire,v5Commit,v5ReadState,v5Release,v5RenewLease,v5RecordFailure,v5TaskRow,v5Checkpoint,v5Cancel} from './v5-store.js';
import {v5AdmissionEnabled,v5AdmissionAcquire,v5AdmissionRenew,v5AdmissionRelease} from './v5-admission.js';
import {v5ProbeJobSource} from './v5-source-check.js';
import {v5PublicAssetHints,v5SaveDiscoveredPublicHints,v5RecordPublicSourceProbe,v5CountPublicHintReuse} from './v5-public-assets.js';
import {v5ArchiveCreate} from './v5-archive.js';
import {v5CollectVerifiedJobJd} from './v5-verified-public-jd.js';
import {readFreshJobJdByUrl} from './job-jd-archive.js';
import {v5BackfillPublicJdIdentities} from './v5-jd-backfill.js';
// Optional public source validation runs AFTER each private report checkpoint
// but can overlap with later paid AI research in that same V5 durable step.
// Keep a strict bound on outbound slots; no candidate count or research cap.
export function v5PublicSourceQueue(verify,{parallel=2}={}){
 const width=Math.min(2,Math.max(1,Math.floor(parallel)||1)),pending=[];
 return {
  enqueue(source){
   const precedent=pending.length>=width?pending[pending.length-width]:Promise.resolve();
   const ticket=precedent.catch(()=>null).then(()=>verify(source)).catch(()=>null);
   pending.push(ticket);
   return ticket;
  },
  async drain(){await Promise.allSettled(pending);return pending.length;}
 };
}

import {v5ResumeSegments,v5MergeProfileSegments} from './v5-resume-segments.js';
// Separate optional consent captured before research; never inferred for old tasks.
// COMPLETE must retry archival without repeating paid model calls.
export async function v5ArchiveOnCompletion(env,id,owner=null){
 let state;
 try{state=await v5ReadState(env,id);}
 catch{return {enabled:true,archived:false,retry:true};}
 if(state.auto_archive_consent!==true||!Array.isArray(state.reports)||!state.reports.length)
  return {enabled:false,archived:false};
 try{
  const row=await v5TaskRow(env,id,owner);
  if(!['COMPLETE','CANCELLED'].includes(row.state))return {enabled:true,archived:false};
  const result=await v5ArchiveCreate(env,id,row.owner_hash,{consent:true});
  return {enabled:true,archived:result.archived===true};
 }catch{return {enabled:true,archived:false,retry:true};}
}
const sanitizeCode=e=>/^(?:V5_|AI_V5_)[A-Z0-9_]+$/.test(e?.code||'')?e.code:'AI_V5_STEP_FAILED';
// Only aggregate token counts and timings, never prompts, private CVs or responses.
function trackUsage(state,stage,result){
 const positive=n=>Number.isFinite(n)?Math.max(0,Math.floor(n)):0;
 const input=positive(result?.usage?.input_tokens),output=positive(result?.usage?.output_tokens);
 const duration=positive(result?.latency_ms);
 const cachedRaw=result?.usage?.input_tokens_details?.cached_tokens;
 const cacheReported=Number.isSafeInteger(cachedRaw)&&cachedRaw>=0;
 const cached=cacheReported?positive(cachedRaw):0;
 state.model_usage={input_tokens:(state.model_usage?.input_tokens||0)+input,
  output_tokens:(state.model_usage?.output_tokens||0)+output,
  cached_input_tokens:(state.model_usage?.cached_input_tokens||0)+cached,
  cache_usage_reported_calls:(state.model_usage?.cache_usage_reported_calls||0)+(cacheReported?1:0)};
 state.stage_usage=state.stage_usage||{};
 const old=state.stage_usage[stage]||{};
 state.stage_usage[stage]={calls:(old.calls||0)+1,input_tokens:(old.input_tokens||0)+input,
  output_tokens:(old.output_tokens||0)+output,cached_input_tokens:(old.cached_input_tokens||0)+cached,
  cache_usage_reported_calls:(old.cache_usage_reported_calls||0)+(cacheReported?1:0),
  total_latency_ms:(old.total_latency_ms||0)+duration,
  last_latency_ms:duration};
}
// Parallelize paid report research only within a single D1 owner lease.
// Every completed result is checkpointed serially before slower siblings finish.
// Provider-responsive limits affect concurrent API calls, not AI research
// rounds, candidate counts or the twenty-report delivery target.
export function v5Concurrency(env,state,task,{now=Date.now()}={}){
 // Backpressure is driven by observed provider health, not a cap on research
 // rounds or candidate discovery. Start cautiously; increase only after
 // successful scored reports. The operator may set a lower ceiling.
 const configured=Number.parseInt(env?.HHBA_V5_REPORT_CONCURRENCY||'4',10);
 const ceiling=Math.min(8,Math.max(1,Number.isFinite(configured)?configured:4));
 if(ceiling===1)return 1;
 if((task?.failure_streak||0)>0||task?.last_error_code==='AI_V5_PROVIDER_RATE_LIMIT'||
  (state?.provider_throttle_until||0)>now)return 1;
 const reference=state?.stage_usage?.['reference-report'];
 if(!reference?.calls)return Math.min(ceiling,2);
 const avg=reference.total_latency_ms/reference.calls;
 const proven=reference.calls>=8&&avg<20000?8:reference.calls>=4&&avg<30000?4:2;
 return Math.min(ceiling,proven);
}
export async function researchOne(env,state,job,{fetcher,probeSource,signal=null}){
 if(signal?.aborted)throw Object.assign(Error('V5_LEASE_LOST'),{code:'V5_LEASE_LOST'});
 const sourceStatus=job.source_checked_at?job.source_status:await probeSource(job.source_url,{fetcher});
 if(['SOURCE_CLOSED','SOURCE_REJECTED'].includes(sourceStatus))
  return {jobId:job.id,sourceStatus,excluded:true};
 // Prefer a source-backed official JD BEFORE spending tokens on scoring.
 // Independent public verification uses an allowlisted direct/ATS locator,
 // with its own short deadline; it receives URL only, never the applicant CV.
 // An unsupported/blocked source remains an explicitly AI-reference job.
 let officialJd=null;
 if(!internationalContext(state))try{
  officialJd=await readFreshJobJdByUrl(env,job.source_url);
  if(!officialJd){
   const checked=await v5CollectVerifiedJobJd(env,{source_url:job.source_url},{fetcher});
   if(checked.status==='VERIFIED_JD_ARCHIVED')
    officialJd=await readFreshJobJdByUrl(env,job.source_url);
  }
  if(officialJd?.fresh!==true||officialJd.canonical_url!==job.source_url||
    officialJd.posting_status==='CLOSED'||!officialJd.id||!officialJd.jd_sha256||
    typeof officialJd.full_jd!=='string'||officialJd.full_jd.length<80)officialJd=null;
 }catch{officialJd=null;} // Source failures cannot stop private matching.
 if(signal?.aborted)throw Object.assign(Error('V5_LEASE_LOST'),{code:'V5_LEASE_LOST'});
 const output=await v5Call(env,reportPrompt(state,{...job,source_status:sourceStatus},{officialJd}),
  'reference-report',{fetcher,signal});
 const assessment=acceptsReport(output.json,state.resume,{...job,source_status:sourceStatus},{officialJd});
 return {jobId:job.id,sourceStatus,assessment,usage:output.usage,latency_ms:output.latency_ms};
}
function applyResearchResult(state,result){
 const job=state.candidates.find(x=>x.id===result.jobId);
 if(!job||!eligibleJob(job))return;
 job.source_status=result.sourceStatus;job.source_checked_at=job.source_checked_at||Date.now();
 if(result.excluded){
  job.reference_status='DECLINED';job.excluded=true;
  job.reject_reason=internationalContext(state)?'Original job source is closed or unavailable; excluded.':'原始岗位来源不存在或已关闭，不计入参考报告。';
  state.last_event={kind:'SOURCE_EXCLUDED',at:Date.now(),position:job.id};
 }else{
  if(result.assessment.kind==='ACCEPT')result.assessment.report.source_status=result.sourceStatus;
  putReport(state,job.id,result.assessment);
  state.last_event={kind:result.assessment.kind==='ACCEPT'?'REPORT_READY':
   result.assessment.kind==='DECLINE'?'ROLE_DECLINED':'EVIDENCE_RETRY',
   at:Date.now(),position:job.id,
   reason:result.assessment.kind==='INVALID'?result.assessment.reason:undefined};
  trackUsage(state,'reference-report',result);
 }
 state.stage=state.reports.length>=v5ReportTarget(state)?'COMPLETE':state.candidates.some(eligibleJob)?'REPORT':'SEARCH';
 if(state.stage==='COMPLETE')state.status='COMPLETE';
}
export async function v5Execute(env,id,{owner=null,fetcher=fetch,probeSource=v5ProbeJobSource}={}){
 const task=await v5TaskRow(env,id,owner);
 if(task.state!=='RUNNING'){
  if(task.state==='COMPLETE'){
   const saved=await v5ArchiveOnCompletion(env,id,owner);
   if(saved.retry)return {status:'RETRY',error:'V5_ARCHIVE_RETRY',retry_after:120};
  }
  return {status:task.state};
 }
 const claim=await v5Acquire(env,id,owner);
 if(!claim)return {status:'WAIT',reason:'LEASED',retry_after:15};
 let committed=false,permit=null,heartbeat=null;
 let renewing=false,leaseLost=false;
 const executionAbort=new AbortController();
 const markLeaseLost=()=>{
  leaseLost=true;
  if(!executionAbort.signal.aborted)executionAbort.abort();
 };
 try{
  // Across accounts, only claim an executor slot after acquiring the private
  // task lease. A full pool yields without making any paid model request.
  if(v5AdmissionEnabled(env)){
   permit=await v5AdmissionAcquire(env,id,claim.lease);
   if(!permit)return {status:'WAIT',reason:'CAPACITY',retry_after:20};
  }
  // Both leases need renewal during long network-bound provider calls.
  heartbeat=setInterval(()=>{
   if(renewing||leaseLost)return;renewing=true;
   void Promise.all([v5RenewLease(env,claim),
    ...(permit?[v5AdmissionRenew(env,permit)]:[])])
    .then(renewed=>{if(renewed.some(ok=>ok!==true))markLeaseLost();})
    .catch(markLeaseLost).finally(()=>{renewing=false;});
  },45000);
  const state=await v5ReadState(env,id),now=Date.now();
  const intl=internationalContext(state);
  if(intl)internationalAssetDb(env,state);
  // An interrupted final R2 checkpoint may already be COMPLETE while D1 is
  // still RUNNING. Commit the terminal D1 state before acknowledging completion.
  if(state.status==='COMPLETE'){
   state.completed_at_ms=state.completed_at_ms||Date.now();
   await v5Commit(env,claim,state);
   committed=true;
   const saved=await v5ArchiveOnCompletion(env,id,owner);
   return saved.retry?{status:'RETRY',error:'V5_ARCHIVE_RETRY',retry_after:120}:
    {status:'COMPLETE',qualified_reports:state.reports.length,auto_archived:saved.archived};
  }
  // Previous failed attempts are counted only after the next successful
  // encrypted checkpoint, not when a retry merely starts.
  if(task.failure_streak>0){
   state.recovered_steps=(state.recovered_steps||0)+1;
   state.recovered_failures=(state.recovered_failures||0)+task.failure_streak;
  }
  if(state.session_hash){
   const row=await env.HHBA_PNVS_AUTH_DB.prepare(
    'SELECT revoked,expires_at,phone FROM hhba_auth_sessions WHERE token_hash=?'
   ).bind(state.session_hash).first();
   // User-requested background work has a separate, single-task capability
   // lasting no longer than the encrypted task TTL. This DOES NOT authorize
   // account reads or report viewing: those always require a fresh login.
   // A revoked/deleted or cross-account login remains an immediate hard stop.
   const authorized=state.recovery_consent===true&&
    Number.isSafeInteger(state.background_authorized_until_ms)&&
    state.background_authorized_until_ms>now&&
    state.background_authorized_until_ms<=task.created_at_ms+23*3600*1000;
   if(!row||row.revoked||row.phone!==state.session_phone||
      (!sessionValid(row,now)&&!authorized)){
    await v5Cancel(env,id,task.owner_hash);
    return {status:'CANCELLED',reason:row?.revoked?'SESSION_REVOKED':'SESSION_EXPIRED'};
   }
  }
  if(state.next_step_after&&state.next_step_after>now&&!state.candidates.some(eligibleJob))return {
   status:'WAIT',reason:'SOURCE_BACKOFF',retry_after:Math.max(5,Math.ceil((state.next_step_after-now)/1000))};
  if(state.reports.length>=v5ReportTarget(state)){
   state.status='COMPLETE';state.stage='COMPLETE';
   state.completed_at_ms=state.completed_at_ms||Date.now();
  }else if(!state.search_profile){
   // Each private segment is analyzed once, then durably checkpointed.
   // Raw resume paragraphs are NEVER sent to public web search.
   const segments=v5ResumeSegments(state.resume);
   const done=Array.isArray(state.profile_segments)?state.profile_segments:[];
   if(done.length>=segments.length)
    throw Object.assign(Error('V5_PROFILE_SEGMENTS_INVALID'),{code:'V5_PROFILE_SEGMENTS_INVALID'});
   const output=await v5Call(env,profilePrompt(state,{
    resumeText:segments[done.length],part:done.length+1,total:segments.length
   }),'resume-profile',{fetcher,signal:executionAbort.signal});
   const profile=output.json;
   const summary=typeof profile?.career_summary==='string'?profile.career_summary.trim():'';
   if(summary.length<12||summary.length>1600)
    throw Object.assign(Error('AI_V5_PROFILE_INVALID'),{code:'AI_V5_PROFILE_INVALID'});
   const onlyStrings=xs=>Array.isArray(xs)?xs.filter(x=>typeof x==='string'&&x.trim())
    .map(x=>x.trim().slice(0,180)):[];
   state.profile_segments=[...done,{career_summary:summary,role_directions:onlyStrings(profile.role_directions),
    skills:onlyStrings(profile.skills),industry_experience:onlyStrings(profile.industry_experience)}];
   state.profile_segments_done=state.profile_segments.length;
   state.profile_segments_total=segments.length;
   if(state.profile_segments_done===segments.length){
    state.search_profile=v5MergeProfileSegments(state.profile_segments);
    state.stage='SEARCH';
    state.last_event={kind:'PROFILE_READY',at:Date.now()};
   }else{
    state.stage='PROFILE';
    state.last_event={kind:'PROFILE_SEGMENT_READY',at:Date.now(),
     completed:state.profile_segments_done,total:segments.length};
   }
   trackUsage(state,'resume-profile',output);
  }else{
   // Reuse only public official-source *hints*, never raw job requirements.
   if(!state.public_assets_checked){
    state.public_assets_checked=true;
    const hints=intl?await internationalAssetHints(env,state).catch(()=>[]):await v5PublicAssetHints(env,state.search_profile,state.role);
    if(hints.length){
     const previousRounds=state.search_rounds;
     const {added}=addResearchBatch(state,hints);
     state.search_rounds=previousRounds;
     state.public_assets_reused=(state.public_assets_reused||0)+added;
     if(added)state.last_event={kind:'PUBLIC_HINTS_REUSED',at:Date.now(),added};
     // Public aggregate only; the candidate's task id and resume never enter shared D1.
     if(added&&!intl)await v5CountPublicHintReuse(env,hints).catch(()=>0);
    }
   }
   const pending=state.candidates.filter(eligibleJob);
   const concurrency=v5Concurrency(env,state,task);
   const remainingReports=v5ReportTarget(state)-state.reports.length;
   // Allow each worker to refill one freed slot from the existing backlog.
   // Work is still bounded per durable step and never exceeds the number of
   // reports needed, so successful jobs do not trigger needless paid calls.
   const jobs=pending.slice(0,Math.min(pending.length,remainingReports,concurrency*2));
   // Search ahead when this step is likely to exhaust the ready backlog.
   // Searching and scoring remain independent; neither has to wait for the
   // other to finish, and there is no candidate/search-round cap.
   // A rich public library accelerates startup but may never replace the
   // applicant's own fresh AI search. Always run at least one independent
   // discovery round, even when cached hints already exceed the report target.
   const searchDue=(state.search_rounds===0||
    (remainingReports>pending.length&&
     (pending.length===0||pending.length-jobs.length<=concurrency)))&&
    (!state.next_step_after||state.next_step_after<=now);
   if(jobs.length||searchDue){
    state.stage=jobs.length?'REPORT':'SEARCH';
    let writeTail=Promise.resolve(),saved=0;
    // Cloudflare Workers has bounded outbound connections; leave slots for
    // model calls and encrypted D1/R2 checkpoints. Source requests may start
    // immediately AFTER the private report has been durably committed.
    const sourceSlots=Math.min(2,Math.max(1,6-concurrency-(searchDue?1:0)));
    const sourceQueue=v5PublicSourceQueue(job=>job?.backfill===true?
     v5BackfillPublicJdIdentities(env,{limit:4}):v5CollectVerifiedJobJd(env,job,{fetcher}),{parallel:sourceSlots});
    const enqueueWrite=fn=>{
     const write=writeTail.then(async()=>{
      // Invalid or duplicate streamed candidates cannot change the private
      // state: avoid another full R2 encryption and D1 checkpoint for them.
      const changed=await fn();
      if(changed===false)return false;
      await v5Checkpoint(env,claim,state);
      saved++;
      return true;
     });
     writeTail=write;
     return write;
    };
    const tasks=[];
    let nextJob=0;
    for(let slot=0;slot<Math.min(concurrency,jobs.length);slot++){
     tasks.push((async()=>{
      while(nextJob<jobs.length&&state.status!=='COMPLETE'){
       const job=jobs[nextJob++];
       const result=await researchOne(env,state,job,{fetcher,probeSource,signal:executionAbort.signal});
       await enqueueWrite(()=>applyResearchResult(state,result));
       if(!intl&&!result.excluded&&result.assessment?.kind==='ACCEPT'){
        sourceQueue.enqueue({source_url:job.source_url});
        if(!state.public_jd_history_backfill_started){
         // Public-only recovery after first encrypted private report; no
         // applicant text or paid model work enters the backfill queue.
         state.public_jd_history_backfill_started=true;
         sourceQueue.enqueue({backfill:true});
        }
       }
       // A successful probe updates the public source status. A reference JD or
       // personal score is NEVER passed to the shared asset writer.
       if(!intl)await v5RecordPublicSourceProbe(env,job,result.sourceStatus).catch(()=>false);
      }
     })());
    }
    if(searchDue){
     tasks.push((async()=>{
      const provisionalIds=new Set();
      const output=await v5Call(env,discoveryPrompt(state),'job-discovery',{fetcher,signal:executionAbort.signal,
       onDiscoveryJob:async raw=>{
        await enqueueWrite(()=>{
         if(state.status==='COMPLETE')return false;
         const provisional=addStreamedJob(state,raw);
         if(provisional)provisionalIds.add(provisional.id);
         return Boolean(provisional);
        });
       }});
      let discovered=[];
      await enqueueWrite(()=>{
       if(state.status==='COMPLETE')return;
       // The final completed model response controls which streamed sources
       // are eligible for actual scoring. An interrupted/mismatched response
       // must never turn a provisional URL into a verified vacancy.
       const confirmed=new Set((Array.isArray(output.json.jobs)?output.json.jobs:[])
        .filter(raw=>internationalCandidateAllowed(state,raw)).map(normalizeJob).filter(Boolean).map(j=>j.id));
       const fromStream=[];
       for(const candidate of state.candidates){
        if(candidate.reference_status!=='STREAM_PENDING')continue;
        if(confirmed.has(candidate.id)){
         // A retried search may confirm a lead checkpointed before a network
         // interruption in a previous research step.
         candidate.reference_status='PENDING';
         fromStream.push(candidate);
        }else if(provisionalIds.has(candidate.id)){
         candidate.reference_status='DECLINED';candidate.excluded=true;
         candidate.reject_reason=intl?'The streamed lead was not confirmed by the final model result.':'流式线索未被最终模型结果确认';
        }
       }
       const before=state.candidates.length;
       const {added}=addResearchBatch(state,output.json.jobs,{previouslyStreamed:fromStream.length});
       discovered=[...fromStream,...state.candidates.slice(before)];
       const found=added+fromStream.length;
       state.search_context=typeof output.json.research_summary==='string'?
        output.json.research_summary.slice(0,1600):'';
       state.last_event={kind:found?'CANDIDATES_FOUND':'SEARCH_NO_NEW_JOBS',at:Date.now(),added:found};
       // Backoff only the next search; ready reports continue immediately.
       state.next_step_after=found?0:Date.now()+Math.min(15*60000,
        30000*Math.max(1,state.empty_searches||1));
       trackUsage(state,'job-discovery',output);
       state.stage=state.status==='COMPLETE'?'COMPLETE':
        state.candidates.some(eligibleJob)?'REPORT':'SEARCH';
      });
      // Commit applicant state first, then save only normalized public source
      // metadata. Public database failures cannot interrupt paid matching.
      if(!intl&&discovered.length)await v5SaveDiscoveredPublicHints(env,discovered).catch(()=>0);
     })());
    }
    const outcomes=await Promise.allSettled(tasks);
    await writeTail.catch(()=>{});
    // Drain optional public-source work only after model work has settled.
    // Most source RTT is now overlapped with subsequent model calls, while
    // private user reports remain visible as soon as their R2 commit succeeds.
    await sourceQueue.drain();
    const failure=outcomes.find(x=>x.status==='rejected');
    if(failure){
     const error=failure.reason;
     if(!saved||error?.code==='V5_LEASE_LOST')throw error;
     state.last_partial_error=sanitizeCode(error);
     if(error?.code==='AI_V5_PROVIDER_RATE_LIMIT')
      state.provider_throttle_until=Date.now()+120000;
    }
   }
  }
  if(state.status==='COMPLETE')state.completed_at_ms=state.completed_at_ms||Date.now();
  if(leaseLost)throw Object.assign(Error('V5_LEASE_LOST'),{code:'V5_LEASE_LOST'});
  await v5Commit(env,claim,state);
  committed=true;
   const saved=state.status==='COMPLETE'?await v5ArchiveOnCompletion(env,id,owner):null;
   if(saved?.retry)return {status:'RETRY',error:'V5_ARCHIVE_RETRY',retry_after:120};
   return {status:state.status==='COMPLETE'?'COMPLETE':'CONTINUE',stage:state.stage,
   qualified_reports:state.reports.length,candidates_found:state.candidates.length,
   next_step_after:state.candidates.some(eligibleJob)?0:state.next_step_after||0};
 }catch(e){
  const code=sanitizeCode(e);
  await v5RecordFailure(env,claim,code).catch(()=>{});
  console.warn('HHBA_V5_STEP',JSON.stringify({error:code}));
  return {status:'RETRY',error:code,retry_after:Math.min(600,45*Math.pow(2,Math.min(4,Number(task.failure_streak)||0)))};
 }finally{
  if(heartbeat!==null)clearInterval(heartbeat);
  if(permit)await v5AdmissionRelease(env,permit).catch(()=>{});
  if(!committed)await v5Release(env,claim).catch(()=>{});
 }
}
export async function v5Progress(env,id,owner){
 const row=await v5TaskRow(env,id,owner);
 // Stopped jobs remain readable until encrypted storage retention expires.
 const state=await v5ReadState(env,id);
 const snapshot=publicSnapshot(state);
 return {...snapshot,status:row.state==='COMPLETE'?'COMPLETE':row.state==='CANCELLED'?'CANCELLED':snapshot.status,
  stage:row.state==='CANCELLED'?'CANCELLED':snapshot.stage,
  next_step_after:state.next_step_after||0,last_success_at_ms:row.last_success_at_ms||null,
  executing:row.state==='RUNNING'&&row.lease_until_ms>Date.now(),
  last_error_code:row.last_error_code||null,failure_streak:row.failure_streak||0};
}
