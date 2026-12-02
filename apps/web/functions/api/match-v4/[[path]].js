/**
 * HHBA V4 single-purpose authenticated endpoint.
 * GET /api/match-v4/status and POST /api/match-v4/resume.
 * Reuses existing resume upload and results modal. Preview only until tested.
 */
import {sessionOfBearer,getUserByPhone} from '../../_lib/real-auth.js';
import {paymentEnabled,paymentUserId,requirePaidMatch,markPaidMatchStarted,assertPaidMatchStarted} from '../../_lib/opcpay-bridge.js';
import {redactForModel} from '../../_lib/resume-match-core.js';
import {qualifiedReport,completedReferenceReport,v4ReportFirstTask,v4PlanReferenceReplenishment} from '../../_lib/v4-curated-reports.js';
import {createAiUsageBuffer} from '../../_lib/ai-token-usage.js';
import {v4PhaseMetricSample,recordV4PhaseOps} from '../../_lib/v4-phase-ops-metrics.js';
import {v4JobMetricSample,recordV4JobOps} from '../../_lib/v4-job-ops-metrics.js';
import {streamV4JobControl} from '../../_lib/v4-job-control-stream.js';
import {recordV4MinuteOps} from '../../_lib/v4-minute-performance.js';
import {v4CheckpointLane,isV4StageLane,stagedV4WorkflowsEnabled,stageWorkflowSignal} from '../../_lib/v4-stage-workflows.js';
import {mergeLiveJobProgress,createV4JobEventJournal} from '../../_lib/v4-job-progress.js';
import {v4JobWorkQueueEnabled,reconcileV4JobWork,clearV4JobWork} from '../../_lib/v4-job-work-queue.js';
import {wakeDueV4IndependentJobs} from '../../_lib/v4-independent-job-wake.js';
import {v4JobExecutorEnabled,runIndependentV4Job,mergeIndependentV4Jobs,pendingIndependentV4Work,v4IndependentReportingQueue} from '../../_lib/v4-job-executor.js';
import {completedV4JobDeltas,referenceV4MaterialPreview,v4IndependentJobRuntime,v4CompactProgress} from '../../_lib/v4-independent-job-delivery.js';
import {stampV4JobLocator} from '../../_lib/v4-job-locator.js';
import {isCommercialRecruitmentBoard} from '../../_lib/match-employer-source.js';
import {v4Provider,v4JobProvider,v4Match,isV4RetryableProviderError} from '../../_lib/simple-match-v4.js';
import {v5SaveDiscoveredPublicHints,v5CountPublicHintReuse} from '../../_lib/v5-public-assets.js';
import {indexVerifiedPublicPosting} from '../../_lib/public-job-identity-registry.js';
import {normalizePreferredCities,searchPreferenceContext} from '../../_lib/v4-city-preferences.js';
import {v4ParallelResearchEnabled} from '../../_lib/v4-parallel-discovery.js';
import {saveMatchHistory} from '../../_lib/match-history.js';
import {recognizeV4Resume} from '../../_lib/v4-resume-ocr.js';
import {v4CheckpointSecret,checkpointStorageReady,storeMatchCheckpoint,loadMatchCheckpoint,deleteMatchCheckpoint,matchTaskKey,saveMatchTask,readMatchTask,startMatchPhaseHeartbeat,saveMatchProgress,readMatchProgress,matchProfileCacheKey,readMatchProfileCache,saveMatchProfileCache} from '../../_lib/v4-match-checkpoint-storage.js';
import {claimAiCheckpoint,leaseMatchTask,inspectMatchTaskLease} from '../../_lib/ai-checkpoint-claim.js';
import {issueCheckpoint,verifyCheckpoint} from '../../_lib/resume-rewrite-checkpoint.js';
import {getSessionTask,updateSessionTask,assertSessionTaskActive,renewActiveSessionTask,researchTaskKey} from '../../_lib/v4-session-match-task.js';
import {backgroundEnabled,tryScheduleBackgroundMatch,loadBackgroundMatch,isV4RetryableTaskFailure} from '../../_lib/v4-background-match.js';
import {isV4TerminalTaskFailure,terminalV4SavedFailure,retryableV4SavedFailure,normalizeV4RecoveryRecord,normalizeV4RecoveryView,v4RecoveredResourcePhase,v4RecoveredTransportMode,v4StampTransport} from '../../_lib/v4-task-failure-policy.js';

import {v4ManagedResourceBudget,v4PaidResourcesEnabled,phaseModelReplay,PHASE_YIELD,deferV4RecoveryHousekeeping} from '../../_lib/v4-phase-budget.js';
import {createV4ProgressPublisher} from '../../_lib/v4-progress-publisher.js';
import {createV4DeliveryTelemetry} from '../../_lib/v4-live-delivery-telemetry.js';
import {createV4SearchSpeedTracker,recordV4SearchSpeed} from '../../_lib/v4-search-speed.js';
import {v4DiscoveryCandidateKey} from '../../_lib/v4-discovery-candidate-events.js';
import {discoveryRecoverySnapshot,restoreDiscoveryRecovery} from '../../_lib/v4-discovery-recovery.js';
import {reportRecoverySnapshot,restoreReportRecovery} from '../../_lib/v4-report-recovery.js';

const KIND='HHBA_NATIVE_WEB_MATCH_V1';
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
 'X-Robots-Tag':'noindex'}});
const fail=(code,status=400)=>reply({ok:false,error:code},status);
const leaseBusy=async(db,taskKey)=>{
 // A live phase must retain its lease; an expired one is recovered by the
 // existing atomic claim on the next request, never by force-unlocking it.
 const state=await inspectMatchTaskLease(db,taskKey).catch(()=>null);
 if(!state)return fail('AI_TASK_IN_PROGRESS',409);
 console.info('HHBA_V4_LEASE_CONFLICT',JSON.stringify({state:state.state,retry_after_seconds:state.retry_after_seconds}));
 return reply({ok:false,error:'AI_TASK_IN_PROGRESS',lease_state:state.state,retry_after_seconds:state.retry_after_seconds},409);
};
const preview=request=>{
 const u=new URL(request.url);
 return u.protocol==='https:'&&u.hostname.endsWith('.hhba-talent.pages.dev')&&
  u.hostname!=='hhba-talent.pages.dev';
};
const allowedHost=request=>{
 const u=new URL(request.url);
 return preview(request)||(u.protocol==='https:'&&
  ['hhba.work','www.hhba.work','hhba-talent.pages.dev'].includes(u.hostname));
};
const enabled=(env,request)=>allowedHost(request)&&env?.HHBA_MATCH_V4_READY==='1'&&
 Boolean(v4Provider(env))&&
 typeof env?.HHBA_PNVS_AUTH_DB?.prepare==='function';
const matchEnabled=(env,request)=>enabled(env,request)&&Boolean(v4JobProvider(env));
const sanitize=(raw)=>{
 if(typeof raw!=='string')return null;
 const text=redactForModel(raw.trim(),Infinity);
 return text.replace(/\s/g,'').length>=30?text:null;
};
const checkpointEnv=env=>{
 const secret=v4CheckpointSecret(env);
 return typeof secret==='string'&&secret.length>=32?{HHBA_RESUME_AGENT_CHECKPOINT_SECRET:'hhba-v4-match:'+secret}:null;
};
const checkpointArgs=(env,input,draft)=>({env:checkpointEnv(env),account:input.phone,blocks:[input.text],job:{role:input.role_hint,excludeUrls:input.excludeUrls,resume_id:input.resume_id,policy:'curated-500-50-research-v5'},draft});
function events(env,request,input,waitUntil){
 const encoder=new TextEncoder();let closed=false,phase=input.savedProgress?.stage||'preparing';
 const started=Date.now();
 const budget=input.managed?v4ManagedResourceBudget({background:input.background,recovering:input.resourceRecovery,paid:v4PaidResourcesEnabled(env)}):null;
 const replay=budget?phaseModelReplay(input.phaseReplay):null;
 const researchEnv=budget?budget.env(env):{...env};
 // Only a managed existing task can use the opt-in shared asset path.
 if(!input.managed){
  researchEnv.HHBA_V4_PUBLIC_ASSETS_ENABLED='0';
  researchEnv.HHBA_V5_PUBLIC_ASSETS_ENABLED='0';
 }
 // Public-only V4 discoveries enter the shared V5 index in a Pages
 // waitUntil job, never on the critical AI checkpoint/search path. A failed
 // optional index write cannot cancel the user's independent paid research.
 if(input.managed&&typeof waitUntil==='function'&&researchEnv.HHBA_V5_PUBLIC_ASSETS_ENABLED==='1'){
  researchEnv.__v4SchedulePublicHints=jobs=>{
   if(!Array.isArray(jobs)||!jobs.length)return;
   try{
    waitUntil(v5SaveDiscoveredPublicHints(env,jobs)
     .catch(()=>{console.warn('HHBA_V4_PUBLIC_HINT_ASSET_WRITE_DEFERRED');}));
   }catch{console.warn('HHBA_V4_PUBLIC_HINT_ASSET_SCHEDULE_DEFERRED');}
  };
  // Count V5 public hints actually supplied to a V4 research prompt.
  // This measures hint retrieval, NOT successful hiring, JD verification or
  // real-world model speedup. No applicant or resume identifier is written.
  researchEnv.__v4ScheduleVerifiedIdentity=record=>{
   if(!record||typeof record!=='object')return;
   try{
    waitUntil(indexVerifiedPublicPosting(env,record)
     .catch(()=>{console.warn('HHBA_PUBLIC_POSTING_IDENTITY_DEFERRED');}));
   }catch{console.warn('HHBA_PUBLIC_POSTING_IDENTITY_SCHEDULE_DEFERRED');}
  };
  researchEnv.__v4TrackPublicHintViews=jobs=>{
   if(!Array.isArray(jobs)||!jobs.length)return;
   const publicHints=jobs.filter(j=>j?.material_kind==='PUBLIC_SOURCE_HINT')
    .map(j=>({source_url:j.url,evidence_origin:'PUBLIC_SOURCE_HINT'}));
   if(!publicHints.length)return;
   try{
    waitUntil(v5CountPublicHintReuse(env,publicHints)
     .catch(()=>{console.warn('HHBA_V4_PUBLIC_HINT_REUSE_DEFERRED');}));
   }catch{console.warn('HHBA_V4_PUBLIC_HINT_REUSE_SCHEDULE_DEFERRED');}
  };
 }
 const trace=input.taskKey?input.taskKey.slice(0,16):crypto.randomUUID();
 const delivery=createV4DeliveryTelemetry({started,trace,log:(event,data)=>console.info('HHBA_V4_DELIVERY_'+event.toUpperCase(),JSON.stringify(data))});
 const stream=new ReadableStream({
  start(controller){
   const send=(type,payload)=>{
    if(closed||input.background&&!['heartbeat','complete','failure'].includes(type))return;
    try{
     const serialized=JSON.stringify(payload);
     if(serialized.length>500000&&type!=='heartbeat'){
      const parts=Math.ceil(serialized.length/500000);
      for(let i=0;i<parts;i++)controller.enqueue(encoder.encode('event: hhba_event_piece\ndata: '+JSON.stringify({type,index:i,total:parts,text:serialized.slice(i*500000,(i+1)*500000)})+'\n\n'));
     }else controller.enqueue(encoder.encode('event: '+type+'\ndata: '+serialized+'\n\n'));
    }catch{closed=true;}
   };
   let lastWorkerSeenAt=Date.now(),lastEvidenceAt=Number(input.savedProgress?.execution?.last_result_at)||0;
   let inFlightAi=0,runtimeState='processing';
   // A live worker heartbeat is separate from actual research progress.
   // Transport fallback is task-scoped, persisted alongside encrypted research
   // state. It never changes the model's search breadth or reasoning policy.
   const stampTransport=checkpoint=>v4StampTransport(checkpoint,input.background?input.transportMode:null);
   const workerSnapshot=()=>({state:runtimeState==='recovering'?'recovering':inFlightAi>0?'awaiting_ai':'processing',
    worker_seen_at:lastWorkerSeenAt,last_result_at:lastEvidenceAt,phase_started_at:started});
   const heart=setInterval(()=>{
    lastWorkerSeenAt=Date.now();
    send('heartbeat',{stage:phase,elapsed_ms:lastWorkerSeenAt-started,execution:workerSnapshot()});
    if(input.background)queueProgress('routine');
   },12000);
   const progress=stage=>{phase=stage;send('progress',{stage});queueProgress();};
   const activity=(stage,message)=>{if(latestActivity?.stage===stage&&latestActivity?.message===message)return;latestActivity={stage,message};send('activity',latestActivity);queueProgress();};
   const sendJobs=(kind,matches)=>{
    if(input.background)return;
    send(kind+'_begin',{count:matches.length});
    for(const job of matches)send(kind+'_job',{job});
    send(kind+'_end',{count:matches.length});
   };
   const allowedJob=j=>j&&!j.excluded_board&&!isCommercialRecruitmentBoard(j.official_url,j);
   const officialJob=j=>allowedJob(j)&&qualifiedReport(j);
   const readableReport=j=>allowedJob(j)&&(officialJob(j)||completedReferenceReport(j)||completedReferenceReport(j?.reference_report));
   let lastReport=input.savedProgress?.report,latestActivity=input.savedProgress?.activity,lastJobs=input.savedProgress?.jobs||[];
   const jobJournal=createV4JobEventJournal(input.savedProgress?.job_events);
   const searchSpeed=createV4SearchSpeedTracker({previous:input.savedProgress?.search_speed,savedJobs:lastJobs});
   const initialEventSequence=Math.max(0,...(input.savedProgress?.job_events||[]).map(e=>Number.isSafeInteger(e?.seq)?e.seq:0));
   const snapshotProgress=()=>({stage:phase,activity:latestActivity,report:lastReport,jobs:[...lastJobs],
    job_events:jobJournal.snapshot(),search_speed:searchSpeed.snapshot(),execution:workerSnapshot()});
    let reportRecovery;
    const captureTime=()=>Date.now();
   const seenResults={candidate:new Set(lastJobs.map(j=>j.official_url)),jd:new Set(lastJobs.filter(j=>j.jd_source_status==='VERIFIED_JD').map(j=>j.official_url)),score:new Set(lastJobs.filter(j=>Number.isInteger(j.match_score)).map(j=>j.official_url)),report:new Set(lastJobs.filter(readableReport).map(j=>j.official_url))};
   const observeResult=(kind,url)=>{if(url&&!seenResults[kind].has(url)){seenResults[kind].add(url);jobJournal.record(kind,url);delivery.result(kind);}};
   async function publishProgress(status='PENDING',failure=null,kind=null){
     if(!input.background||!input.taskKey)return false;
     // Optional writes reserve capacity atomically at the actual write. A
     // phase-end/terminal write uses the existing mandatory recovery headroom.
     if(kind){if(leaseAbort.signal.aborted||!budget?.tryProgress(kind)){delivery.blocked(kind);return false;}}
     else budget?.observe('progress');
     const write=delivery.write(kind||'terminal',{candidateCount:lastJobs.length,reportCount:lastJobs.filter(readableReport).length});
     try{
      // The recovery supplement is private: polling exposes only .progress.
      const discovery_recovery=status==='PENDING'?discoveryRecoverySnapshot(input.checkpoint,input.recoveryState?.()):undefined;
      if(status==='PENDING'&&kind==='report')reportRecovery=reportRecoverySnapshot(input.recoveryState?.(),replay?.snapshot(),captureTime())||reportRecovery;
       await saveMatchProgress(env,input.taskKey,{generation:input.generation||0,status,progress:{...snapshotProgress(),delivery_stamp:write.stamp,delivery_summary:delivery.snapshot()},failure,discovery_recovery,...(status==='PENDING'&&reportRecovery?{report_recovery:reportRecovery}:{})});write.finish(true);return true;}
     catch(e){write.finish(false);console.warn('HHBA_V4_PROGRESS_WRITE_FAILED',JSON.stringify({trace,error:e?.code||'PROGRESS_WRITE_FAILED'}));return false;}
    }
   const publisher=createV4ProgressPublisher({
    publish:kind=>publishProgress('PENDING',null,kind),
    canPublish:kind=>{const allowed=!!(input.background&&input.taskKey&&leaseHeartbeat&&!leaseAbort.signal.aborted&&budget?.canPublishProgress(kind));if(!allowed&&input.background)delivery.blocked(kind);return allowed;}
   });
   const queueProgress=kind=>publisher.queue(kind);
   const stopProgress=()=>publisher.stop();
   let lastQueuedRowCount=0;
   // Persist candidates first, then independently enqueue known JD work. A
   // second research batch or broken browser transport cannot hold those jobs
   // hostage. Queue entries contain digests only, not resume or JD content.
   const enqueueEarlyVerification=async(checkpoint,{force=false}={})=>{
    if(!input.background||!input.taskKey||!v4JobWorkQueueEnabled(env)||!Array.isArray(checkpoint?.rows)||!checkpoint.rows.length||!force&&checkpoint.rows.length<=lastQueuedRowCount)return null;
    const queue=await reconcileV4JobWork(env.HHBA_PNVS_AUTH_DB,input.taskKey,input.generation||0,checkpoint);
    let awakened=true;
    if(queue.work>0&&input.backgroundTicket&&stagedV4WorkflowsEnabled(env)){
     // New source-driven tasks prioritize a reference report as soon as one
     // concrete candidate is saved; official verification continues on its own
     // lane and does not block the report.
     if(v4ReportFirstTask(checkpoint)){
      const reportWake=await stageWorkflowSignal(env,input.backgroundTicket,{lane:'reporting'});
      if(!reportWake)console.warn('HHBA_V4_REFERENCE_FIRST_WAKE_DEFERRED');
      awakened=awakened&&reportWake;
     }
     const lane=checkpoint.phase==='reporting'?'reporting':'verification';
     const verificationWake=await stageWorkflowSignal(env,input.backgroundTicket,{lane});
     awakened=awakened&&verificationWake;
     if(!verificationWake)console.warn('HHBA_V4_INDEPENDENT_LANE_WAKE_DEFERRED',lane);
    }
    if(queue.available&&queue.remaining===0&&awakened)lastQueuedRowCount=Math.max(lastQueuedRowCount,checkpoint.rows.length);
    return queue;
   };
   const stageCompleteOrHandoff=async checkpoint=>{
    // Staged JD and report workflows are consumers only. The discovery
    // Workflow MUST retain ownership of all master-checkpoint phases and
    // cannot hand off to a worker that no longer sends a discovery wake.
    if(input.backgroundLane==='discovery'&&v4JobExecutorEnabled(env)){
     send('complete',{status:'CONTINUE'});return;
    }
    if(input.backgroundLane&&input.backgroundTicket&&stagedV4WorkflowsEnabled(env)){
     const next=v4CheckpointLane(checkpoint,{independentJobs:v4JobExecutorEnabled(env)});
     if(next!==input.backgroundLane){
      if(await stageWorkflowSignal(env,input.backgroundTicket,{lane:next})){send('complete',{status:'HANDOFF',next_lane:next});return;}
      // If the new independent consumer cannot be awakened, the owning
      // Workflow continues in proven-safe single-driver mode instead.
      send('complete',{status:'CONTINUE',fallback:true});return;
     }
    }
    send('complete',{status:'CONTINUE',continuation:{state:{task:true},token:'server-task'}});
   };
   const finishWorkflowStages=async()=>{if(input.backgroundTicket)await stageWorkflowSignal(env,input.backgroundTicket,{finish:true});};
   const sendResearch=r=>{if(r){
    if((r.discovered||0)>(lastReport?.discovered||0)||(r.search_source_count||0)>(lastReport?.search_source_count||0))lastEvidenceAt=Date.now();
    lastReport={...r,discovered:Math.max(r.discovered||0,lastJobs.length,lastReport?.discovered||0),excluded_count:Math.max(r.excluded_count||0,lastReport?.excluded_count||0),search_source_count:Math.max(r.search_source_count||0,lastReport?.search_source_count||0)};send('research_report',lastReport);queueProgress();}};
   const rememberDiscoveryStats=stats=>{if(!lastReport)return;
    if((stats.discovered||0)>(lastReport.discovered||0)||(stats.search_source_count||0)>(lastReport.search_source_count||0))lastEvidenceAt=Date.now();
    lastReport={...lastReport,discovered:Math.max(lastReport.discovered||0,stats.discovered||0),excluded_count:Math.max(lastReport.excluded_count||0,stats.excluded_count||0),search_source_count:Math.max(lastReport.search_source_count||0,stats.search_source_count||0)};if(!input.background)send('research_report',lastReport);queueProgress('candidate');};
   const reportSignature=jobs=>JSON.stringify(jobs.filter(readableReport).map(j=>[j.official_url,j.match_score,j.jd_sha256,j.research_detail,j.reference_jd,j.reference_report]));
   let lastReportSignature=reportSignature(lastJobs);
   const researchEvidence=j=>officialJob(j)||!!(j.evidence_excerpt||j.reference_jd||j.jd_research?.facts?.length||j.jd_research?.inference||j.reference_vacancy_verified||j.jd_source_status==='VERIFIED_JD'||Number.isInteger(j.match_score)||completedReferenceReport(j?.reference_report));
   const evidenceSignature=jobs=>JSON.stringify(jobs.filter(researchEvidence).map(j=>[j.official_url,j.jd_source_status,j.evidence_excerpt,j.reference_vacancy_verified,j.reference_jd,j.jd_research,j.match_score,j.score_basis,j.report_status,j.reference_report]));
   let lastEvidenceSignature=evidenceSignature(lastJobs);
   const publishedCandidateKeys=new Set(lastJobs.map(j=>v4DiscoveryCandidateKey(j.official_url)).filter(Boolean));
   let currentCandidateKeys=new Set(publishedCandidateKeys);
   const rememberJobs=matches=>{
    for(const j of matches.filter(j=>allowedJob(j)&&!j.excluded_closed)){searchSpeed.observe(j);const u=j.official_url;observeResult('candidate',u);if(j.jd_source_status==='VERIFIED_JD')observeResult('jd',u);if(Number.isInteger(j.match_score))observeResult('score',u);if(readableReport(j))observeResult('report',u);}
    // The progress object is encrypted and bound to this authorized task.
    // Keep independently researched intermediate results as well as reports.
    // Merge same-task evidence only for a currently present identity; absent or
    // explicitly excluded records are not resurrected by the progress view.
    const incoming=matches.filter(j=>allowedJob(j)&&!j.excluded_closed).map(j=>researchEvidence(j)?structuredClone(j):({
     id:j.id,company:j.company,title:j.title,title_zh:j.title_zh,location:j.location,official_url:j.official_url,platform:j.platform,source:j.source,remote:j.remote,
     matched:[],not_evidenced:[],needs_verification:[],requirements_basis:'',salary:j.salary,source_status:j.source_status,
     source_type:j.source_type,jd_source_status:j.jd_source_status,evidence_status:j.evidence_status,reference_vacancy_verified:j.reference_vacancy_verified,
     availability_status:j.availability_status,report_status:j.report_status
    }));
    lastJobs=mergeLiveJobProgress(lastJobs,[...incoming,...matches.filter(j=>j?.excluded_closed||j?.excluded_board||j?.availability_status==='CLOSED_LISTED')]);
    const signature=reportSignature(lastJobs),changed=signature!==lastReportSignature;lastReportSignature=signature;
    const evidence=evidenceSignature(lastJobs),evidenceChanged=evidence!==lastEvidenceSignature;lastEvidenceSignature=evidence;
    if(lastReport)lastReport={...lastReport,discovered:Math.max(lastReport.discovered||0,lastJobs.length)};
    currentCandidateKeys=new Set(lastJobs.map(j=>v4DiscoveryCandidateKey(j.official_url)).filter(Boolean));
    let newCandidate=false;
    for(const j of lastJobs){const key=v4DiscoveryCandidateKey(j.official_url);if(key&&!publishedCandidateKeys.has(key)){publishedCandidateKeys.add(key);newCandidate=true;}}
    if(changed||evidenceChanged||newCandidate)lastEvidenceAt=Date.now();
    queueProgress(changed||evidenceChanged?'report':newCandidate?'candidate':'routine');
   };
   // The authenticated background route can append one compact, unverified
   // preview in O(1), leaving full evidence reconciliation to onPartial.
   // Terminal-only provider responses still use their authoritative batch.
   const rememberDiscovery=(event,meta)=>{
    if(!input.background){send('discovery_candidate',event);return;}
    if(!['delta','done','source_read'].includes(meta?.source))return;
    const j=event?.candidate,key=v4DiscoveryCandidateKey(j?.official_url);
    if(!key||!allowedJob(j)||currentCandidateKeys.has(key)||leaseAbort.signal.aborted)return;
    currentCandidateKeys.add(key);publishedCandidateKeys.add(key);searchSpeed.observe({...j,official_url:key});observeResult('candidate',key);
    lastEvidenceAt=Date.now();
    lastJobs.push({
     id:'v4-live:'+key,company:j.company,title:j.title,location:j.location,official_url:key,
     platform:'招聘来源（企业官网待核实）',source:meta?.source==='source_read'?'公开招聘页读取候选':'AI搜索候选',remote:false,reference_score:0,match_score:null,
     matched:[],not_evidenced:[],needs_verification:[],requirements_basis:'',
     source_type:'站外招聘职位',source_status:'MODEL_SEARCH_REPORTED',evidence_status:'RESEARCH_PENDING',availability_status:'UNKNOWN'
    });
    if(lastReport&&Number.isSafeInteger(meta.discovered))lastReport={...lastReport,discovered:Math.max(lastReport.discovered||0,meta.discovered)};
    queueProgress('candidate');
   };
   const sendFinal=result=>{
    if(input.background){send('complete',{status:'COMPLETE'});return;}
    const matches=result.matches.filter(officialJob),leads=(result.research_leads||[]).filter(allowedJob);
    sendResearch(result.research_report);
    sendJobs('research',leads);
    sendJobs('final',matches);
    send('complete',{...result,research_leads:[],matches:[],matches_streamed:true,match_count:matches.length,research_leads_streamed:true,research_lead_count:leads.length});
   };
   send('progress',{stage:phase});
   const leaseAbort=new AbortController();
   let leaseHeartbeat=null;
   // Managed tasks are not cancelled simply because a browser transport closes.
   // Pages waitUntil is best effort; durable checkpoints still provide recovery.
   const executionSignal=input.managed?leaseAbort.signal:input.lease?AbortSignal.any([request.signal,leaseAbort.signal]):request.signal;
   const guard=async()=>{if(input.managed){budget?.observe('authorization',2);await renewActiveSessionTask(env,input.session,input.taskId,input.generation);}};
   let guardBusy=false;
   const guardTimer=input.managed?setInterval(()=>{if(guardBusy)return;guardBusy=true;guard().catch(e=>leaseAbort.abort(e)).finally(()=>{guardBusy=false});},45000):null;
   if(input.lease)leaseHeartbeat=startMatchPhaseHeartbeat({
     renew:()=>{budget?.observe('lease');return input.lease.renew();},
     getCheckpoint:()=>input.taskKey&&!leaseAbort.signal.aborted&&(!budget||budget.canPublish())?{checkpoint:stampTransport(input.recoveryState?.()||input.checkpoint||null),progress:snapshotProgress(),phaseReplay:replay?.snapshot(),checkpoint_captured_at:captureTime()}:null,
     persist:async state=>{if(!leaseAbort.signal.aborted){budget?.observe('checkpoint');await saveMatchTask(env,input.taskKey,{...state,generation:input.generation||0});
        if(!leaseAbort.signal.aborted&&state.checkpoint?.rows?.length>lastQueuedRowCount)await enqueueEarlyVerification(state.checkpoint).catch(()=>console.warn('HHBA_V4_EARLY_VERIFICATION_QUEUE_DEFERRED'));
       }},
     onError:e=>leaseAbort.abort(e),
     onSaveError:e=>{if(e?.code==='AI_AGENT_CANCELLED')leaseAbort.abort(e);else console.warn('HHBA_V4_PERIODIC_PROGRESS_SAVE_FAILED');}
    });
    async function releaseTask(){await stopProgress();await leaseHeartbeat?.stop();if(input.lease){const lease=input.lease;input.lease=null;await lease.release().catch(()=>console.warn('HHBA_TASK_LEASE_RELEASE_FAILED'));}}
   const execution=(async()=>{
    let succeeded=false,committedResult=null,usageBuffer=null,metricOutcome='RETRYABLE_FAILURE',metricError='AI_BACKGROUND_EXECUTION_FAILED';
    try{
     await guard();
     if(input.cachedResult){
      metricOutcome='CACHED';
      const cached=input.cachedResult;
      await stopProgress();await publishProgress('COMPLETE');await releaseTask();
      await finishWorkflowStages();sendFinal(cached);
      succeeded=true;return;
     }
     let recoveryState=()=>null,mergedIndependentJobs=0;
     input.recoveryState=()=>recoveryState();
     // Keep one durable phase per Pages invocation. The hosting platform's
     // subrequest budget resets on the next continuation, not on a JS loop.
          const provider=v4JobProvider(researchEnv);if(provider){provider.deliveryTelemetry=delivery;
       provider.onCallState=kind=>{
        if(kind==='start'){inFlightAi++;runtimeState='processing';}
        else if(kind==='end')inFlightAi=Math.max(0,inFlightAi-1);
        lastWorkerSeenAt=Date.now();queueProgress('routine');
       };
      // Request actual provider SSE by default on managed background research.
      // Honor an explicit opt-out; the existing adapter handles JSON fallback.
      if(input.background){
        // A failing SSE relay is bypassed on the next invocation using the
        // original checkpoint, not by repeating a second paid call immediately.
        provider.stream=input.transportMode==='json'?false:env.HHBA_AGENT_RELAY_STREAM!=='0';
        if(input.transportMode==='json')console.info('HHBA_V4_PROVIDER_JSON_RECOVERY',JSON.stringify({stage:phase}));
       }
     }if(provider&&replay){provider.phaseReplay=replay;provider.phaseResourceBudget=budget;provider.usageDb=env.HHBA_METRICS_DB;
      if(provider.usageDb){usageBuffer=createAiUsageBuffer(provider.usageDb);provider.usageBuffer=usageBuffer;}
      provider.transportState={jsonStages:new Set()};
     }
      let profileCache=null;
      if(input.managed&&!input.checkpoint&&provider&&input.resume_id&&input.session?.token_hash&&budget?.canPublish()){
       const id=await matchProfileCacheKey(env,input.phone,input.session.token_hash,{resume_id:input.resume_id,text:input.text,role:input.role_hint,model:provider.model,base:provider.baseUrl,effort:provider.reasoningEffort||'medium'}).catch(()=>null);
       if(id)profileCache={load:async()=>{if(!budget.canPublish())return null;budget.observe('profile_cache');return readMatchProfileCache(env,id);},save:async profile=>{if(!budget.canPublish()||executionSignal.aborted)return;budget.observe('profile_cache');await saveMatchProfileCache(env,id,profile);}};
      }
      // The authoritative encrypted research checkpoint can hold hundreds of
      // candidates. One safe D1 batch admits only a portion, so resume queue
      // reconciliation on *every* phase (including idle WAIT_JOBS) until all
      // expected jobs have been enqueued. Never equate an empty partial batch
      // with completed JD research.
      // After a platform 1102, spend the next hosting invocation on the
      // unfinished discovery call itself. Re-merging every independently
      // completed JD and scanning/reconciling the entire D1 queue before
      // research starts can exhaust Free-tier CPU again in under one second.
      // JD workers keep their own revision-fenced leases and can continue
      // without any main-checkpoint merge; the next healthy phase merges them.
      // This skips no candidate, provider research round, or completed result.
      const deferRecoveryHousekeeping=deferV4RecoveryHousekeeping({
       background:input.background,resourceRecovery:input.resourceRecovery,
       checkpoint:input.checkpoint,independentExecutor:v4JobExecutorEnabled(env)});
      if(deferRecoveryHousekeeping)console.info('HHBA_V4_RESOURCE_RECOVERY_DISCOVERY_PRIORITY');
      if(input.background&&input.taskKey&&input.checkpoint&&v4JobExecutorEnabled(env)&&!deferRecoveryHousekeeping){
       try{
        const merged=await mergeIndependentV4Jobs(env,input.taskKey,input.generation||0,input.checkpoint);
        if(merged.count){input.checkpoint=merged.checkpoint;mergedIndependentJobs=merged.count;console.info('HHBA_V4_INDEPENDENT_JOB_MERGED',JSON.stringify({count:merged.count}));}
        const queue=await reconcileV4JobWork(env.HHBA_PNVS_AUTH_DB,input.taskKey,input.generation||0,input.checkpoint);
        console.info('HHBA_V4_JOB_QUEUE_SYNC',JSON.stringify({pendingOrDone:queue.work,changed:queue.createdOrUpdated,remaining:queue.remaining}));
        researchEnv.__v4IndependentPending=await pendingIndependentV4Work(env,input.taskKey,input.generation||0);
        // The reporting queue may be drained even when five unrelated
        // verification jobs are still leased or pending. Never let that
        // backlog suppress the next set of user-visible matching reports.
        if(['verification','reporting'].includes(input.checkpoint?.phase))
         researchEnv.__v4IndependentReportingQueue=await v4IndependentReportingQueue(env,input.taskKey,input.generation||0);
       }catch(e){
        console.warn('HHBA_V4_INDEPENDENT_JOB_RECOVERY_DEFERRED',JSON.stringify({error:e?.code||'AI_CHECKPOINT_DB_UNAVAILABLE'}));
        throw Object.assign(Error('AI_CHECKPOINT_DB_UNAVAILABLE'),{code:'AI_CHECKPOINT_DB_UNAVAILABLE'});
       }
      }
      const result=await v4Match(budget?budget.fetch(fetch):fetch,provider,input.text,searchPreferenceContext(input.role_hint,input.preferred_cities),{
      signal:executionSignal,onProgress:progress,onActivity:activity,env:researchEnv,resourceBudget:budget,profileCache,excludeUrls:input.excludeUrls,
      stepMode:!!checkpointEnv(env),checkpoint:input.checkpoint||null,officialOnly:true,curated:true,parallelResearch:v4ParallelResearchEnabled(env),allowContinue:!!input.taskKey,onRecoveryState:get=>{recoveryState=get;},
      onResearch:sendResearch,onDiscoveryStats:rememberDiscoveryStats,
      // Managed background publication is compact and coalesced; direct SSE
      // retains the existing complete research callbacks.
      deferDiscoverySnapshots:!!input.background,onDiscoveryCandidate:rememberDiscovery,
      onPartial:matches=>{rememberJobs(matches);sendJobs('research',matches.filter(allowedJob));sendJobs('partial',matches.filter(officialJob));}});
     await stopProgress();await leaseHeartbeat?.stop();
      // A fully returned continuation is newer than an earlier in-flight
      // recovery closure. Persist it even when the invocation ran out of
      // optional resource capacity; terminal storage has reserved headroom.
      if(result.status==='CONTINUE'){
       // The candidate locator is an optional performance hint encrypted
       // inside the same authorized checkpoint. Work continues safely with
       // its original hash scan if resource pressure prevents building it.
       if(input.background&&input.taskKey&&!result.waitingIndependentJobs&&v4JobExecutorEnabled(env)&&
          result.checkpoint?.rows?.length>=32&&(!budget||budget.canPublish())){
        try{result.checkpoint=await stampV4JobLocator(result.checkpoint,input.taskKey);}
        catch{console.warn('HHBA_V4_PRIVATE_JOB_LOCATOR_DEFERRED');}
       }
       result.checkpoint=stampTransport(result.checkpoint);
       input.recoveryState=()=>result.checkpoint;runtimeState='recovering';
      }
      if(budget?.denied&&result.status!=='CONTINUE'&&result.status!=='COMPLETE')throw Object.assign(Error(PHASE_YIELD),{code:PHASE_YIELD});
      if(executionSignal.aborted)throw executionSignal.reason||Object.assign(Error('AI_AGENT_CANCELLED'),{code:'AI_AGENT_CANCELLED'});
     await guard();
     if(result.status==='CONTINUE'){
      metricOutcome=result.waitingIndependentJobs?'WAIT_JOBS':'CONTINUE';
      console.info('HHBA_V4_STAGE',JSON.stringify({trace,phase:result.checkpoint.phase,round:result.checkpoint.round,candidates:result.checkpoint.rows?.length,processed:result.checkpoint.next,scored:result.checkpoint.scored,diagnostics:result.checkpoint.diagnostics}));
      if(input.taskKey){
       // When independent jobs are already processing this exact saved
       // checkpoint, do not repeatedly re-encrypt and reconcile identical
       // hundreds-of-job state just to tell Workflow to wait. If new job
       // evidence was merged, persist it before releasing the D1 lease.
       if(!result.waitingIndependentJobs||mergedIndependentJobs>0){
        await input.lease.renew();
        await saveMatchTask(env,input.taskKey,{checkpoint:result.checkpoint,generation:input.generation||0,progress:snapshotProgress(),checkpoint_captured_at:captureTime()});
        if(input.background&&v4JobWorkQueueEnabled(env)){
         try{const state=await enqueueEarlyVerification(result.checkpoint,{force:true});
          console.info('HHBA_V4_JOB_QUEUE_SYNC',JSON.stringify({pendingOrDone:state.work,changed:state.createdOrUpdated,remaining:state.remaining}));
         }catch{console.warn('HHBA_V4_JOB_QUEUE_SYNC_DEFERRED');}
        }
       }
       await publishProgress();await releaseTask();
       if(result.waitingIndependentJobs){
        // Critical recovery: when previously enqueued jobs remain due,
        // independently staged Workflows may still be asleep on their FIRST
        // wake event. WAIT_JOBS skips enqueueEarlyVerification() because the
        // checkpoint has not changed, so no other path can wake them.
        // One bounded D1 lookup re-signals only due/expired work; never
        // touches a resume, increases AI concurrency or restarts discovery.
        if(input.background&&input.backgroundTicket&&v4JobExecutorEnabled(env)){
         try{
          const wake=await wakeDueV4IndependentJobs(env,input.taskKey,input.generation||0,input.backgroundTicket);
          if(wake.due.length)console.info('HHBA_V4_WAIT_JOBS_RECOVERY_WAKE',JSON.stringify({
           due:wake.due,signaled:wake.signaled,failed:wake.failed
          }));
         }catch{console.warn('HHBA_V4_WAIT_JOBS_RECOVERY_WAKE_DEFERRED');}
        }
        // The Workflow still sleeps durably and NEVER counts a wake as a
        // completed JD or finished matching report.
        send('complete',{status:'CONTINUE',waiting_for_jobs:true});
       }else await stageCompleteOrHandoff(result.checkpoint);
       succeeded=true;return;
      }
      // Store derived research state only when a private encrypted checkpoint
      // bucket with lifecycle management has been enabled by the operator.
      const state=checkpointStorageReady(env)?await storeMatchCheckpoint(env,result.checkpoint):result.checkpoint;
      const token=await issueCheckpoint(checkpointArgs(env,input,state));
      send('complete',{status:'CONTINUE',continuation:{state,token}});
      succeeded=true;
      return;
     }
     metricOutcome='COMPLETE';
     console.info('HHBA_V4_MATCH',JSON.stringify({trace,result:result.native_search?.stage==='partial'?'PARTIAL':'COMPLETE',
      found:result.matches.length,official:result.matched_official_jobs,candidates:result.native_search?.candidate_links,searches:result.native_search?.searches,verification:result.native_search?.jd_verification,diagnostics:result.native_search?.diagnostics,research_error:result.native_search?.research_error,
      duration_ms:Date.now()-started}));
     // Keep the private continuation state server-side; never include it in a client event or history.
     const resumeCheckpoint=result.resume_checkpoint;delete result.resume_checkpoint;
     if(input.taskKey)result.research_generation=input.generation||0;
     // Persist completed research first. A history-service failure must not repeat paid model calls.
     if(input.taskKey){await guard();await input.lease.renew();await saveMatchTask(env,input.taskKey,{result:{...result,history_status:'UNAVAILABLE'},checkpoint:resumeCheckpoint,generation:input.generation||0});committedResult={...result,history_status:'UNAVAILABLE'};}
     // Store only result metadata, never the resume or raw model prompt.
     await guard();
     try{
      const saved=await saveMatchHistory(researchEnv.HHBA_PNVS_AUTH_DB,input.phone,input.resume_id,input.role_hint,result.matches.map(job=>({...job,v4_source:true})),result.research_report,(result.research_leads||[]).map(job=>({...job,v4_source:true})));
      Object.assign(result,saved?{history_status:'SAVED',history_id:saved.id,new_job_count:saved.new_job_count,improved_job_count:saved.improved_job_count}:{history_status:'EMPTY'});
     }catch{result.history_status='UNAVAILABLE';console.warn('HHBA_V4_HISTORY_UNAVAILABLE');}
     if(input.taskKey){
      await input.lease.renew();
      await saveMatchTask(env,input.taskKey,{result,checkpoint:resumeCheckpoint,generation:input.generation||0});
      if(v4JobWorkQueueEnabled(env))await clearV4JobWork(env.HHBA_PNVS_AUTH_DB,input.taskKey,input.generation||0).catch(()=>console.warn('HHBA_V4_JOB_QUEUE_CLEANUP_DEFERRED'));
      await publishProgress('COMPLETE');await releaseTask();
     }
     await finishWorkflowStages();sendFinal(result);
     succeeded=true;
    }catch(e){
     await stopProgress();await leaseHeartbeat?.stop();
     const reason=leaseAbort.signal.reason;
     const rawCode=typeof reason?.code==='string'?reason.code:typeof e?.code==='string'?e.code:leaseAbort.signal.aborted?'AI_CHECKPOINT_LEASE_LOST':/^[A-Z][A-Z0-9_]{5,80}$/.test(e?.message||'')?e.message:'AI_PROVIDER_UNAVAILABLE';
     const code=rawCode==='PIPELINE_DISCOVERY_PHASE_INVALID'?'AI_PIPELINE_STATE_INVALID':rawCode;
      const taskStopped=['AI_AGENT_CANCELLED','AI_TASK_USER_CANCELLED','AI_AUTH_SESSION_EXPIRED','AI_TASK_SUPERSEDED','AI_TASK_CLOSED','AI_TASK_NOT_ACTIVE'].includes(code);
     // A later history/progress failure must not replace an already committed
     // completed result with an old checkpoint and repeat paid model calls.
     if(committedResult){
      metricOutcome='COMPLETE';
      await releaseTask();await finishWorkflowStages();
      if(taskStopped){send('failure',{error:code,phase,elapsed_ms:Date.now()-started,retryable:false});return;}
      await publishProgress('COMPLETE');await finishWorkflowStages();sendFinal(committedResult);succeeded=true;return;
     }
     if((code===PHASE_YIELD||budget?.denied)&&input.taskKey&&input.lease&&!leaseAbort.signal.aborted){
      try{
       await guard();await input.lease.renew();
       const checkpoint=stampTransport(input.recoveryState?.()||input.checkpoint||null);
       if(checkpoint){checkpoint.diagnostics={...checkpoint.diagnostics,EDGE_RESOURCE_YIELDS:(checkpoint.diagnostics?.EDGE_RESOURCE_YIELDS||0)+1};}
       latestActivity={stage:phase,message:'已保存本段研究成果，正在接续下一段执行。'};runtimeState='recovering';
       await saveMatchTask(env,input.taskKey,{checkpoint,generation:input.generation||0,progress:snapshotProgress(),phaseReplay:replay?.snapshot(),checkpoint_captured_at:captureTime()});
       await publishProgress();
        console.info('HHBA_V4_RESOURCE_YIELD',JSON.stringify({trace,stage:phase,...budget?.snapshot()}));
       metricOutcome='RESOURCE_YIELD';
       await releaseTask();await stageCompleteOrHandoff(checkpoint);succeeded=true;return;
      }catch(recoveryError){console.warn('HHBA_V4_RESOURCE_YIELD_SAVE_FAILED',JSON.stringify({trace,error:recoveryError?.code||'CHECKPOINT_SAVE_FAILED'}));}
     }
     if(input.background&&code==='AI_PROVIDER_UPSTREAM_ERROR'&&e?.upstreamKind==='SSE_FAILED'){
       input.transportMode='json';
       console.warn('HHBA_V4_SSE_RETRY_JSON',JSON.stringify({stage:phase}));
      }
      metricOutcome=code===PHASE_YIELD?'RESOURCE_YIELD':!isV4TerminalTaskFailure(code)&&!!input.taskKey?'RETRYABLE_FAILURE':'TERMINAL_FAILURE';
      // Aggregated diagnostics distinguish HTTP 5xx from a failed Responses
      // stream without changing the stable client/Workflow recovery error.
      const upstreamKind=String(e?.upstreamKind||'');
      metricError=code==='AI_PROVIDER_UPSTREAM_ERROR'&&/^(?:HTTP_5[0-9]{2}|SSE_FAILED)$/.test(upstreamKind)?'AI_PROVIDER_'+upstreamKind:code;
     const retryable=!isV4TerminalTaskFailure(code)&&!!input.taskKey&&(isV4RetryableProviderError(code)||isV4RetryableTaskFailure(code)||leaseAbort.signal.aborted&&!request.signal.aborted);
      if(retryable)runtimeState='recovering';
      if(input.taskKey&&input.lease&&!leaseAbort.signal.aborted&&!taskStopped){try{await guard();await input.lease.renew();const latestCheckpoint=stampTransport(input.recoveryState?.()||input.checkpoint||null);
       await saveMatchTask(env,input.taskKey,{checkpoint:latestCheckpoint,generation:input.generation||0,progress:snapshotProgress(),phaseReplay:replay?.snapshot(),checkpoint_captured_at:captureTime(),failure:{error:code,phase,elapsed_ms:Date.now()-started,retryable,...(e?.upstreamKind==='SSE_FAILED'?{upstream_kind:'SSE_FAILED'}:{})}});
       await enqueueEarlyVerification(latestCheckpoint,{force:true}).catch(()=>console.warn('HHBA_V4_RECOVERED_JOB_QUEUE_DEFERRED'));}catch{console.warn('HHBA_V4_RECOVERY_SAVE_FAILED');}}
      if(!taskStopped&&!leaseAbort.signal.aborted)await publishProgress(retryable?'PENDING':'FAILED',{error:code,phase,elapsed_ms:Date.now()-started,retryable});
       console.warn('HHBA_V4_MATCH_ERROR',JSON.stringify({trace,error:code,upstream_kind:metricError!==code?upstreamKind:null,stage:phase,elapsed_ms:Date.now()-started,resources:budget?.snapshot()}));
      if(!retryable)await finishWorkflowStages();
      send('failure',{error:code,phase,elapsed_ms:Date.now()-started,retryable});
    }finally{
     delivery.finish();
     clearInterval(heart);if(guardTimer)clearInterval(guardTimer);
     await releaseTask().catch(()=>console.warn('HHBA_TASK_LEASE_RELEASE_FAILED'));
     if(input.claim&&(!succeeded||closed))await input.claim.release().catch(()=>console.warn('HHBA_CHECKPOINT_RELEASE_FAILED'));
     if(succeeded&&!closed&&input.pointer)await deleteMatchCheckpoint(env,input.pointer).catch(()=>console.warn('HHBA_CHECKPOINT_CLEANUP_FAILED'));
     await usageBuffer?.flush();
     if(input.managed){const snapshot=delivery.snapshot(),newEvidence=jobJournal.snapshot().filter(e=>e.seq>initialEventSequence);
       await recordV4PhaseOps(env.HHBA_METRICS_DB,v4PhaseMetricSample({started,lane:input.backgroundLane||'mixed',outcome:metricOutcome,error:metricError,recovering:!!input.recovering,first:snapshot.first,resources:budget?.snapshot(),events:newEvidence}));
       // Minute observations must remain separate from paid AI admission.
       await recordV4MinuteOps(env.HHBA_METRICS_DB,newEvidence,{source:'phase'});
       await recordV4SearchSpeed(env.HHBA_METRICS_DB,searchSpeed.snapshot(),metricOutcome);
      }
      if(!closed){closed=true;try{controller.close()}catch{}}
    }
   })();
   if(input.managed&&typeof waitUntil==='function')waitUntil(execution);
  },
  cancel(){closed=true;}
 });
 return new Response(stream,{status:200,headers:{
  'Content-Type':'text/event-stream; charset=utf-8',
  'Cache-Control':'private, no-store, no-transform',
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'X-Robots-Tag':'noindex','X-Accel-Buffering':'no'}});
}
// Read the candidate recovery view only under the existing exclusive task
// lease. It is account-bound by the same encrypted task key and generation.
// An optional view read failing must not prevent normal checkpoint recovery.
async function recoverSavedDiscovery(env,input,saved,view){
 if(!saved||saved.generation!==input.generation||saved.result||terminalV4SavedFailure(saved.failure))return saved;
 const normalized=normalizeV4RecoveryRecord(saved,input.generation);
 if(normalized!==saved){await saveMatchTask(env,input.taskKey,normalized);saved=normalized;}
 if(!saved.checkpoint)return saved;
 const record=normalizeV4RecoveryView(view??await readMatchProgress(env,input.taskKey).catch(()=>null),input.generation);
 const reportRecovered=restoreReportRecovery(saved,record,input.generation);
 if(reportRecovered){await saveMatchTask(env,input.taskKey,reportRecovered);saved=reportRecovered;console.info('HHBA_V4_REPORT_CHECKPOINT_RECOVERED');}
 const recovered=restoreDiscoveryRecovery(saved,record,input.generation,input.excludeUrls);
 if(recovered.restored||recovered.restoredSources||recovered.statsRestored){
  // Persist once before starting a new invocation. Otherwise a second
  // crash could replace the progress supplement with an empty delta.
  await saveMatchTask(env,input.taskKey,recovered.saved);
  console.info('HHBA_V4_DISCOVERY_RECOVERED',JSON.stringify({count:recovered.restored,sources:recovered.restoredSources||0,round:saved.checkpoint.round}));
 }
 return recovered.saved;
}
// Private orchestration entrypoint: a ticket can advance only the already
// authorized active session and generation, and returns no research content.
// Each invocation uses the exact same D1 lease and encrypted checkpoint as
// the browser. A second driver can never run the same leased phase in parallel.
async function backgroundJobStep(env,request){
 if(!backgroundEnabled(env,request)||request.method!=='POST')return fail('NOT_FOUND',404);
 if(!v4JobExecutorEnabled(env)||!matchEnabled(env,request))return fail('AI_JOB_EXECUTOR_DISABLED',503);
 let data;try{const raw=await request.text();if(raw.length>256)return fail('INVALID_REQUEST',400);data=JSON.parse(raw);}catch{return fail('INVALID_REQUEST',400);}
 if(typeof data?.ticket!=='string'||! /^[a-f0-9]{64}$/.test(data.ticket)||!['verification','reporting'].includes(data.lane))return fail('INVALID_REQUEST',400);
 return executeBackgroundJob(env,data);
}
export function v4MasterFallbackControl(status){
 // Distinguish useful job completion from a true retry or idle queue.
 // No extra simultaneous model calls: the next invocation acquires its own
 // atomic D1 claim. A failed/empty task rests with the usual recovery cadence.
 if(['DONE','CONTINUE','STALE'].includes(status))return {status:'CONTINUE'};
 if(['RETRY','WAIT','EMPTY','FINISHED','DISABLED'].includes(status))
  return {status:'CONTINUE',waiting_for_jobs:true};
 return null;
}
async function executeBackgroundJob(env,data){
 const execute=async()=>{
  const started=Date.now();let observed=null;
  try{
   const result=await runIndependentV4Job(env,data.ticket,data.lane);
   observed=v4JobMetricSample({started,lane:data.lane,status:result.status,error:result.error,
    cached:result.cached,evidence:result.evidence});
   // The Workflow receives ONLY sanitized control fields, never private JD.
   const {evidence,cached,...publicStatus}=result;
   // A healthy master Workflow uses the already-authorized /background-step
   // transport to advance one abandoned job when dedicated Workflow fetches
   // have stopped. Keep its WAIT_JOBS protocol unchanged; only the job's
   // original atomic revision-fenced lease can deliver the report.
   if(data.masterFallback===true){
    const control=v4MasterFallbackControl(result.status);
    if(control)return {ok:true,body:control};
   }
   return {ok:true,body:publicStatus};
  }catch(e){
   const code=typeof e?.code==='string'&&/^AI_[A-Z0-9_]{4,90}$/.test(e.code)?e.code:'AI_BACKGROUND_EXECUTION_FAILED';
   observed=v4JobMetricSample({started,lane:data.lane,status:'FAILED',error:code});
   console.warn('HHBA_V4_INDEPENDENT_JOB_FAILED',JSON.stringify({error:code}));
   return {ok:false,error:code};
  }finally{
   if(observed){
    // Optional analytics must not turn a saved JD into a failed job response.
    try{
     await recordV4JobOps(env.HHBA_METRICS_DB,observed);
     const stamp=Date.now(),events=[];
     if(observed.verified_jds)events.push({at:stamp,kind:'jd'});
     if(observed.scored_jobs)events.push({at:stamp,kind:'score'});
     if(observed.completed_reports||observed.reference_reports)events.push({at:stamp,kind:'report'});
     if(events.length)await recordV4MinuteOps(env.HHBA_METRICS_DB,events,{source:'independent'});
    }catch{console.warn('HHBA_V4_INDEPENDENT_JOB_METRICS_DEFERRED');}
   }
  }
 };
 // One Pages invocation keeps its original D1 job lease and checkpoint,
 // but streams control heartbeats while AI works. No idle 524 at ~120s.
 if(data.stream===true)return streamV4JobControl(execute);
 const result=await execute();
 return result.ok?reply(result.body):fail(result.error,503);
}
// Only the already authenticated and generation-fenced managed match request
// can fetch independent completions. This never triggers a provider request.
async function pendingManagedView(env,input,generation,body,progress,failure){
 let deltas=null,view=progress,jobRuntime=null;
 if(body?.job_delta===true&&input.managed&&v4JobExecutorEnabled(env)){
  try{
   deltas=await completedV4JobDeltas(env,input.taskKey,generation,body.job_cursor);
   view=v4CompactProgress(progress,body.progress_stamp);
  }catch{console.warn('HHBA_V4_JOB_DELTA_READ_DEFERRED');}
  // At most one optional probe every 15 seconds per browser. Reviewed
  // reference material is delivered before its independent score passes.
  // It remains explicitly INCOMPLETE and never increases the report count.
  if(body.material_probe===true){
   try{
    const material=await referenceV4MaterialPreview(env,input.taskKey,generation);
    if(material.length)deltas={...(deltas||{cursor:body.job_cursor||{ms:0,lane:'',key:''},jobs:[],more:false}),materials:material};
   }catch{console.warn('HHBA_V4_MATERIAL_PREVIEW_DEFERRED');}
  }
 }
 if(body?.job_runtime_probe===true&&input.managed&&v4JobExecutorEnabled(env)){
  try{jobRuntime=await v4IndependentJobRuntime(env,input.taskKey,generation);}
  catch{console.warn('HHBA_V4_JOB_RUNTIME_READ_DEFERRED');}
 }
 return reply({status:'PENDING',progress:view||null,failure:failure||null,
  ...(deltas?{completed_jobs:deltas}:{}),...(jobRuntime?{job_runtime:jobRuntime}:{})});
}
export function v4MasterRescueLane(lane,checkpoint,reportingQueue){
 // A drained report queue with fewer than twenty matches needs more REAL
 // vacancies, not another optional JD verification before resuming search.
 return lane==='verification'&&v4PlanReferenceReplenishment(checkpoint,reportingQueue)?null:lane;
}
async function backgroundStep(env,request,waitUntil){
 if(!backgroundEnabled(env,request)||request.method!=='POST')return fail('NOT_FOUND',404);
 if(!matchEnabled(env,request))return fail('MATCH_NOT_ENABLED',503);
 let ticket,recoveryHint,lane,stagedFallback;
 try{const raw=await request.text();if(raw.length>256)return fail('INVALID_REQUEST',400);const data=JSON.parse(raw);ticket=data?.ticket;recoveryHint=data?.recovery;lane=data?.lane;stagedFallback=data?.staged_fallback===true;}catch{return fail('INVALID_REQUEST',400);}
 // Defence in depth: a misconfigured or old stage driver cannot acquire the
 // single master lease through /background-step. Only independent job workers
 // may execute verification/reporting when the job executor is enabled.
 if(v4JobExecutorEnabled(env)&&['verification','reporting'].includes(lane))return fail('AI_JOB_LANE_REQUIRES_JOB_STEP',409);
 // Production fallback: the master Workflow's existing /background-step
 // transport is healthy while independent /background-job-step Workflows
 // repeatedly fail BEFORE reaching the D1 job queue. If all per-job leases
 // have expired and the original checkpoint is awaiting those workers, run
 // exactly one due job in this request, without taking the master task lease.
 // The normal independent executor still owns the atomic revision-fenced
 // claim, encrypted sidecar, evidence validation and completion metrics.
 if(v4JobExecutorEnabled(env)&&(!lane||lane==='discovery')){
  try{
   const {task,taskKey}=await loadBackgroundMatch(env,ticket);
   const runtime=await v4IndependentJobRuntime(env,taskKey,task.generation);
   if(runtime?.recovery_lane){
    const saved=await readMatchTask(env,taskKey);
    if(saved?.generation===task.generation&&!saved.result&&
       ['verification','reporting'].includes(saved.checkpoint?.phase)){
     let rescueLane=runtime.recovery_lane;
     if(rescueLane==='verification'){
      // Do not spend the master's only healthy request transport on optional
      // JD retries after the first-look report lane has completely drained.
      // The normal master continuation must persist the next discovery wave;
      // JD Workers keep their independent original leases.
      const reportState=await v4IndependentReportingQueue(env,taskKey,task.generation);
      rescueLane=v4MasterRescueLane(rescueLane,saved.checkpoint,reportState);
     }
     if(rescueLane){
      console.info('HHBA_V4_MASTER_DIRECT_REPORT_RECOVERY',JSON.stringify({lane:rescueLane}));
      return executeBackgroundJob(env,{ticket,lane:rescueLane,stream:true,masterFallback:true});
     }
     console.info('HHBA_V4_MASTER_REFERENCE_REPLENISHMENT_PRIORITY');
    }
   }
  }catch{console.warn('HHBA_V4_MASTER_DIRECT_RECOVERY_DEFERRED');}
 }
 let input;
 try{
  const {session,task,taskKey}=await loadBackgroundMatch(env,ticket);
  input={managed:true,background:true,session,taskId:task.id,taskKey,generation:task.generation,text:task.text,role_hint:task.role,preferred_cities:task.preferred_cities||[],excludeUrls:task.excludeUrls,phone:session.phone,resume_id:task.resume_id,
   ...(isV4StageLane(lane)||stagedFallback?{backgroundTicket:ticket,...(isV4StageLane(lane)&&stagedV4WorkflowsEnabled(env)?{backgroundLane:lane}:{})}:{})};
  input.lease=await leaseMatchTask(env.HHBA_PNVS_AUTH_DB,taskKey);
  if(!input.lease)return leaseBusy(env.HHBA_PNVS_AUTH_DB,taskKey);
  const durable=await readMatchTask(env,taskKey,Date.now(),{renewGeneration:task.generation});
   const saved=await recoverSavedDiscovery(env,input,durable);
  if(saved?.generation===task.generation){input.recovering=!!saved.failure;input.savedProgress=saved.progress;input.phaseReplay=saved.phaseReplay;
    input.transportMode=v4RecoveredTransportMode(saved.checkpoint,saved.failure,recoveryHint);if(terminalV4SavedFailure(saved.failure)){await input.lease.release();return fail(saved.failure.error,422);}}
  if(saved?.generation===task.generation&&saved?.result?.status==='COMPLETE')input.cachedResult=saved.result;
  else if(saved?.generation===task.generation&&saved?.checkpoint)input.checkpoint=saved.checkpoint;
  else if(saved?.result?.status==='COMPLETE'&&saved.checkpoint&&saved.generation+1===task.generation){
   input.checkpoint=saved.checkpoint;await saveMatchTask(env,taskKey,{checkpoint:input.checkpoint,generation:task.generation});
  }else if(task.generation>0){await input.lease.release();return fail('AI_CHECKPOINT_EXPIRED',409);}
  input.resourceRecovery=v4RecoveredResourcePhase(recoveryHint)||v4RecoveredResourcePhase(saved?.failure?.error);
  if(input.resourceRecovery&&input.checkpoint?.phase==='research'&&input.checkpoint.rows?.length)input.checkpoint={...input.checkpoint,liveDeliveryTurn:'verification'};
  if(input.backgroundLane&&!input.cachedResult&&!(input.backgroundLane==='discovery'&&v4JobExecutorEnabled(env))){
   const next=v4CheckpointLane(input.checkpoint,{independentJobs:v4JobExecutorEnabled(env)});
   if(next!==input.backgroundLane){
    // A resource-recovery lane preference can differ from the persisted
    // checkpoint. Commit it under the current D1 lease before waking the
    // next independent Workflow, otherwise both lanes could ping-pong.
    if(saved&&input.checkpoint&&input.checkpoint!==saved.checkpoint){
     await saveMatchTask(env,taskKey,{...saved,checkpoint:input.checkpoint,generation:task.generation,checkpoint_captured_at:Date.now()});
    }
    await input.lease.release();input.lease=null;
    const signaled=await stageWorkflowSignal(env,ticket,{lane:next});
    return new Response('event: complete\ndata: '+JSON.stringify(signaled?{status:'HANDOFF',next_lane:next}:{status:'CONTINUE',fallback:true})+'\n\n',{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store'}});
   }
  }
  return events(env,request,input,waitUntil);
 }catch(e){if(input?.lease)await input.lease.release().catch(()=>{});return fail(e?.code||'AI_CHECKPOINT_DB_UNAVAILABLE',e?.status||503);}
}
export async function onRequest(context){
 const {request,env}=context;
 const waitUntil=typeof context.waitUntil==='function'?context.waitUntil.bind(context):undefined;
 const path=new URL(request.url).pathname;
 const suffix=path.slice('/api/match-v4'.length).replace(/\/$/,'')||'/';
 if(suffix==='/status'&&request.method==='GET'){
  // Expose only coarse readiness flags, never credentials or user information.
  const readiness={host:allowedHost(request),service:env?.HHBA_MATCH_V4_READY==='1',provider:Boolean(v4Provider(env)),job_provider:Boolean(v4JobProvider(env)),database:typeof env?.HHBA_PNVS_AUTH_DB?.prepare==='function',checkpoint_key:!!checkpointEnv(env),checkpoint_storage:checkpointStorageReady(env)};
  return reply({kind:KIND,engine:'HHBA_SIMPLE_AI_V4',release_id:'20261127-p0-p1-reliability',enabled:matchEnabled(env,request),
   scope:'CN_MAINLAND_ONLY',formats:['pdf','docx'],resumable:readiness.checkpoint_key,encrypted_checkpoint_storage:readiness.checkpoint_storage,dynamic_page_reader:typeof env.BROWSER?.quickAction==='function'||typeof env.BROWSER?.script==='function',readiness});
 }
 if(suffix==='/background-step')return backgroundStep(env,request,waitUntil);
 if(suffix==='/background-job-step')return backgroundJobStep(env,request);
 const activeTaskRoute=suffix==='/active-task';
 // /progress is strictly read-only. It does not schedule workflows, own a
 // research lease, decrypt a full checkpoint or invoke an AI provider.
 if(!(activeTaskRoute&&['GET','POST'].includes(request.method))&&(!['/resume','/ocr','/progress','/recover-job'].includes(suffix)||request.method!=='POST'))return fail('NOT_FOUND',404);
 if(!enabled(env,request)&&!(activeTaskRoute&&allowedHost(request)&&typeof env?.HHBA_PNVS_AUTH_DB?.prepare==='function'))return fail('MATCH_NOT_ENABLED',503);
 const origin=new URL(request.url).origin;
 if((request.method!=='GET'&&request.headers.get('Origin')!==origin)||
  request.headers.get('Sec-Fetch-Site')==='cross-site')return fail('ORIGIN_REQUIRED',403);
 if(request.method!=='GET'&&suffix!=='/ocr'&&!(request.headers.get('Content-Type')||'').startsWith('application/json'))
  return fail('INVALID_REQUEST',415);
 if(suffix!=='/ocr'&&Number(request.headers.get('Content-Length')||0)>8000000)return fail('INVALID_RESUME_TEXT',413);
 const db=env.HHBA_PNVS_AUTH_DB;
 let session;
 try{session=await sessionOfBearer(db,request,Date.now())}catch{return fail('SESSION_INVALID',401)}
 if(!session)return fail('SESSION_INVALID',401);
 let candidate;
 try{candidate=await getUserByPhone(db,session.phone)}catch{return fail('SESSION_INVALID',401)}
 if(candidate?.role!=='candidate')return fail('FORBIDDEN',403);
 if(activeTaskRoute&&request.method==='GET'){
  if(!checkpointStorageReady(env))return fail('AI_CHECKPOINT_DB_UNAVAILABLE',503);
  try{const task=await getSessionTask(env,session);const background_scheduled=await tryScheduleBackgroundMatch(env,request,session,task);return reply({ok:true,task,background_scheduled});}catch(e){return fail(e?.code||'AI_CHECKPOINT_DB_UNAVAILABLE',503);}
 }
 if(suffix==='/ocr'){
  try{return reply({ok:true,...await recognizeV4Resume(request,v4Provider(env))});}
  catch(e){return fail(e?.code||'OCR_SERVICE_UNAVAILABLE',e?.status||502);}
 }
 let body;
 try{
  const text=await request.text();
  if(text.length>8000000)return fail('INVALID_RESUME_TEXT',413);
  if((suffix==='/progress'||suffix==='/recover-job')&&text.length>4096)return fail('INVALID_REQUEST',413);
  body=JSON.parse(text);
 }catch{return fail('INVALID_REQUEST',400)}
 if(suffix==='/recover-job'){
  // Separate authenticated execution request, never a side effect of /progress.
  if(!checkpointStorageReady(env)||!v4JobExecutorEnabled(env)||!matchEnabled(env,request))return fail('AI_JOB_EXECUTOR_DISABLED',503);
  if(!body||typeof body.task_id!=='string'||body.task_id.length>40||!Number.isSafeInteger(body.generation)||body.generation<0)return fail('INVALID_REQUEST',400);
  try{
   const task=await assertSessionTaskActive(env,session,body.task_id,body.generation);
   const taskKey=await researchTaskKey(env,session,task);
   const view=normalizeV4RecoveryView(await readMatchProgress(env,taskKey),body.generation);
   if(view?.generation!==body.generation||view.status!=='PENDING')return reply({status:'NOT_NEEDED'});
   const runtime=await v4IndependentJobRuntime(env,taskKey,body.generation);
   if(!runtime?.recovery_lane)return reply({status:'NOT_NEEDED'});
   const ticket=await matchTaskKey(env,session.phone,task.id,{scope:'workflow-ticket-v1',session_hash:session.token_hash,generation:task.generation});
   // Executor validates the original ticket again and acquires the same atomic
   // revision-fenced lease; concurrent browser/Workflow requests cannot duplicate it.
   return executeBackgroundJob(env,{ticket,lane:runtime.recovery_lane,stream:true});
  }catch(e){return fail(/^AI_[A-Z0-9_]{4,90}$/.test(e?.code||'')?e.code:'AI_CHECKPOINT_DB_UNAVAILABLE',e?.status||503);}
 }
 if(suffix==='/progress'){
  if(!checkpointStorageReady(env))return fail('AI_CHECKPOINT_DB_UNAVAILABLE',503);
  if(!body||typeof body.task_id!=='string'||body.task_id.length>40||
   !Number.isSafeInteger(body.generation)||body.generation<0||
   (body.progress_stamp!==undefined&&
    (typeof body.progress_stamp!=='string'||body.progress_stamp.length>80)))return fail('INVALID_REQUEST',400);
  try{
   const task=await assertSessionTaskActive(env,session,body.task_id,body.generation);
   const taskKey=await researchTaskKey(env,session,task);
   const view=normalizeV4RecoveryView(await readMatchProgress(env,taskKey),body.generation);
   // Only the existing /resume driver is allowed to handle completed, failed
   // or expired tasks. Never infer completion from a stale lightweight view.
   if(view?.generation!==body.generation||view.status!=='PENDING')
    return reply({status:'CHECK_DRIVER'});
   return pendingManagedView(env,{managed:true,taskKey},body.generation,
    {job_delta:body.job_delta,job_cursor:body.job_cursor,progress_stamp:body.progress_stamp,
     material_probe:body.material_probe===true,job_runtime_probe:body.job_runtime_probe===true},
    view.progress,view.failure);
  }catch(e){return fail(/^AI_(?:AGENT_CANCELLED|TASK_USER_CANCELLED|AUTH_SESSION_EXPIRED|TASK_SUPERSEDED|TASK_CLOSED|TASK_NOT_ACTIVE)$/.test(e?.code||'')?e.code:'AI_CHECKPOINT_DB_UNAVAILABLE',e?.status||503);}
 }
 if(activeTaskRoute){
  if(!checkpointStorageReady(env))return fail('AI_CHECKPOINT_DB_UNAVAILABLE',503);
  const action=body?.action;
  if(!['start','continue','close','cancel'].includes(action))return fail('INVALID_REQUEST',400);
  if(action==='start'&&!matchEnabled(env,request))return fail('AI_PROVIDER_NOT_CONFIGURED',503);
  if(action==='start'&&(body?.consent!==true||body?.recovery_consent!==true||body?.options?.country!=='CN'))return fail('EXPLICIT_AI_SHARING_CONSENT_REQUIRED',403);
  const text=action==='start'?sanitize(body.text):null;
  if(action==='start'&&!text)return fail('INVALID_RESUME_TEXT',400);
  // Payment enforcement belongs here, before registration/AI scheduling. Any
  // retry of this same server-registered task reuses its original consumption.
  if(action==='start'&&paymentEnabled(env)){
   try{
    const existing=await getSessionTask(env,session).catch(()=>null);
    if(!existing)await requirePaidMatch(env,await paymentUserId(env,session.phone),body.task_id);
   }catch(e){return fail(e?.code||'PAYMENT_CONSUMPTION_PENDING',e?.status||503);}
  }
  const entry=action==='start'?{id:body.task_id,text,role:typeof body.options.role_hint==='string'?body.options.role_hint.trim():'',preferred_cities:normalizePreferredCities(body.options.preferred_cities),excludeUrls:[],resume_id:body.resume_id||null}:{id:body.task_id,generation:body.generation};
  try{
   const previous=action==='close'||action==='cancel'?await getSessionTask(env,session).catch(()=>null):null;
   const task=await updateSessionTask(env,session,action,entry);
   if(action==='start'&&paymentEnabled(env)&&task?.id===body.task_id)
    await markPaidMatchStarted(env,await paymentUserId(env,session.phone),task.id);
   if(previous&&previous.id===entry.id&&previous.generation===entry.generation){
    const ticket=await matchTaskKey(env,session.phone,previous.id,{scope:'workflow-ticket-v1',session_hash:session.token_hash,generation:previous.generation});
    // Invalidated session task is the authority; this best-effort wake
    // simply lets sleeping stage Workflows exit without doing AI work.
    await stageWorkflowSignal(env,ticket,{finish:true}).catch(()=>false);
    if(v4JobWorkQueueEnabled(env)){
     try{const activeKey=await researchTaskKey(env,session,previous);
      await clearV4JobWork(env.HHBA_PNVS_AUTH_DB,activeKey,previous.generation);}
     catch{console.warn('HHBA_V4_JOB_QUEUE_CANCEL_CLEANUP_DEFERRED');}
    }
   }
   const background_scheduled=await tryScheduleBackgroundMatch(env,request,session,task);
   return reply({ok:true,task,background_scheduled});
  }catch(e){return fail(e?.code||'AI_CHECKPOINT_DB_UNAVAILABLE',e?.status||503);}
 }
 if(!matchEnabled(env,request))return fail('AI_PROVIDER_NOT_CONFIGURED',503);
 // The third-party relay is not OpenAI or Google official infrastructure.
 if(body?.consent!==true)return fail('EXPLICIT_AI_SHARING_CONSENT_REQUIRED',403);
 if(body?.options?.country!=='CN')return fail('INVALID_REQUEST',400);
 const resume=sanitize(body.text);
 if(!resume)return fail('INVALID_RESUME_TEXT',400);
 if(paymentEnabled(env)&&body.task_managed!==true)return fail('PAYMENT_MANAGED_TASK_REQUIRED',402);
 const role=typeof body?.options?.role_hint==='string'?
  body.options.role_hint.trim():'';
 const excludeUrls=Array.isArray(body?.options?.exclude_urls)?body.options.exclude_urls.filter(x=>typeof x==='string'):[];
 // Do not store raw resume, query, job results, or model output in server logs.
 const input={text:resume,role_hint:role,preferred_cities:normalizePreferredCities(body?.options?.preferred_cities),excludeUrls,phone:session.phone,resume_id:body.resume_id||null};
 if(body.task_managed===true){
  try{
   const task=await assertSessionTaskActive(env,session,body.task_id,body.research_generation??0);
   // Read-only legacy continuation: already-active, server-registered tasks
   // from before the commercial cutover can finish without paying midstream.
   // The cutover timestamp is server-controlled, not a client request value.
   const cutover=Number(env?.HHBA_OPCPAY_ACTIVATION_AT_MS||0);
   const legacy=paymentEnabled(env)&&cutover>0&&cutover<=Date.now()&&
    Number(task.started_at)>0&&Number(task.started_at)<cutover;
   if(!legacy)await assertPaidMatchStarted(env,await paymentUserId(env,session.phone),task.id);
   if(task.text!==resume||task.role!==role||task.resume_id!==input.resume_id||JSON.stringify(task.excludeUrls)!==JSON.stringify(excludeUrls)||JSON.stringify(task.preferred_cities||[])!==JSON.stringify(input.preferred_cities))return fail('AI_CHECKPOINT_INVALID',409);
   Object.assign(input,{managed:true,session,taskId:task.id,sessionTask:task});
  }catch(e){return fail(e?.code||'AI_CHECKPOINT_DB_UNAVAILABLE',e?.status||503);}
 }
 if(checkpointStorageReady(env)&&body.task_id!==undefined){
  try{
   input.taskKey=await matchTaskKey(env,session.phone,body.task_id,{text:resume,role,excludeUrls,resume_id:input.resume_id,policy:'curated-500-50-research-v5'});
   const generation=body.research_generation??0;
   let view;
   if(input.managed&&backgroundEnabled(env,request)){
    view=normalizeV4RecoveryView(await readMatchProgress(env,input.taskKey).catch(()=>null),generation);
    // While the driver is active, use the lightweight view rather than
    // decrypting the multi-hundred-KB evidence/replay checkpoint on each poll.
    let scheduled;
    if(view?.generation===generation&&view.status==='PENDING'){
     scheduled=await tryScheduleBackgroundMatch(env,request,session,input.sessionTask,{diagnostic:true});
     if(scheduled===true||scheduled?.status==='RECOVERING')return pendingManagedView(env,input,generation,body,view.progress,scheduled?.status==='RECOVERING'?(view.failure?.retryable?view.failure:{error:scheduled.error,retryable:true}):view.failure||null);
    }
    const saved=await readMatchTask(env,input.taskKey);
    if(saved?.generation===generation&&saved?.result?.status==='COMPLETE'){input.generation=generation;input.cachedResult=saved.result;return events(env,request,input,waitUntil);}
    if(saved?.generation===generation&&terminalV4SavedFailure(saved.failure))return reply({status:'FAILED',progress:saved.progress||null,failure:saved.failure});
    if(scheduled===undefined)scheduled=await tryScheduleBackgroundMatch(env,request,session,input.sessionTask,{diagnostic:true});
    if(scheduled==='FAILED'||scheduled?.status==='FAILED')return reply({status:'FAILED',progress:view?.generation===generation?view.progress||null:saved?.generation===generation?saved.progress||null:null,failure:{error:saved?.failure?.error||scheduled?.error||'AI_BACKGROUND_EXECUTION_FAILED',retryable:false}});
    if(scheduled)return pendingManagedView(env,input,generation,body,view?.generation===generation?view.progress||null:saved?.generation===generation?saved.progress||null:null,scheduled?.status==='RECOVERING'?(saved?.generation===generation&&saved.failure?.retryable?saved.failure:{error:scheduled.error,retryable:true}):saved?.generation===generation?(retryableV4SavedFailure(saved.failure)?{...saved.failure,retryable:true}:saved.failure||null):null);
    // Fallback continues the same persisted task under its exclusive lease.
   }
   input.lease=await leaseMatchTask(db,input.taskKey);
   if(!input.lease)return leaseBusy(db,input.taskKey);
   const durable=await readMatchTask(env,input.taskKey,Date.now(),input.managed?{renewGeneration:generation}:{});
   if(!Number.isSafeInteger(generation)||generation<0||generation>(durable?.generation||0)+1){await input.lease.release();return fail('AI_CHECKPOINT_INVALID',409);}
   input.generation=generation;
   const saved=await recoverSavedDiscovery(env,input,durable,view);
    if(saved?.generation===generation){input.recovering=!!saved.failure;input.savedProgress=saved.progress;input.phaseReplay=saved.phaseReplay;if(terminalV4SavedFailure(saved.failure)){await input.lease.release();return reply({status:'FAILED',progress:saved.progress||null,failure:saved.failure});}}
   if(generation===(saved?.generation||0)&&saved?.result?.status==='COMPLETE')input.cachedResult=saved.result;
   else if(saved?.checkpoint&&generation===(saved.generation||0))input.checkpoint=saved.checkpoint;
   else if(saved?.result?.status==='COMPLETE'&&saved.checkpoint&&generation===(saved.generation||0)+1){input.checkpoint=saved.checkpoint;await saveMatchTask(env,input.taskKey,{checkpoint:input.checkpoint,generation});}
   else if(generation>0){await input.lease.release();return fail('AI_CHECKPOINT_EXPIRED',409);}
   else if(body.continuation!==undefined){await input.lease.release();return fail('AI_CHECKPOINT_EXPIRED',409);}
   input.resourceRecovery=v4RecoveredResourcePhase(saved?.failure?.error);
   if(input.resourceRecovery&&input.checkpoint?.phase==='research'&&input.checkpoint.rows?.length)input.checkpoint={...input.checkpoint,liveDeliveryTurn:'verification'};
  }catch(e){if(input.lease)await input.lease.release().catch(()=>{});return fail(e?.message==='AI_CHECKPOINT_INVALID'?'AI_CHECKPOINT_INVALID':'AI_CHECKPOINT_DB_UNAVAILABLE',503);}
  return events(env,request,input,waitUntil);
 }
 if(body.continuation!==undefined){
  if(!checkpointEnv(env)||!body.continuation?.state||typeof body.continuation.token!=='string')return fail('AI_CHECKPOINT_INVALID',409);
  try{
   await verifyCheckpoint({...checkpointArgs(env,input,body.continuation.state),token:body.continuation.token});
  }catch{return fail('AI_CHECKPOINT_INVALID',409)}
  if(env?.HHBA_V4_CHECKPOINT_REPLAY_PROTECTION==='1'){
   try{input.claim=await claimAiCheckpoint(db,body.continuation.token);if(!input.claim)return fail('AI_CHECKPOINT_ALREADY_USED',409);}
   catch{return fail('AI_CHECKPOINT_DB_UNAVAILABLE',503);}
  }
  try{
   if(body.continuation.state.ref){
    input.pointer=body.continuation.state;
    input.checkpoint=await loadMatchCheckpoint(env,input.pointer);
   }else input.checkpoint=body.continuation.state;
  }catch(e){
   if(input.claim)await input.claim.release().catch(()=>{});
   return fail(e?.message==='AI_CHECKPOINT_EXPIRED'?'AI_CHECKPOINT_EXPIRED':'AI_CHECKPOINT_INVALID',409);
  }
 }
 return events(env,request,input,waitUntil);
}
