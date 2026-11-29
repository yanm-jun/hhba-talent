import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {sha256Hex} from '../functions/_lib/real-auth.js';
import {candidateRevision} from '../functions/_lib/v4-research-pipeline.js';
import {reconcileV4JobWork,claimV4JobWork,finishV4JobWork} from '../functions/_lib/v4-job-work-queue.js';
import {independentJobKey} from '../functions/_lib/v4-job-executor.js';
import {completedV4JobDeltas,referenceV4MaterialPreview,v4IndependentJobRuntime,v4CompactProgress} from '../functions/_lib/v4-independent-job-delivery.js';
const schema=readFileSync(new URL('../d1/20261126_v4_job_work_queue.sql',import.meta.url),'utf8');
const taskKey='b'.repeat(64);
const url=i=>'https://careers.synthetic.cn/jobs/'+i;
const candidate=i=>({company:'匿名测试公司',title:'区域督导'+i,location:'深圳',requirements:'门店管理经验'+i,employer_proof_url:url(i)});
const scored=i=>({research_candidate_url:url(i),official_url:url(i),company:'匿名测试公司',title:'区域督导'+i,
 location:'深圳',source_type:'站外官方招聘',match_score:80+i,jd_source_status:'VERIFIED_JD',evidence_status:'VERIFIED_FULL_JD',
 score_evidence_status:'GROUNDED_JD_RESUME_QUOTES',evidence_excerpt:'有工作经历',report_status:'RETRY_PENDING'});
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(schema);
 const db={prepare(sql){return {bind(...args){return {
  async all(){return {results:sqlite.prepare(sql).all(...args)}},
  async first(){return sqlite.prepare(sql).get(...args)},
  async run(){const r=sqlite.prepare(sql).run(...args);return {success:true,meta:{changes:Number(r.changes)}}}
 }}}},async batch(stmts){return Promise.all(stmts.map(x=>x.run()))}};
 return {db,sqlite,env:{HHBA_PNVS_AUTH_DB:db}};
}
test('authenticated independent result reads are paginated by lossless composite cursor even when many jobs complete in the same millisecond',async()=>{
 const {db,sqlite,env}=fixture(),rows=[1,2,3].map(i=>[url(i),candidate(i)]);
 const checkpoint={phase:'verification',rows,matches:[],processedEarlier:[],processedEvidence:[]};
 await reconcileV4JobWork(db,taskKey,0,checkpoint,{now:500});
 for(let i=0;i<3;i++){
  const claimed=await claimV4JobWork(db,taskKey,0,'verification',{now:600+i*10,owner:'worker-'+i});
  assert.ok(claimed);
  assert.equal(await finishV4JobWork(db,claimed,{now:1000}),true);
 }
 const entries=sqlite.prepare("SELECT lane,job_key,revision FROM hhba_v4_job_work_queue ORDER BY job_key").all(),reads=new Map();
 reads.set(taskKey,{generation:0,checkpoint});
 for(const entry of entries){
  const row=await Promise.all(rows.map(async ([u])=>({url:u,key:await sha256Hex('HHBA_V4_JOB_WORK:'+taskKey+':'+u)})));
  const ix=row.findIndex(x=>x.key===entry.job_key);
  assert.ok(ix>=0);
  const resultKey=await independentJobKey(taskKey,0,entry.lane,entry.job_key,entry.revision);
  reads.set(resultKey,{kind:'V4_INDEPENDENT_JOB_V1',complete:true,lane:entry.lane,generation:0,revision:entry.revision,source_url:row[ix].url,job:scored(ix+1)});
 }
 const read=async(_env,key)=>reads.get(key)||null;
 const first=await completedV4JobDeltas(env,taskKey,0,null,{read,pageSize:2});
 assert.equal(first.jobs.length,2);assert.equal(first.more,true);
 assert.equal(first.cursor.ms,1000);
 const next=await completedV4JobDeltas(env,taskKey,0,first.cursor,{read,pageSize:2});
 assert.equal(next.jobs.length,1);assert.equal(next.more,false);
 const again=await completedV4JobDeltas(env,taskKey,0,next.cursor,{read,pageSize:2});
 assert.equal(again.jobs.length,0);
 assert.equal(new Set([...first.jobs,...next.jobs].map(j=>j.research_candidate_url)).size,3);
 assert.equal(JSON.stringify([...first.jobs,...next.jobs]).includes('b'.repeat(64)),false,'task key remains private');
 // A changed JD revision must not leak the previous saved result.
 const revised={...checkpoint,rows:[[url(1),{...candidate(1),requirements:'全新招聘要求'}],...checkpoint.rows.slice(1)]};
 reads.set(taskKey,{generation:0,checkpoint:revised});
 const full=await completedV4JobDeltas(env,taskKey,0,null,{read,pageSize:12});
 assert.equal(full.jobs.length,2,'a stale source revision is excluded even though its D1 state was completed');
});
test('progress payload omits unchanged large arrays but preserves heartbeat and returns full snapshots on rejoin',()=>{
 const jobs=Array.from({length:500},(_,i)=>({official_url:url(i)}));
 const p={jobs,job_events:[{seq:1,kind:'candidate',url:url(1),at:1}],
  stage:'reading',execution:{worker_seen_at:123},delivery_stamp:{phase_started_at:400,version:5}};
 const compact=v4CompactProgress(p,'400:5');
 assert.equal(compact.jobs,undefined);assert.equal(compact.job_events,undefined);
 assert.deepEqual(compact.execution,p.execution);assert.equal(compact.stage,'reading');
 assert.equal(v4CompactProgress(p,'400:4'),p,'new evidence sends a full authoritative snapshot');
 assert.equal(v4CompactProgress(p,''),p,'new tab or reconnect receives the complete current evidence');
});
test('managed matching route gates job deltas through authenticated task and exact generation',()=>{
 const route=readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 const client=readFileSync(new URL('../src/services/resumeMatch.ts',import.meta.url),'utf8');
 assert.ok(route.includes('await assertSessionTaskActive(env,session,body.task_id,body.research_generation??0)'));
 assert.ok(route.includes('body?.job_delta===true&&input.managed&&v4JobExecutorEnabled(env)'));
 assert.ok(route.includes('completedV4JobDeltas(env,input.taskKey,generation,body.job_cursor)'));
 assert.ok(client.includes('liveCandidates.snapshot(completed.jobs)'));
 assert.ok(client.includes('job_cursor:completedCursor'));
 assert.ok(client.includes('progress_stamp:lastDeliveryStamp'));
});


test('first independently completed AI report reaches authenticated polling without official JD or global rank',async()=>{
 const {db,env}=fixture(),candidateRow=candidate(1),target=url(1);
 const cp={phase:'research',search_mode:'source_pool',source_stop_target:20,final_target:20,
  rows:[[target,candidateRow]],matches:[],processedEarlier:[],processedEvidence:[]};
 await reconcileV4JobWork(db,taskKey,0,cp,{now:500});
 const claim=await claimV4JobWork(db,taskKey,0,'reporting',{now:600,owner:'reference-first'});
 assert.ok(claim);
 assert.equal(await finishV4JobWork(db,claim,{now:700}),true);
 const resultKey=await independentJobKey(taskKey,0,'reporting',claim.job_key,claim.revision);
 const reference={...scored(1),source_type:'站外招聘职位',jd_source_status:undefined,score_evidence_status:undefined,
  curated_suitable:true,match_score:86,reference_jd_kind:'AI_GENERATED_REFERENCE',
  reference_jd:'AI 参考岗位详情',reference_jd_basis:'仅依据岗位方向推断',
  evidence_score_status:'AI_REFERENCE_JD_SCORED',report_status:'COMPLETE',
  research_detail:{score_explanation:'简历事实与参考职责逐项对比',comparisons:[]}};
 const files=new Map([[taskKey,{generation:0,checkpoint:cp}],[resultKey,{kind:'V4_INDEPENDENT_JOB_V1',
  complete:true,generation:0,lane:'reporting',revision:claim.revision,source_url:target,job:reference}]]);
 const read=async(_env,key)=>files.get(key)||null;
 const first=await completedV4JobDeltas(env,taskKey,0,null,{read});
 assert.equal(first.jobs.length,1,'first reference report arrives while source verification is unfinished');
 assert.equal(first.jobs[0].report_status,'COMPLETE');
 assert.equal(first.jobs[0].jd_source_status,undefined);
 assert.equal((await completedV4JobDeltas(env,taskKey,0,first.cursor,{read})).jobs.length,0);
 files.set(taskKey,{generation:0,checkpoint:{...cp,rows:[[target,{...candidateRow,requirements:'new revision'}]]}});
 assert.equal((await completedV4JobDeltas(env,taskKey,0,null,{read})).jobs.length,0,
  'changing the source revision invalidates a stale reference without leaking it');
});

test('cursor cannot advance past a committed row whose encrypted result is temporarily unreadable',async()=>{
 const {db,sqlite,env}=fixture(),rows=[1,2].map(i=>[url(i),candidate(i)]);
 const checkpoint={phase:'verification',rows,matches:[],processedEarlier:[],processedEvidence:[]};
 await reconcileV4JobWork(db,taskKey,7,checkpoint,{now:500});
 for(let i=0;i<2;i++){
  const claim=await claimV4JobWork(db,taskKey,7,'verification',{owner:'wait-'+i,now:600+i});
  assert.ok(claim);
  assert.equal(await finishV4JobWork(db,claim,{now:1000}),true);
 }
 const entries=sqlite.prepare("SELECT lane,job_key,revision FROM hhba_v4_job_work_queue ORDER BY updated_at_ms,lane,job_key").all();
 const files=new Map([[taskKey,{generation:7,checkpoint}]]);
 for(const entry of entries){
  const links=await Promise.all(rows.map(async([u])=>({url:u,key:await sha256Hex('HHBA_V4_JOB_WORK:'+taskKey+':'+u)})));
  const n=links.findIndex(x=>x.key===entry.job_key);
  const key=await independentJobKey(taskKey,7,entry.lane,entry.job_key,entry.revision);
  files.set(key,{kind:'V4_INDEPENDENT_JOB_V1',complete:true,lane:entry.lane,generation:7,
   revision:entry.revision,source_url:links[n].url,job:scored(n+1)});
 }
 const firstKey=await independentJobKey(taskKey,7,entries[0].lane,entries[0].job_key,entries[0].revision);
 const delayed=files.get(firstKey);files.delete(firstKey);
 const read=async(_env,id)=>files.get(id)||null;
 const first=await completedV4JobDeltas(env,taskKey,7,null,{read,pageSize:2});
 assert.deepEqual(first.cursor,{ms:0,lane:'',key:''},'do not acknowledge unreadable first result');
 assert.equal(first.jobs.length,0);
 assert.equal(first.more,true,'caller must keep polling the same composite cursor');
 assert.equal(first.blocked,true,'consumer backs off instead of hammering unreadable R2 sidecar');
 files.set(firstKey,delayed);
 const ready=await completedV4JobDeltas(env,taskKey,7,first.cursor,{read,pageSize:2});
 assert.equal(ready.jobs.length,2,'both records are delivered after the first result becomes readable');
 assert.equal(ready.blocked,false);
 assert.ok(ready.cursor.ms>=1000);
 assert.equal((await completedV4JobDeltas(env,taskKey,7,ready.cursor,{read})).jobs.length,0);
});

test('reviewed reference material is readable before scoring, without a completed-report claim or exposing private checkpoint',async()=>{
 const {db,env}=fixture(),target=url(1),candidateRow=candidate(1);
 const cp={phase:'research',search_mode:'source_pool',source_stop_target:20,final_target:20,
  rows:[[target,candidateRow]],matches:[],processedEarlier:[],processedEvidence:[]};
 await reconcileV4JobWork(db,taskKey,0,cp,{now:500});
 const claim=await claimV4JobWork(db,taskKey,0,'reporting',{now:600,owner:'first-reference'});
 assert.ok(claim);
 // A valid materials review may finish before personal score evidence passes.
 assert.equal(await finishV4JobWork(db,claim,{now:601,completed:false,error:'AI_REPORT_NOT_READY'}),true);
 const key=await independentJobKey(taskKey,0,'reporting',claim.job_key,claim.revision);
 const privateMaterial={...scored(1),research_candidate_url:target,match_score:null,report_status:'UNAVAILABLE',
  reference_jd_kind:'AI_GENERATED_REFERENCE',reference_jd:'经审核的岗位研究资料',
  reference_jd_basis:'依据岗位名称，未核实公司要求',private_resume_text:'非常敏感的简历原文'};
 const files=new Map([[taskKey,{generation:0,checkpoint:cp,private_resume_text:'绝不能输出'}],
  [key,{kind:'V4_INDEPENDENT_JOB_V1',generation:0,lane:'reporting',job_key:claim.job_key,
   revision:claim.revision,source_url:target,reference_first:true,complete:false,
   job:privateMaterial,checkpoint:{matches:[privateMaterial],resume:'秘密'}}]]);
 const read=async(_env,id)=>files.get(id)||null;
 const materials=await referenceV4MaterialPreview(env,taskKey,0,{read});
 assert.equal(materials.length,1);
 assert.equal(materials[0].reference_jd,'经审核的岗位研究资料');
 assert.equal(materials[0].match_score,null);
 assert.equal(materials[0].report_status,'UNAVAILABLE','cannot impersonate a complete score report');
 assert.equal(JSON.stringify(materials).includes('秘密'),false);
 assert.equal(JSON.stringify(materials).includes('非常敏感'),false);
 assert.deepEqual((await completedV4JobDeltas(env,taskKey,0,null,{read})).jobs,[],
  'unscored dossier is never considered a completed report');
 // Old or forged revisions cannot disclose material after the candidate changes.
 const revised={...cp,rows:[[target,{...candidateRow,requirements:'新的岗位细节'}]]};
 files.set(taskKey,{generation:0,checkpoint:revised});
 assert.deepEqual(await referenceV4MaterialPreview(env,taskKey,0,{read}),[]);
 files.set(taskKey,{generation:1,checkpoint:cp});
 assert.deepEqual(await referenceV4MaterialPreview(env,taskKey,0,{read}),[]);
});
test('material reads require authenticated match endpoint and never create provider calls',()=>{
 const route=readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 const client=readFileSync(new URL('../src/services/resumeMatch.ts',import.meta.url),'utf8');
 const view=readFileSync(new URL('../src/components/ReportFirstMatchExperience.tsx',import.meta.url),'utf8');
 assert.match(route,/assertSessionTaskActive\(env,session,body.task_id,body.generation\)/);
 assert.match(route,/body\.material_probe===true/);
 assert.match(route,/referenceV4MaterialPreview\(env,input.taskKey,generation\)/);
 assert.match(client,/Date\.now\(\)-lastMaterialProbeAt>=15000/,'no costlier than one check per 15 seconds per active browser');
 assert.match(client,/liveCandidates\.snapshot\(completed\.materials\)/);
 assert.match(view,/data-hhba-material-ready="true"/);
 assert.match(view,/完整匹配报告仍未完成/);
 assert.match(view,/不把未确认的信息当成事实/);
});


test('sleeping discovery master still reports real independent leases, not a fabricated heartbeat',async()=>{
 const {db,sqlite,env}=fixture();
 const cp={phase:'research',search_mode:'source_pool',source_stop_target:20,final_target:20,
  rows:[[url(1),candidate(1)]],matches:[],processedEarlier:[],processedEvidence:[]};
 await reconcileV4JobWork(db,taskKey,0,cp,{now:190000});
 const claimed=await claimV4JobWork(db,taskKey,0,'reporting',{now:200000,owner:'report-real'});
 assert.ok(claimed);
 const active=await v4IndependentJobRuntime(env,taskKey,0,{now:210000});
 assert.equal(active.active,1,'a currently leased and refreshed reporting job proves live worker activity');
 assert.equal(active.refreshed_at,200000,'the exact D1 timestamp, not the UI poll time, is reported');
 assert.ok(active.outstanding>=1);
 const stale=await v4IndependentJobRuntime(env,taskKey,0,{now:355001});
 assert.equal(stale.active,0,'a lease without recent renewal is NOT evidence of a live worker');
 assert.equal(stale.refreshed_at,0,'do not invent fresh heartbeat for an expired worker');
 assert.equal(await finishV4JobWork(db,claimed,{now:220000,completed:false,error:'AI_REPORT_NOT_READY'}),true);
 const cooled=await v4IndependentJobRuntime(env,taskKey,0,{now:230000});
 assert.equal(cooled.active,0,'waiting for retry must not be displayed as active AI processing');
 assert.ok(cooled.outstanding>=1,'the preserved task remains in the queue');
 assert.equal(await v4IndependentJobRuntime(env,'not-a-task-key',0,{now:230000}),null);
 sqlite.close();
});
test('authenticated CV-free /progress probes actually reach material and runtime readers',()=>{
 const route=readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 const client=readFileSync(new URL('../src/services/resumeMatch.ts',import.meta.url),'utf8');
 const view=readFileSync(new URL('../src/components/ReportFirstMatchExperience.tsx',import.meta.url),'utf8');
 assert.match(route,/await assertSessionTaskActive\(env,session,body\.task_id,body\.generation\)/);
 assert.match(route,/material_probe:body\.material_probe===true,job_runtime_probe:body\.job_runtime_probe===true/);
 assert.match(route,/referenceV4MaterialPreview\(env,input\.taskKey,generation\)/);
 assert.match(route,/v4IndependentJobRuntime\(env,input\.taskKey,generation\)/);
 assert.match(client,/material_probe:materialProbe,job_runtime_probe:jobRuntimeProbe/);
 assert.match(client,/Date\.now\(\)-lastJobRuntimeProbeAt>=15000/);
 assert.match(client,/independent_worker_seen_at:lastIndependentSeenAt/);
 assert.match(view,/const lastRealHeartbeat=Math\.max\(execution\?\.worker_seen_at\|\|0,independentSeenAt\)/);
});


test('same-origin recovery requires due work and no live or recently refreshed leases',async()=>{
 const {db,sqlite,env}=fixture();
 const cp={phase:'research',search_mode:'source_pool',source_stop_target:20,final_target:20,
  rows:[[url(1),candidate(1)]],matches:[],processedEarlier:[],processedEvidence:[]};
 await reconcileV4JobWork(db,taskKey,0,cp,{now:1000});
 assert.equal((await v4IndependentJobRuntime(env,taskKey,0,{now:2000})).recovery_lane,null);
 assert.equal((await v4IndependentJobRuntime(env,taskKey,0,{now:122000})).recovery_lane,'reporting');
 const report=await claimV4JobWork(db,taskKey,0,'reporting',{now:122000,leaseMs:300000,owner:'original-worker'});
 assert.ok(report);
 assert.equal((await v4IndependentJobRuntime(env,taskKey,0,{now:300000})).recovery_lane,null,
  'stale heartbeat is not permission to steal an unexpired lease');
 assert.equal((await v4IndependentJobRuntime(env,taskKey,0,{now:422001})).recovery_lane,'reporting');
 const recovered=await claimV4JobWork(db,taskKey,0,'reporting',{now:422001,owner:'browser-recovery'});
 assert.ok(recovered);
 assert.equal(recovered.job_key,report.job_key);
 assert.equal((await v4IndependentJobRuntime(env,taskKey,0,{now:422002})).recovery_lane,null);
 assert.equal((await v4IndependentJobRuntime(env,taskKey,1,{now:500000})).recovery_lane,null);
 sqlite.close();
});
test('browser recovery is separate from progress, uses authenticated original task and existing job executor',()=>{
 const route=readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 const client=readFileSync(new URL('../src/services/resumeMatch.ts',import.meta.url),'utf8');
 const recovery=route.slice(route.indexOf("if(suffix==='/recover-job'){"),route.indexOf("if(suffix==='/progress'){"));
 assert.ok(recovery.includes('assertSessionTaskActive(env,session,body.task_id,body.generation)'));
 assert.ok(recovery.includes("view.status!=='PENDING'"));
 assert.ok(recovery.includes('if(!runtime?.recovery_lane)'));
 assert.ok(recovery.includes('executeBackgroundJob(env,{ticket,lane:runtime.recovery_lane,stream:true})'));
 assert.ok(client.includes("EFFECTIVE_API+'/recover-job'"));
 assert.ok(client.includes('!recoveryInFlight&&Date.now()-lastRecoveryAt>=60000'));
});


test('reporting can run out after five candidates while verification continues, and matching safely resumes discovery',async()=>{
 const {v4IndependentReportingQueue}=await import('../functions/_lib/v4-job-executor.js');
 const {v4PlanReferenceReplenishment,v4ReportFirstTask}=await import('../functions/_lib/v4-curated-reports.js');
 const {desiredV4JobWork}=await import('../functions/_lib/v4-job-work-queue.js');
 const {db,sqlite,env}=fixture();
 env.HHBA_V4_JOB_EXECUTOR_ENABLED='1';
 env.HHBA_V4_JOB_QUEUE_ENABLED='1';
 const rows=[1,2,3,4,5].map(i=>[url(i),candidate(i)]);
 const references=[1,2,3].map(i=>({
  research_candidate_url:url(i),official_url:url(i),company:'匿名测试公司',title:'区域督导'+i,location:'深圳',
  source_type:'站外招聘职位',reference_jd_kind:'AI_GENERATED_REFERENCE',
  reference_jd:'岗位方向：区域销售管理',reference_jd_basis:'未核实企业JD，仅供职业方向参考',
  match_score:80+i,curated_suitable:true,report_status:'COMPLETE',
  research_detail:{score_explanation:'简历有区域督导经验',comparisons:[{analysis:'经历相关'}]}}));
 const cp={phase:'verification',search_mode:'source_pool',source_stop_target:20,final_target:20,
  rows,matches:references,processedEarlier:[],processedEvidence:[]};
 await reconcileV4JobWork(db,taskKey,3,cp,{now:1000});
 sqlite.prepare("UPDATE hhba_v4_job_work_queue SET state='COMPLETED' WHERE lane='reporting'").run();
 const pending=await v4IndependentReportingQueue(env,taskKey,3);
 assert.deepEqual(pending,{pendingReports:0,completedReports:5});
 assert.equal(sqlite.prepare("SELECT count(*) AS n FROM hhba_v4_job_work_queue WHERE lane='verification' AND state='PENDING'").get().n,5);
 const backfill=v4PlanReferenceReplenishment(cp,pending);
 assert.ok(backfill,'do not wait for independent official-JD verification to unblock new resume matches');
 assert.equal(backfill.phase,'research');
 assert.equal(backfill.source_stop_target,22,'replace unsuitable candidates while preserving the 20-report goal');
 assert.equal(v4ReportFirstTask(backfill),true,
  'replenishment must never disable the early-reference lane when expanding beyond twenty concrete candidates');
 const nextWork=await desiredV4JobWork(taskKey,3,backfill);
 assert.equal(nextWork.filter(x=>x.lane==='reporting').length,5,
  'all five already known sources retain their independent reference-first report work');
 assert.equal(v4ReportFirstTask({...backfill,source_stop_target:37}),true,
  'a later forty-role search wave still delivers 20 resume-fit reference reports');
 assert.equal(v4ReportFirstTask({...backfill,final_target:30}),false,
  'old thirty-report users remain on their original execution contract');
 assert.deepEqual(backfill.priorState.matches,references,'prior valid AI reports are carried into the next discovery wave');
 assert.equal(backfill.rows.length,5);
 assert.equal(v4PlanReferenceReplenishment({...backfill,phase:'verification'},pending),null,
  'without new evidence an unchanged second wave must not spin/duplicate AI calls');
 assert.equal(v4PlanReferenceReplenishment({...cp,matches:[...references,...[4,5].map(i=>({...references[0],official_url:url(i),research_candidate_url:url(i)}))]}, {pendingReports:1,completedReports:4}),null,
  'still-pending report work must finish before deciding to backfill');
 const old={...cp,source_stop_target:30,final_target:30};
 assert.equal(v4PlanReferenceReplenishment(old,pending),null,
  'previous 30-report tasks must preserve their original contract');
 assert.equal(v4PlanReferenceReplenishment(cp,{pendingReports:0,completedReports:0}),null,
  'never backfill before an independently processed first report');
 const route=readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 const matcher=readFileSync(new URL('../functions/_lib/simple-match-v4.js',import.meta.url),'utf8');
 assert.match(route,/researchEnv\.__v4IndependentReportingQueue=await v4IndependentReportingQueue\(env,input\.taskKey,input\.generation\|\|0\)/);
 assert.ok(matcher.indexOf('v4PlanReferenceReplenishment(checkpoint,env.__v4IndependentReportingQueue)')<
  matcher.indexOf("if(independentExecutor&&!pipelineChild&&checkpoint&&['verification','reporting'].includes(checkpoint.phase)&&env.__v4IndependentPending>0)"),
  'reference candidate replenishment must run before the optional JD lane wait');
 sqlite.close();
});
