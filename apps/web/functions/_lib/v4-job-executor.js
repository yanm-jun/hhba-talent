// Separate Pages invocations consume D1-leased, revision-bound job work.
// The queue holds hashes only. Resume and model evidence remain in the
// authorized encrypted task checkpoint; no external Worker receives either.
import {sha256Hex} from './real-auth.js';
import {candidateRevision} from './v4-research-pipeline.js';
import {preserveJobEvidence} from './v4-jd-research.js';
import {eligibleCuratedScore,qualifiedReport,completedReferenceReport,v4ReportFirstTask,v4ArchiveReportDeliveryLimit} from './v4-curated-reports.js';
import {claimV4JobWork,renewV4JobWork,finishV4JobWork,v4JobWorkQueueEnabled,reportWorkRevision,referenceWorkRevision,formalReportJobKey} from './v4-job-work-queue.js';
import {readMatchTask,saveMatchTask,readMatchProgress} from './v4-match-checkpoint-storage.js';
import {loadBackgroundMatch} from './v4-background-match.js';
import {assertSessionTaskActive} from './v4-session-match-task.js';
import {v4JobProvider,v4Match} from './simple-match-v4.js';
import {v4IndependentJobBudget,v4PaidResourcesEnabled,phaseModelReplay} from './v4-phase-budget.js';
import {locateV4ClaimCandidate,v4VerifiedJobLocator} from './v4-job-locator.js';
import {archiveAcceptedV4Report,acceptedV4Report} from './v4-saved-match-reports.js';
import {backfillCompletedV4Reports} from './v4-saved-report-backfill.js';

const keyOk=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export async function pendingIndependentV4Work(env,taskKey,generation){
 if(!v4JobExecutorEnabled(env)||!keyOk(taskKey))return 0;
 const result=await env.HHBA_PNVS_AUTH_DB.prepare("SELECT COUNT(*) AS n FROM hhba_v4_job_work_queue WHERE task_key=? AND generation=? AND state IN ('PENDING','LEASED')").bind(taskKey,generation).first();
 return Math.max(0,Number(result?.n)||0);
}

// A completed first-look reporting lane is different from a still-busy
// verification lane. The master uses this narrow aggregate to decide whether
// to resume vacancy discovery without reading any private resume or sidecar.
export async function v4IndependentReportingQueue(env,taskKey,generation){
 if(!v4JobExecutorEnabled(env)||!keyOk(taskKey)||
  !Number.isSafeInteger(generation)||generation<0)return null;
 const row=await env.HHBA_PNVS_AUTH_DB.prepare(
  "SELECT SUM(CASE WHEN state IN ('PENDING','LEASED') THEN 1 ELSE 0 END) AS pending, SUM(CASE WHEN state='COMPLETED' THEN 1 ELSE 0 END) AS completed FROM hhba_v4_job_work_queue WHERE task_key=? AND generation=? AND lane='reporting'"
 ).bind(taskKey,generation).first();
 return {pendingReports:Math.max(0,Number(row?.pending)||0),
  completedReports:Math.max(0,Number(row?.completed)||0)};
}
export const v4JobExecutorEnabled=env=>env?.HHBA_V4_JOB_EXECUTOR_ENABLED==='1'&&v4JobWorkQueueEnabled(env);
export const independentJobKey=(taskKey,generation,lane,jobKey,revision)=>
 sha256Hex(JSON.stringify(['HHBA_V4_INDEPENDENT_JOB_RESULT_V1',taskKey,generation,lane,jobKey,revision]));
const workKey=(taskKey,url)=>sha256Hex('HHBA_V4_JOB_WORK:'+taskKey+':'+url);
const activeReportKey=async(taskKey,url,referenceFirst,checkpoint)=>!referenceFirst&&v4ReportFirstTask(checkpoint)?formalReportJobKey(taskKey,url):workKey(taskKey,url);
const revKey=revision=>sha256Hex('HHBA_V4_JOB_REV:'+revision);
const itemUrl=job=>job?.research_candidate_url||job?.official_url||job?.url||'';
// Only an evidence-validated, readable report is a completed REPORT.
// Explicitly unsuitable jobs are a separate terminal screening outcome;
// UNAVAILABLE is retryable, never a fake successful report.
const doneReport=job=>qualifiedReport(job)||completedReferenceReport(job);
const screenedOut=job=>job?.report_status==='DECLINED'&&job?.curated_suitable===false;
export async function persistCompletedReport(env,{phone,taskKey,generation,resumeId,role,job,checkpoint},save=archiveAcceptedV4Report){
 const result=await save(env.HHBA_PNVS_AUTH_DB,{
  phone,taskKey,generation,resumeId,roleHint:role||'',job,
  deliveryLimit:v4ArchiveReportDeliveryLimit(checkpoint)
 });
 if(result?.saved===true||result?.limitReached===true)return result;
 throw Error('MATCH_REPORT_ARCHIVE_NOT_PERSISTED');
}
const suitableScore=job=>job&&(!completedReferenceReport(job)||job.reference_vacancy_verified===true||job.jd_source_status==='VERIFIED_JD')&&
 (Number.isInteger(job.match_score)||job.evidence_score_status==='AI_REFERENCE_JD_SCORED'||job.score_evidence_status==='GROUNDED_JD_RESUME_QUOTES'||job.curated_suitable===false);
const eligibleJob=(checkpoint,url)=>new Map(checkpoint?.rows||[]).get(url);
const sourceFor=(checkpoint,url)=>[
 ...(checkpoint?.priorState?.matches||[]),...(checkpoint?.matches||[])
].find(job=>itemUrl(job)===url);
function oneJobCheckpoint(checkpoint,url,job,lane,{referenceFirst=false}={}){
 const scored=sourceFor(checkpoint,url);
 const proofUrls=new Set([url,job.employer_proof_url,...(job.employer_proof_urls||[])].filter(Boolean));
 return {
  phase:lane==='verification'?'verification':referenceFirst?'reference':'reporting',
   search_mode:checkpoint.search_mode,candidate_target:checkpoint.candidate_target,final_target:checkpoint.final_target,
   source_stop_target:checkpoint.source_stop_target,
   research_goal:checkpoint.research_goal,
   employer_search_goal:checkpoint.employer_search_goal,
   rows:[[url,structuredClone(job)]],
  toolUrls:(checkpoint.toolUrls||[]).filter(x=>proofUrls.has(x)),profile:checkpoint.profile,
  round:checkpoint.round||0,rounds:[],sourceLeads:[],observedSearchSources:[],
  publicEvidence:(checkpoint.publicEvidence||[]).filter(r=>proofUrls.has(r?.url)||proofUrls.has(r?.document_url)),
  candidateResearchMemory:(checkpoint.candidateResearchMemory||[]).filter(([u])=>u===url),
  researchNotes:[],researchDigest:'',processedEarlier:[],processedEvidence:[],explicitRechecks:[],
  rejectedBoards:[],verifiedReads:[],verificationReads:[],verificationDeferred:[],
  matches:lane==='reporting'&&scored?[structuredClone(scored)]:[],
  read:0,scored:0,archived:0,scoreFailures:0,reportFailures:0,reportWidth:1,
  next:0,verificationBatch:1,verificationLaneWidth:1,
  globalOrder:lane==='reporting'&&scored?[scored.official_url]:null
 };
}
function jobFromCheckpoint(checkpoint,url,original){
 const candidates=[...(checkpoint?.matches||[]),...(checkpoint?.priorState?.matches||[])];
 return candidates.find(x=>itemUrl(x)===url||x.official_url===original?.official_url)||null;
}
const errorCode=e=>typeof e?.code==='string'&&/^[A-Z][A-Z0-9_]{4,90}$/.test(e.code)?e.code:'AI_BACKGROUND_EXECUTION_FAILED';
// A failed provider SSE is a per-job transport problem, not an instruction to
// discard the verified JD research or retry the same failing stream forever.
// Persist this flag in the encrypted, revision-fenced job continuation so the
// next invocation uses Responses JSON with identical model/search parameters.
export const v4IndependentJobTransport=(previous,error,providerStream=true,attempts=0)=>
 previous?.transport_mode==='json'||providerStream===true&&(
 (error?.code==='AI_PROVIDER_UPSTREAM_ERROR'&&error?.upstreamKind==='SSE_FAILED')||
 // Some relays sever the SSE connection before emitting response.failed,
 // exposing only a generic NETWORK_ERROR. After a *second* attempt for the
 // SAME revision-fenced job, persist an alternate JSON transport. This does
 // not add a model call, shorten prompts or weaken the JD verification.
 (error?.code==='AI_PROVIDER_NETWORK_ERROR'&&attempts>=2))
 ?'json':'configured';

// A claimed job runs with its own invocation budget and encrypted continuation.
// It never owns the main task lease; only its own D1 job lease may be renewed.
export async function runIndependentV4Job(env,ticket,lane,{fetcher=fetch}={}){
 if(!v4JobExecutorEnabled(env)||!['verification','reporting'].includes(lane))return {status:'DISABLED'};
 const {session,task,taskKey}=await loadBackgroundMatch(env,ticket);
 const generation=task.generation,db=env.HHBA_PNVS_AUTH_DB;
 // Opportunistically recover old COMPLETE reports using the same authorized
 // session that owns this job. Each invocation reads only a small page of
 // encrypted sidecars; it does not request model inference or require the
 // browser to remain open.
 try{
  await backfillCompletedV4Reports(env,{phone:session.phone,taskKey,generation,
   resumeId:task.resume_id,roleHint:task.role,maxPerPass:4});
 }catch(e){console.warn('HHBA_V4_PREVIOUS_REPORT_BACKFILL_DEFERRED',e?.message||'STORAGE_RETRY');}
 const claim=await claimV4JobWork(db,taskKey,generation,lane,{leaseMs:300000});
 if(!claim){
  // This lane has no more claimable work *right now*. Do not mistake a
  // temporarily empty queue for job completion while discovery is still
  // producing candidates. The separately encrypted progress record is a
  // cheap, authorized completion signal and avoids decoding a 500-job
  // checkpoint on each idle Workflow pass.
  const progress=await readMatchProgress(env,taskKey).catch(()=>null);
  if(progress?.generation===generation&&progress.status==='COMPLETE')return {status:'FINISHED'};
  const now=Date.now();
  // EMPTY must mean genuinely no queued work, not 'all workers busy' or
  // 'a cooled-down retry'. The lane Workflow can then wait for a new queue
  // wake event instead of burning 400 empty steps and reporting fake progress.
  const queued=await db.prepare(
   "SELECT COUNT(*) AS pending, SUM(CASE WHEN lease_until_ms<=? THEN 1 ELSE 0 END) AS due, SUM(CASE WHEN state='LEASED' AND lease_until_ms>? THEN 1 ELSE 0 END) AS active FROM hhba_v4_job_work_queue WHERE task_key=? AND generation=? AND lane=? AND state IN ('PENDING','LEASED')"
  ).bind(now,now,taskKey,generation,lane).first();
  if(Number(queued?.pending)>0)return {status:env?.HHBA_V4_JOB_WAIT_PROTOCOL_V2==='1'?'WAIT':'RETRY',
   // Roll out WAIT only AFTER the independent Worker supports the protocol.
   // Until then the old RETRY wire status remains compatible; metrics still
   // recognize a lease wait and never count it as an AI/provider failure.
   error:Number(queued?.due)>0&&Number(queued?.active)<2?'AI_JOB_CLAIM_UNAVAILABLE':'AI_JOB_LEASE_WAIT'};
  return {status:'EMPTY'};
 }
 let heartbeat=null,leaseLost=false,done=false,retryError=null;
 try{
  // Reuse an encrypted one-job continuation, fenced to this exact D1
  // generation, claim, original job URL and source revision. Fall back to the
  // authoritative full research checkpoint for first attempts/legacy state.
  const resultKey=await independentJobKey(taskKey,generation,lane,claim.job_key,claim.revision);
  const previous=await readMatchTask(env,resultKey);
  const seedUrl=previous?.source_url,seedSource=previous?.seed_source,seedScore=previous?.seed_score;
  const exactSeed=previous?.kind==='V4_INDEPENDENT_JOB_V1'&&previous.generation===generation&&
   previous.lane===lane&&previous.job_key===claim.job_key&&previous.revision===claim.revision&&
   typeof seedUrl==='string'&&seedSource&&previous.checkpoint&&
   await (lane==='verification'?workKey(taskKey,seedUrl):activeReportKey(taskKey,seedUrl,previous.reference_first===true,previous.checkpoint))===claim.job_key&&
   await revKey(lane==='reporting'?(previous.reference_first?referenceWorkRevision(seedSource):reportWorkRevision(seedSource,seedScore)):candidateRevision(seedSource))===claim.revision;
  let checkpoint=null,url=seedUrl,source=seedSource,activeScore=seedScore;
  let referenceFirst=exactSeed&&previous.reference_first===true;
  if(!exactSeed){
   const latest=await readMatchTask(env,taskKey);
   if(latest?.generation!==generation||latest.result||!latest.checkpoint)return {status:'STALE'};
   checkpoint=latest.checkpoint;
   const located=await locateV4ClaimCandidate(checkpoint,taskKey,claim.job_key);
   url=located?.url;source=located?.source;
   activeScore=url?sourceFor(checkpoint,url):null;
   if(source&&lane==='reporting'&&v4ReportFirstTask(checkpoint)&&
      await revKey(referenceWorkRevision(source))===claim.revision)referenceFirst=true;
   const version=source?(lane==='reporting'?(referenceFirst?referenceWorkRevision(source):reportWorkRevision(source,activeScore)):candidateRevision(source)):null;
   if(!url||!source||!version||await revKey(version)!==claim.revision){
    // Once the authoritative checkpoint no longer contains this revision,
    // retire the obsolete queue row. Otherwise the 500-job incremental
    // reconciler could repeatedly lease the same invalid row forever.
    done=await finishV4JobWork(db,claim,{completed:true});
    return {status:'STALE'};
   }
  }
  // Legacy saved per-job checkpoints predate the original-source seed.
  // After the authoritative checkpoint validated this job revision, these
  // encrypted continuations are still safe to reuse (no duplicate AI calls).
  const vettedPrevious=previous?.kind==='V4_INDEPENDENT_JOB_V1'&&previous.generation===generation&&
   previous.lane===lane&&previous.revision===claim.revision&&previous.job_key===claim.job_key&&
   previous.source_url===url;
  if(vettedPrevious&&previous.complete&&previous.job&&(lane==='verification'||doneReport(previous.job)||screenedOut(previous.job))){
   // A previous invocation may have saved the completed AI response while
   // D1 archive failed. Retry only the archive; do not call the model twice.
   if(lane==='reporting'&&acceptedV4Report(previous.job)){
    try{await persistCompletedReport(env,{phone:session.phone,taskKey,generation,
     resumeId:task.resume_id,role:task.role,job:previous.job,
     checkpoint:checkpoint||previous.checkpoint});}
    catch(e){
     retryError='MATCH_REPORT_ARCHIVE_PENDING';
     console.warn('HHBA_V4_ARCHIVE_RETRY_WITHOUT_MODEL',e?.message||'WRITE_UNAVAILABLE');
     return {status:'RETRY',lane,cached:true,error:retryError};
    }
   }
   done=true;await finishV4JobWork(db,claim,{completed:true});
   return {status:'DONE',lane,cached:true};
  }
  let child=(exactSeed||vettedPrevious)?previous.checkpoint:null;
  if(!child)child=oneJobCheckpoint(checkpoint,url,source,lane,{referenceFirst});
  if(child.phase==='reference')referenceFirst=true;
  const budget=v4IndependentJobBudget({paid:v4PaidResourcesEnabled(env)});
  const scoped=budget.env(env),provider=v4JobProvider(scoped);
  if(!provider)return {status:'DISABLED'};
  provider.phaseResourceBudget=budget;
  const jobTransport=v4IndependentJobTransport(vettedPrevious?previous:null);
  if(jobTransport==='json'){
   provider.stream=false;
   console.info('HHBA_V4_INDEPENDENT_JOB_JSON_RECOVERY',JSON.stringify({lane}));
  }
  let recovery=()=>child;
  // A long employer-JD review can complete several paid provider calls, then
  // fail on a later page read or Cloudflare 1102. Save each *completed* model
  // response against this revision-fenced, encrypted job sidecar immediately.
  // On retry, the exact same prompt/payload is replayed once; the model still
  // researches any new/changed prompt normally. No task-wide AI cap is added.
  const replay=phaseModelReplay(vettedPrevious?previous?.phaseReplay:[],{
   onRemember:async entries=>{
    if(leaseLost||!await renewV4JobWork(db,claim,{leaseMs:300000})){
     leaseLost=true;throw Object.assign(Error('AI_CHECKPOINT_LEASE_LOST'),{code:'AI_CHECKPOINT_LEASE_LOST'});
    }
    await assertSessionTaskActive(env,session,task.id,generation);
    await saveMatchTask(env,resultKey,{kind:'V4_INDEPENDENT_JOB_V1',generation,lane,revision:claim.revision,
     job_key:claim.job_key,source_url:url,seed_source:source,seed_score:activeScore,reference_first:referenceFirst,
     ...(jobTransport==='json'?{transport_mode:'json'}:{}),
     checkpoint:recovery()||child,phaseReplay:entries,complete:false});
    console.info('HHBA_V4_JOB_MODEL_RESULT_CHECKPOINTED',JSON.stringify({lane,completed_calls:entries.length}));
   }
  });
  provider.phaseReplay=replay;
  heartbeat=setInterval(()=>{void renewV4JobWork(db,claim,{leaseMs:300000}).then(ok=>{if(!ok)leaseLost=true;}).catch(()=>{leaseLost=true;});},45000);
  let run;
  try{
   run=await v4Match(budget.fetch(fetcher),provider,task.text,task.role,{
    env:scoped,excludeUrls:task.excludeUrls||[],checkpoint:child,stepMode:true,
    curated:true,officialOnly:true,parallelResearch:false,pipelineChild:true,
    resourceBudget:budget,allowContinue:true,onRecoveryState:get=>{recovery=get;}
   });
  }catch(e){
   if(e?.code==='AI_AGENT_CANCELLED')throw e;
   const snapshot=recovery();
   const transportMode=v4IndependentJobTransport(vettedPrevious?previous:null,e,provider.stream,claim.attempts);
   if(transportMode==='json'&&jobTransport!=='json')console.warn('HHBA_V4_INDEPENDENT_JOB_SSE_FALLBACK_NEXT_STEP',JSON.stringify({lane}));
   if(snapshot&&!leaseLost&&await renewV4JobWork(db,claim,{leaseMs:300000})){
    await saveMatchTask(env,resultKey,{kind:'V4_INDEPENDENT_JOB_V1',generation,lane,revision:claim.revision,
     job_key:claim.job_key,source_url:url,seed_source:source,seed_score:activeScore,reference_first:referenceFirst,
     ...(transportMode==='json'?{transport_mode:'json'}:{}),checkpoint:snapshot,phaseReplay:replay.snapshot(),complete:false});
   }
   retryError=errorCode(e);
   if(retryError==='AI_PHASE_RESOURCE_YIELD')console.warn('HHBA_V4_INDEPENDENT_JOB_BUDGET_YIELD',JSON.stringify({lane,resource:e?.resource_kind||'unknown',budget:budget.snapshot()}));
   return {status:'RETRY',error:retryError};
  }
  const snapshot=run.status==='CONTINUE'?run.checkpoint:run.resume_checkpoint||recovery();
  const result=jobFromCheckpoint(snapshot,url,source)||run.matches?.find(x=>itemUrl(x)===url)||null;
  done=lane==='verification'?!!result&&(snapshot?.phase==='reporting'||run.status==='COMPLETE'):
   !!result&&(doneReport(result)||screenedOut(result));
  await assertSessionTaskActive(env,session,task.id,generation);
  // The active session plus exact D1 lease authorize tentative job storage.
  // The authoritative master snapshot is verified later by both merge and
  // browser delta readers; a stale sidecar can never become deliverable JD.
  // Avoid decrypting a 500-job master checkpoint again after the AI call.
  if(leaseLost||!await renewV4JobWork(db,claim,{leaseMs:300000}))throw Object.assign(Error('AI_CHECKPOINT_LEASE_LOST'),{code:'AI_CHECKPOINT_LEASE_LOST'});
  await saveMatchTask(env,resultKey,{kind:'V4_INDEPENDENT_JOB_V1',generation,lane,revision:claim.revision,
   job_key:claim.job_key,checkpoint:snapshot,phaseReplay:replay.snapshot(),job:result,complete:done,source_url:url,seed_source:source,seed_score:activeScore,reference_first:referenceFirst,
   ...(jobTransport==='json'?{transport_mode:'json'}:{})});
  // Archive every accepted report before acknowledging the queue item.
  // This survives browser close, checkpoint expiry, and future logins. The
  // pending view can separately backfill older completed encrypted sidecars.
  // A temporary D1 failure must never discard the encrypted sidecar.
  if(lane==='reporting'&&done&&acceptedV4Report(result)){
   try{
    await persistCompletedReport(env,{phone:session.phone,taskKey,generation,
     resumeId:task.resume_id,role:task.role,job:result,checkpoint:checkpoint||child});
   }catch(e){
    // Encrypted, revision-fenced result was already saved above.
    // Keep the queue retryable until the actual D1 write succeeds.
    done=false;retryError='MATCH_REPORT_ARCHIVE_PENDING';
    console.warn('HHBA_V4_DURABLE_REPORT_ARCHIVE_RETRY_NEEDED',e?.message||'WRITE_FAILED');
    return {status:'RETRY',lane,error:retryError};
   }
  }
  // An inadequate reference report is NOT a normal fast continuation:
  // preserve its encrypted evidence, then apply a durable retry cooldown.
  // Otherwise an always-invalid upstream model response can burn tokens and
  // Cloudflare invocations in a tight loop without delivering one report.
  const incompleteReport=lane==='reporting'&&!done&&result?.report_status==='UNAVAILABLE';
  if(incompleteReport)retryError='AI_REPORT_NOT_READY';
  await finishV4JobWork(db,claim,{completed:done,continued:!done&&!incompleteReport,error:retryError||''});
  return {status:done?'DONE':incompleteReport?'RETRY':'CONTINUE',lane,
   ...(incompleteReport?{error:retryError}:{}),
   ...(done?{evidence:{verified_jd:lane==='verification'&&result?.jd_source_status==='VERIFIED_JD',
     scored:lane==='verification'&&Number.isInteger(result?.match_score),
     report:lane==='reporting'&&qualifiedReport(result),
     reference_report:lane==='reporting'&&completedReferenceReport(result),
     screened_out:lane==='reporting'&&screenedOut(result)}}:{})};
 }catch(e){
  retryError=errorCode(e);return {status:'RETRY',error:retryError};
 }finally{
  if(heartbeat)clearInterval(heartbeat);
  if(!done)await finishV4JobWork(db,claim,{completed:false,error:retryError}).catch(()=>{});
 }
}

// Main-phase checkpoints remain the only authority. Never merge stale job
// results: require matching user generation, input revision and current URL.
export async function mergeIndependentV4Jobs(env,taskKey,generation,checkpoint,{read=readMatchTask}={}){
 if(!v4JobExecutorEnabled(env)||!keyOk(taskKey)||!checkpoint?.rows)return {checkpoint,count:0};
 const db=env.HHBA_PNVS_AUTH_DB;
 const result=await db.prepare("SELECT lane,job_key,revision FROM hhba_v4_job_work_queue WHERE task_key=? AND generation=? AND state='COMPLETED' ORDER BY lane,job_key").bind(taskKey,generation).all();
 const entries=result?.results||[];
 if(!entries.length)return {checkpoint,count:0};
 const byKey=new Map(),locator=await v4VerifiedJobLocator(checkpoint,taskKey);
 const scoredByUrl=new Map();
 for(const scored of [...(checkpoint.priorState?.matches||[]),...(checkpoint.matches||[])]){
  const url=itemUrl(scored);if(url&&!scoredByUrl.has(url))scoredByUrl.set(url,scored);
 }
 for(let i=0;i<checkpoint.rows.length;i++){
  const [url,job]=checkpoint.rows[i];
  if(typeof url!=='string'||!job)continue;
  const scored=scoredByUrl.get(url),rr=reportWorkRevision(job,scored);
  const key=locator?.[i]||await workKey(taskKey,url);
  const identity={url,job,revision:await revKey(candidateRevision(job)),reportRevision:rr?await revKey(rr):null,
   referenceRevision:v4ReportFirstTask(checkpoint)?await revKey(referenceWorkRevision(job)):null};
  byKey.set(key,identity);
  if(v4ReportFirstTask(checkpoint))byKey.set(await formalReportJobKey(taskKey,url),identity);
 }
 let next=null;
 const done=new Set(checkpoint.processedEarlier||[]),revisions=new Map(checkpoint.processedEvidence||[]);
 let count=0;
 for(const record of entries){
  const current=byKey.get(record.job_key);
  const isReferenceResult=record.lane==='reporting'&&current?.referenceRevision===record.revision;
  if(!current||(record.lane==='reporting'&&!isReferenceResult?current.reportRevision:record.lane==='verification'?current.revision:current.referenceRevision)!==record.revision)continue;
  if(record.lane==='verification'&&done.has(current.url)&&revisions.get(current.url)===candidateRevision(current.job))continue;
  // The encrypted locator is an optimization hint, not authorization:
  // re-check the actual candidate URL against the D1 claim before merging.
  const candidateKey=record.lane==='verification'?await workKey(taskKey,current.url):await activeReportKey(taskKey,current.url,isReferenceResult,checkpoint);
  const legacyKey=await workKey(taskKey,current.url);
  // Legacy formal rows created before the separated-key rollout remain
  // eligible for delivery. New first-look work must never own the formal key.
  if(record.job_key!==candidateKey&&!(record.lane==='reporting'&&!isReferenceResult&&record.job_key===legacyKey))continue;
  const resultKey=await independentJobKey(taskKey,generation,record.lane,record.job_key,record.revision);
  const saved=await read(env,resultKey);
  if(saved?.kind!=='V4_INDEPENDENT_JOB_V1'||!saved.complete||saved.generation!==generation||saved.revision!==record.revision||saved.source_url!==current.url||!saved.job)continue;
  if(record.lane==='reporting'&&!doneReport(saved.job)){
   if(screenedOut(saved.job))continue; // honest exclusion, not a report.
   // Repair older deployments that set COMPLETED on UNAVAILABLE. A revision-
   // fenced, already-saved response is kept as a retry continuation, and a
   // new lease can make another report attempt without discarding paid work.
   if(saved.job.report_status==='UNAVAILABLE')await db.prepare(
    "UPDATE hhba_v4_job_work_queue SET state='PENDING',lease_owner=NULL,lease_until_ms=0,updated_at_ms=? WHERE task_key=? AND generation=? AND lane=? AND job_key=? AND revision=? AND state='COMPLETED'"
   ).bind(Date.now(),taskKey,generation,record.lane,record.job_key,record.revision).run();
   continue;
  }
  const available=(next||checkpoint);
  const existingMatches=(available.phase==='research'?available.priorState?.matches:available.matches)||[];
  const present=existingMatches.findIndex(x=>itemUrl(x)===current.url);
  if(record.lane==='verification'&&present>=0&&suitableScore(existingMatches[present]))continue;
  if(record.lane==='reporting'&&present<0&&!isReferenceResult)continue;
  if(isReferenceResult&&present>=0&&(completedReferenceReport(existingMatches[present])||completedReferenceReport(existingMatches[present]?.reference_report)))continue;
  if(record.lane==='reporting'&&!isReferenceResult&&doneReport(existingMatches[present]))continue;
  // Most resume phases have no new independent evidence. Clone the large
  // checkpoint only after a revision-fenced, not-yet-applied result exists.
  if(!next)next=structuredClone(checkpoint);
  const parent=next.phase==='research'?(next.priorState||(next.priorState={matches:[],read:0,scored:0,archived:0,scoreFailures:0,reportFailures:0})):next;
  const matches=parent.matches||(parent.matches=[]);
  const idx=matches.findIndex(x=>itemUrl(x)===current.url);
  const row=structuredClone(saved.job);
  if(idx<0)matches.push(row);
  else matches[idx]=preserveJobEvidence(matches[idx],row);
  // Do not spread an AI reference COMPLETE flag into new official evidence.
  // preserveJobEvidence keeps the finished reference as a separately labelled
  // fallback and only lets independently validated official reports qualify.
  if(record.lane==='verification'){
   done.add(current.url);revisions.set(current.url,candidateRevision(current.job));
   for(const field of ['read','scored','archived','scoreFailures']){
    const amount=Number(saved.checkpoint?.[field]||0);
    if(amount>0)parent[field]=(parent[field]||0)+amount;
   }
  }
  count++;
 }
 if(count){next.processedEarlier=[...done];next.processedEvidence=[...revisions];next.diagnostics={...next.diagnostics,INDEPENDENT_JOB_RESULTS_MERGED:(next.diagnostics?.INDEPENDENT_JOB_RESULTS_MERGED||0)+count};}
 return {checkpoint:next||checkpoint,count};
}
