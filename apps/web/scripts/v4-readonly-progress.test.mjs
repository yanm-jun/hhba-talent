import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const route=readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
const client=readFileSync(new URL('../src/services/resumeMatch.ts',import.meta.url),'utf8');

test('read-only job progress uses authenticated candidate session and active generation',()=>{
 assert.ok(route.includes("['/resume','/ocr','/progress','/recover-job'].includes(suffix)"));
 const entry=route.indexOf("if(suffix==='/progress'){");
 const end=route.indexOf("if(activeTaskRoute){",entry);
 assert.ok(entry>0&&end>entry);
 const block=route.slice(entry,end);
 assert.ok(block.includes('assertSessionTaskActive(env,session,body.task_id,body.generation)'));
 assert.ok(block.includes('researchTaskKey(env,session,task)'));
 assert.ok(block.includes('readMatchProgress(env,taskKey)'));
 assert.ok(block.includes('normalizeV4RecoveryView'));
 assert.ok(block.includes('pendingManagedView(env,{managed:true,taskKey}'));
 assert.ok(block.includes("return reply({status:'CHECK_DRIVER'})"));
 for(const unsafe of ['tryScheduleBackgroundMatch(','leaseMatchTask(','v4Match(','v4Provider(','saveMatchTask(','events(']){
  assert.ok(!block.includes(unsafe),'no mutations or AI calls in read-only endpoint: '+unsafe);
 }
 assert.ok(route.indexOf('sessionOfBearer(db,request,Date.now())')<entry);
 assert.ok(route.indexOf("candidate?.role!=='candidate'")<entry);
 assert.ok(route.indexOf("request.headers.get('Origin')!==origin")<entry);
 assert.ok(route.includes("(suffix==='/progress'||suffix==='/recover-job')&&text.length>4096"));
});

test('routine polling omits resume text but recovers via original driver on errors or completion',()=>{
 assert.ok(client.includes("const route=readOnly?'/progress':'/resume'"));
 const start=client.indexOf('const requestBody=readOnly?');
 const end=client.indexOf('const response:Response=await fetch(EFFECTIVE_API+route',start);
 assert.ok(start>0&&end>start);
 const request=client.slice(start,end);
 const readOnlyPart=request.slice(0,request.indexOf(':\n   {resume_id:'));
 assert.ok(readOnlyPart.includes('task_id:task?.id'));
 assert.ok(readOnlyPart.includes('job_cursor:completedCursor'));
 assert.ok(readOnlyPart.includes('progress_stamp:lastDeliveryStamp'));
 assert.ok(!readOnlyPart.includes('text:cleaned'),'private CV never resent in routine poll');
 assert.ok(client.includes("readOnly&&data.status==='CHECK_DRIVER'"));
 assert.ok(client.includes('if(readOnly&&!response.ok)'));
 assert.ok(client.includes('if(!readOnly)checkDriverAt=Date.now()+30000'),'must periodically revalidate driver without disabling recovery');
 assert.ok(client.includes('progressOnly=false;checkDriverAt=0;await reconnect()'),'network reconnect resumes authoritative task');
 assert.ok(client.includes('liveCandidates.snapshot(completed.jobs)'),'independent completed JD deltas still merge into saved results');
 assert.ok(client.includes('if(data.status===\'FAILED\')throw new MatchError'),'terminal failures still stop client');
});

test('full progress reconnect and evidence revisions retain previously verified job delivery',()=>{
 const completed=readFileSync(new URL('../functions/_lib/v4-independent-job-delivery.js',import.meta.url),'utf8');
 assert.ok(completed.includes('saved.revision!==record.revision'));
 assert.ok(completed.includes('saved.source_url!==found.url'));
 assert.ok(completed.includes('read(env,taskKey)'),'only when completed jobs are found');
 assert.ok(completed.includes('v4CompactProgress(progress,body.progress_stamp)')===false,'view compaction must remain controlled by the authorized route');
});


test('master Workflow rescues only genuinely abandoned original job work, never mutates readonly progress',()=>{
 const start=route.indexOf('async function backgroundStep(');
 const end=route.indexOf('export async function onRequest(',start);
 const master=route.slice(start,end);
 const m=master.indexOf('if(runtime?.recovery_lane){');
 const lease=master.indexOf('input.lease=await leaseMatchTask(');
 assert.ok(m>=0&&m<lease,'the abandoned-job fallback runs without taking the master checkpoint lease');
 assert.ok(master.includes('const {task,taskKey}=await loadBackgroundMatch(env,ticket)'),'original Workflow ticket must be checked');
 assert.ok(master.includes('v4IndependentJobRuntime(env,taskKey,task.generation)'),'must check the exact task and generation');
 assert.ok(master.includes("['verification','reporting'].includes(saved.checkpoint?.phase)"),'never bypass discovery with a pending job');
 assert.ok(master.includes('!saved.result'),'completed tasks may not be re-executed');
 assert.ok(master.includes('executeBackgroundJob(env,{ticket,lane:rescueLane,stream:true,masterFallback:true})'));
 assert.ok(master.includes("const reportState=await v4IndependentReportingQueue(env,taskKey,task.generation)"));
 assert.ok(master.includes('v4MasterRescueLane(rescueLane,saved.checkpoint,reportState)'));
 const job=route.slice(route.indexOf('async function executeBackgroundJob('),start);
 assert.ok(job.includes('v4MasterFallbackControl(result.status)'));
 assert.ok(job.includes('if(control)return {ok:true,body:control}'),
  'main Workflow passes the control frame through without fabricating model progress');
 const progress=route.slice(route.indexOf("if(suffix==='/progress'){"),route.indexOf('if(activeTaskRoute){'));
 assert.ok(!progress.includes('executeBackgroundJob('),'progress polling stays strictly readonly');
});


test('successful master rescue immediately continues to the next due report while failed work rests',async()=>{
 const {v4MasterFallbackControl}=await import('../functions/api/match-v4/[[path]].js');
 for(const status of ['DONE','CONTINUE','STALE'])
  assert.deepEqual(v4MasterFallbackControl(status),{status:'CONTINUE'},
   'processed jobs must not impose another five-minute sleep before the next candidate');
 for(const status of ['RETRY','EMPTY','FINISHED','DISABLED'])
  assert.deepEqual(v4MasterFallbackControl(status),{status:'CONTINUE',waiting_for_jobs:true},
   'genuinely failing/idle jobs must not hot-loop paid provider calls');
 assert.equal(v4MasterFallbackControl('UNRECOGNIZED'),null);
});


test('master prioritizes the next truthful matching-report wave over a stale optional JD lease',async()=>{
 const {v4MasterRescueLane}=await import('../functions/api/match-v4/[[path]].js');
 const {v4ReportFirstTask}=await import('../functions/_lib/v4-curated-reports.js');
 const rows=[1,2,3,4,5].map(i=>['https://careers.example.cn/jobs/'+i,{company:'测试企业',title:'区域督导'+i,location:'济南'}]);
 const cp={phase:'verification',search_mode:'source_pool',final_target:20,source_stop_target:20,rows,
  matches:[1,2,3].map(i=>({
   research_candidate_url:rows[i-1][0],official_url:rows[i-1][0],
   report_status:'COMPLETE',curated_suitable:true,match_score:80+i,
   reference_jd_kind:'AI_GENERATED_REFERENCE',reference_jd:'参考管理职责',
   reference_jd_basis:'未经官方JD确认',
   research_detail:{score_explanation:'简历相关',comparisons:[{analysis:'经历适配'}]}}))};
 assert.equal(v4MasterRescueLane('verification',cp,{pendingReports:0,completedReports:5}),null,
  'do not spend master transport on verification when accepted reports still need replacements');
 assert.equal(v4MasterRescueLane('verification',cp,{pendingReports:1,completedReports:4}),'verification',
  'while reports are being processed the normal recovery continues');
 assert.equal(v4MasterRescueLane('reporting',cp,{pendingReports:0,completedReports:5}),'reporting',
  'never interfere with urgent reference report recovery');
 assert.equal(v4MasterRescueLane('verification',{...cp,final_target:30,source_stop_target:30},{pendingReports:0,completedReports:5}),'verification',
  'legacy thirty-report Workflow behavior is unchanged');
 const expanded={...cp,source_stop_target:22};
 assert.equal(v4ReportFirstTask(expanded),true,'expanded twenty-report tasks keep reference-first semantics');
 assert.equal(v4MasterRescueLane('verification',expanded,{pendingReports:0,completedReports:5}),null,
  'a second batch is still allowed when genuine new job evidence exists');
});
