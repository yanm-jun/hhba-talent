import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {candidateRevision} from '../functions/_lib/v4-research-pipeline.js';
import {desiredV4JobWork,reconcileV4JobWork,claimV4JobWork,renewV4JobWork,finishV4JobWork,v4JobRetryDelayMs,clearV4JobWork} from '../functions/_lib/v4-job-work-queue.js';
const sql=readFileSync(new URL('../d1/20261126_v4_job_work_queue.sql',import.meta.url),'utf8');
const taskKey='a'.repeat(64);
const url='https://careers.employer.cn/jobs/123';
const source=()=>({company:'测试企业',title:'区域运营',location:'北京',employer_proof_url:url,requirements:'真实岗位'});
const scored=()=>({official_url:url,company:'测试企业',title:'区域运营',location:'北京',
 source_type:'站外官方招聘',curated_suitable:true,match_score:86,
 jd_source_status:'VERIFIED_JD',evidence_status:'VERIFIED_FULL_JD',score_evidence_status:'GROUNDED_JD_RESUME_QUOTES',evidence_excerpt:'真实岗位要求'});
function fixture(){
 const local=new DatabaseSync(':memory:');local.exec(sql);
 const db={prepare(q){return {bind(...args){return {
  async all(){return {results:local.prepare(q).all(...args)}},
  async run(){const r=local.prepare(q).run(...args);return {success:true,meta:{changes:Number(r.changes)}}}
 }}}},
 async batch(statements){return Promise.all(statements.map(s=>s.run()))}};
 return {local,db};
}
test('encrypted-checkpoint-derived work contains no plaintext employer or job URLs',async()=>{
 const checkpoint={phase:'reporting',globalRankState:{done:true},globalOrder:[url],rows:[[url,source()]],processedEarlier:[],processedEvidence:[],matches:[scored()]};
 const tasks=await desiredV4JobWork(taskKey,0,checkpoint);
 assert.equal(tasks.length,2);
 assert.deepEqual(tasks.map(x=>x.lane),['verification','reporting']);
 for(const row of tasks){assert.match(row.job_key,/^[a-f0-9]{64}$/);assert.match(row.revision,/^[a-f0-9]{64}$/);}
 assert.ok(!JSON.stringify(tasks).includes(url));
 assert.ok(!JSON.stringify(tasks).includes('测试企业'));
});
test('D1 job claims are atomic, generation fenced and expire for safe automatic pickup',async()=>{
 const {db,local}=fixture(),checkpoint={phase:'reporting',globalRankState:{done:true},globalOrder:[url],rows:[[url,source()]],processedEarlier:[],processedEvidence:[],matches:[scored()]};
 assert.deepEqual(await reconcileV4JobWork(db,taskKey,0,checkpoint,{now:1000}),{available:true,work:2,createdOrUpdated:2,invalidated:0,remaining:0});
 const claim=await claimV4JobWork(db,taskKey,0,'verification',{now:1100,owner:'owner-A',leaseMs:15000});
 assert.ok(claim);assert.equal(claim.attempts,1);
 assert.equal(await claimV4JobWork(db,taskKey,0,'verification',{now:1200,owner:'owner-B'}),null);
 assert.equal(await renewV4JobWork(db,{...claim,owner:'other'},{now:1300}),false);
 assert.equal(await finishV4JobWork(db,{...claim,owner:'other'},{now:1300}),false);
 assert.equal(await renewV4JobWork(db,claim,{now:1400,leaseMs:15000}),true);
 assert.equal(await claimV4JobWork(db,taskKey,1,'verification',{now:1600}),null);
 assert.equal(await claimV4JobWork(db,taskKey,0,'verification',{now:16399,owner:'owner-C'}),null);
 const recovered=await claimV4JobWork(db,taskKey,0,'verification',{now:16401,owner:'owner-C'});
 assert.ok(recovered);assert.equal(recovered.attempts,2);
 assert.equal(await finishV4JobWork(db,claim,{now:16403}),false);
 assert.equal(await finishV4JobWork(db,recovered,{now:16404}),true);
 assert.equal(await claimV4JobWork(db,taskKey,0,'verification',{now:16500}),null);
 assert.equal(local.prepare("SELECT state FROM hhba_v4_job_work_queue WHERE lane='verification'").get().state,'COMPLETED');
});
test('Cloudflare resource safety: atomic job lease admission waits instead of overloading second research round',async()=>{
 const {db,local}=fixture();
 const urls=Array.from({length:5},(_,i)=>url+'/admission-'+i);
 const cp={phase:'research',rows:urls.map(u=>[u,{...source(),employer_proof_url:u}]),processedEarlier:[],processedEvidence:[],matches:[]};
 await reconcileV4JobWork(db,taskKey,0,cp,{now:1000});
 const one=await claimV4JobWork(db,taskKey,0,'verification',{now:1100,owner:'worker-1'});
 const two=await claimV4JobWork(db,taskKey,0,'verification',{now:1101,owner:'worker-2'});
 assert.ok(one&&two);
 assert.equal(await claimV4JobWork(db,taskKey,0,'verification',{now:1102,owner:'worker-3'}),null,
  'extra job request is cheap and deferred while two unrelated jobs run');
 assert.equal(local.prepare("SELECT COUNT(*) AS n FROM hhba_v4_job_work_queue WHERE state='LEASED'").get().n,2);
 assert.equal(local.prepare("SELECT COUNT(*) AS n FROM hhba_v4_job_work_queue WHERE state='PENDING'").get().n,3,
  'no research records are discarded because of temporary Cloudflare pressure');
 assert.equal(await finishV4JobWork(db,one,{now:1150,completed:true}),true);
 const three=await claimV4JobWork(db,taskKey,0,'verification',{now:1151,owner:'worker-3'});
 assert.ok(three,'a released slot admits the next waiting job without a new search');
 assert.equal(local.prepare("SELECT COUNT(*) AS n FROM hhba_v4_job_work_queue WHERE state='LEASED'").get().n,2);
 // Expired leases no longer count against active concurrency.
 const afterExpiry=await claimV4JobWork(db,taskKey,0,'verification',{now:310000,owner:'worker-after-expiry'});
 assert.ok(afterExpiry,'expired jobs are eligible for safe recovery without an artificial task cap');
});

test('later source revisions invalidate an old lease without falsely carrying over a score',async()=>{
 const {db,local}=fixture(),original={phase:'verification',rows:[[url,source()]],processedEarlier:[],processedEvidence:[],matches:[]};
 await reconcileV4JobWork(db,taskKey,0,original,{now:1000});
 const leased=await claimV4JobWork(db,taskKey,0,'verification',{now:1001,owner:'old'});
 const changed={...original,rows:[[url,{...source(),requirements:'新的真实要求'}]]};
 const updated=await reconcileV4JobWork(db,taskKey,0,changed,{now:1002});
 assert.equal(updated.createdOrUpdated,1);
 assert.equal(await finishV4JobWork(db,leased,{now:1003}),false);
 const fresh=await claimV4JobWork(db,taskKey,0,'verification',{now:1004,owner:'new'});
 assert.ok(fresh);assert.notEqual(fresh.revision,leased.revision);
 assert.equal(fresh.attempts,1,'a revised JD invalidates the old failure history');
 await finishV4JobWork(db,fresh,{now:1005});
 const recheck={...changed,processedEarlier:[url],processedEvidence:[[url,candidateRevision(changed.rows[0][1])]]};
 await reconcileV4JobWork(db,taskKey,0,recheck,{now:1006});
 assert.equal(local.prepare("SELECT state FROM hhba_v4_job_work_queue WHERE lane='verification'").get().state,'COMPLETED');
 assert.equal(await clearV4JobWork(db,taskKey,0),true);
 assert.equal(local.prepare('SELECT COUNT(*) AS n FROM hhba_v4_job_work_queue').get().n,0);
});
test('queue synchronization is revision-aware, incremental and does not re-run unchanged jobs',async()=>{
 const {db,local}=fixture(),cp={phase:'reporting',globalRankState:{done:true},globalOrder:[url],rows:[[url,source()]],processedEarlier:[],processedEvidence:[],matches:[scored()]};
 const first=await reconcileV4JobWork(db,taskKey,4,cp,{now:2000,maxChanges:1});
 assert.equal(first.remaining,1);
 const second=await reconcileV4JobWork(db,taskKey,4,cp,{now:2001,maxChanges:1});
 assert.equal(second.remaining,0);
 const unchanged=await reconcileV4JobWork(db,taskKey,4,cp,{now:2002});
 assert.equal(unchanged.createdOrUpdated,0);
 assert.equal(local.prepare('SELECT COUNT(*) AS n FROM hhba_v4_job_work_queue').get().n,2);
});
test('queue remains disabled unless Cloudflare explicitly enables the migration-backed feature',async()=>{
 const {v4JobWorkQueueEnabled}=await import('../functions/_lib/v4-job-work-queue.js');
 assert.equal(v4JobWorkQueueEnabled({}),false);
 assert.equal(v4JobWorkQueueEnabled({HHBA_V4_JOB_QUEUE_ENABLED:'1',HHBA_PNVS_AUTH_DB:{prepare(){}}}),true);
 const route=readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 assert.match(route,/await saveMatchTask\(env,input\.taskKey,\{checkpoint:result\.checkpoint/);
 assert.match(route,/if\(input\.background&&v4JobWorkQueueEnabled\(env\)\)/);
 assert.match(route,/await enqueueEarlyVerification\(result\.checkpoint,\{force:true\}\)/);
 assert.match(route,/await enqueueEarlyVerification\(state\.checkpoint\)/);
 assert.match(route,/await reconcileV4JobWork\(env\.HHBA_PNVS_AUTH_DB,input\.taskKey,input\.generation\|\|0,checkpoint\)/);
 assert.match(route,/const lane=checkpoint\.phase==='reporting'\?'reporting':'verification'/);
 assert.match(route,/stageWorkflowSignal\(env,input\.backgroundTicket,\{lane\}\)/);
});

test('report queue cannot launch 500 long reports before global AI ranking confirms the top fifty',async()=>{
 const {db}=fixture(),cp={phase:'verification',rows:[[url,source()]],processedEarlier:[],matches:[scored()]};
 const preliminary=await desiredV4JobWork(taskKey,0,cp);
 assert.deepEqual(preliminary.map(x=>x.lane),['verification']);
 const selected=await desiredV4JobWork(taskKey,0,{...cp,phase:'reporting',globalRankState:{done:true},globalOrder:[url]});
 assert.deepEqual(selected.map(x=>x.lane),['verification','reporting']);
 await reconcileV4JobWork(db,taskKey,0,cp);
 assert.equal(await claimV4JobWork(db,taskKey,0,'reporting'),null);
});

test('each batch eventually admits all 500 verified research candidates without losing earlier queue rows',async()=>{
 const {db,local}=fixture();
 const urls=Array.from({length:500},(_,i)=>url+'/complete-queue-'+String(i+1).padStart(4,'0'));
 const cp={phase:'verification',rows:urls.map(u=>[u,{...source(),employer_proof_url:u}]),processedEarlier:[],processedEvidence:[],matches:[]};
 let last=501,cycles=0;
 for(;cycles<20;cycles++){
  const state=await reconcileV4JobWork(db,taskKey,0,cp,{now:1000+cycles,maxChanges:40});
  assert.equal(state.work,500);
  assert.ok(state.remaining<last,'every idle pass drains another 40-item page');
  assert.ok(state.createdOrUpdated<=40);
  last=state.remaining;
  if(state.remaining===0)break;
 }
 assert.equal(cycles,12,'500 candidates take 13 bounded D1 batches of 40');
 assert.equal(local.prepare('SELECT COUNT(*) AS n FROM hhba_v4_job_work_queue').get().n,500);
 assert.equal(local.prepare("SELECT COUNT(*) AS n FROM hhba_v4_job_work_queue WHERE state='PENDING'").get().n,500);
 const unchanged=await reconcileV4JobWork(db,taskKey,0,cp,{now:2000});
 assert.equal(unchanged.createdOrUpdated,0,'fully reconciled jobs never repeat their insert');
 const route=readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 const entry=route.indexOf('const merged=await mergeIndependentV4Jobs(');
 const sync=route.indexOf('const queue=await reconcileV4JobWork(',entry);
 const pending=route.indexOf('researchEnv.__v4IndependentPending=await pendingIndependentV4Work(');
 assert.ok(entry>0&&sync>entry&&pending>sync,'queue is incrementally reconciled before any phase decides that independent work is done');
});
test('failed verification jobs cool down durably instead of permanently disappearing at three errors',async()=>{
 const {db,local}=fixture(),cp={phase:'verification',rows:[[url,source()]],processedEarlier:[],processedEvidence:[],matches:[]};
 await reconcileV4JobWork(db,taskKey,0,cp,{now:1000});
 for(let i=0;i<5;i++){
  const now=1000+i*100;
  const claim=await claimV4JobWork(db,taskKey,0,'verification',{now,owner:'continuation-'+i});
  assert.ok(claim,'productive model research remains schedulable');
  assert.equal(await finishV4JobWork(db,claim,{now:now+1,completed:false,continued:true}),true);
 }
 assert.equal(local.prepare("SELECT attempts FROM hhba_v4_job_work_queue WHERE lane='verification'").get().attempts,0);
 let eligibleAt=2000;
 for(let i=1;i<=4;i++){
  const claim=await claimV4JobWork(db,taskKey,0,'verification',{now:eligibleAt,owner:'failed-'+i});
  assert.ok(claim,'failed jobs remain recoverable after repeated independent errors');
  assert.equal(claim.attempts,i);
  const failedAt=eligibleAt+1;
  assert.equal(await finishV4JobWork(db,claim,{now:failedAt,completed:false}),true);
  const delay=v4JobRetryDelayMs(i);
  assert.equal(local.prepare("SELECT lease_until_ms FROM hhba_v4_job_work_queue WHERE lane='verification'").get().lease_until_ms,failedAt+delay);
  assert.equal(await claimV4JobWork(db,taskKey,0,'verification',{now:failedAt+delay-1}),null,'backoff blocks hot-looping and paid duplicate requests');
  eligibleAt=failedAt+delay;
 }
 assert.equal(v4JobRetryDelayMs(99),300000,'transient repeated failures recover within five minutes');
 assert.equal(v4JobRetryDelayMs(99,'AI_PROVIDER_RATE_LIMITED'),600000);
 assert.equal(v4JobRetryDelayMs(99,'AI_EDGE_DAILY_LIMIT'),3600000);
 assert.equal(local.prepare("SELECT state FROM hhba_v4_job_work_queue WHERE lane='verification'").get().state,'PENDING');
});


test('bounded reconciliation can enqueue 500 jobs then the ranked top 50 without full-pool rehashing on each pass',async()=>{
 const {db,local}=fixture();
 const urls=Array.from({length:500},(_,i)=>url+'/large-'+String(i+1).padStart(4,'0'));
 const rows=urls.map(u=>[u,{...source(),employer_proof_url:u}]);
 const ranked=urls.slice(440,490);
 const cp={phase:'reporting',rows,processedEarlier:[],processedEvidence:[],
  globalRankState:{done:true},globalOrder:ranked,
  matches:ranked.map(u=>({...scored(),official_url:u,research_candidate_url:u}))};
 let remaining=Infinity;
 for(let i=0;i<20;i++){
  const next=await reconcileV4JobWork(db,taskKey,0,cp,{now:1000+i,maxChanges:40});
  assert.ok(next.createdOrUpdated<=40,'CPU-heavy revision hashing and writes must stay page-bounded');
  assert.ok(next.remaining<=remaining);
  remaining=next.remaining;
  if(!remaining)break;
 }
 assert.equal(remaining,0,'all 500 verified candidates and 50 ranked reports become schedulable');
 assert.equal(local.prepare("SELECT COUNT(*) AS n FROM hhba_v4_job_work_queue WHERE lane='verification'").get().n,500);
 assert.equal(local.prepare("SELECT COUNT(*) AS n FROM hhba_v4_job_work_queue WHERE lane='reporting'").get().n,50);
});
test('completed large queue revisits older rows and invalidates changed source revision without duplicate work',async()=>{
 const {db,local}=fixture();
 const urls=Array.from({length:500},(_,i)=>url+'/rev-'+String(i+1).padStart(4,'0'));
 const cp={phase:'verification',rows:urls.map(u=>[u,{...source(),employer_proof_url:u}]),processedEarlier:[],processedEvidence:[],matches:[]};
 for(let i=0;i<13;i++)await reconcileV4JobWork(db,taskKey,0,cp,{now:1000+i,maxChanges:40});
 const before=local.prepare("SELECT revision FROM hhba_v4_job_work_queue WHERE lane='verification' ORDER BY created_at_ms DESC,job_key LIMIT 1").get()?.revision;
 const changed={...cp,rows:cp.rows.map(([u,j],i)=>i===480?[u,{...j,requirements:'新版真实招聘条件'}]:[u,j])};
 const check=await reconcileV4JobWork(db,taskKey,0,changed,{now:12*30000,maxChanges:40});
 assert.equal(check.createdOrUpdated,1,'a rotating page eventually sees revised evidence');
 assert.equal(check.remaining,0);
 assert.equal(local.prepare("SELECT COUNT(*) AS n FROM hhba_v4_job_work_queue WHERE lane='verification'").get().n,500);
 assert.ok(before);
});


test('expired JD job resumes its saved revision before 500 fresh jobs; active lease remains fenced',async()=>{
 const {db,local}=fixture();
 const urls=Array.from({length:120},(_,i)=>url+'/resume-'+String(i+1).padStart(4,'0'));
 const cp={phase:'research',rows:urls.map(u=>[u,{...source(),employer_proof_url:u}]),processedEarlier:[],processedEvidence:[],matches:[]};
 for(let i=0;i<3;i++)await reconcileV4JobWork(db,taskKey,0,cp,{now:1000+i,maxChanges:40});
 const stalled=await claimV4JobWork(db,taskKey,0,'verification',{now:1100,leaseMs:15000,owner:'old-worker'});
 const active=await claimV4JobWork(db,taskKey,0,'verification',{now:1101,leaseMs:120000,owner:'live-worker'});
 assert.ok(stalled&&active&&stalled.job_key!==active.job_key);
 assert.equal(await claimV4JobWork(db,taskKey,0,'verification',{now:1300,owner:'not-allowed'}),null,
  'two active claims fence all duplicate model calls');
 const resumed=await claimV4JobWork(db,taskKey,0,'verification',{now:16101,owner:'new-worker',leaseMs:15000});
 assert.ok(resumed);
 assert.equal(resumed.job_key,stalled.job_key,'overdue JD resumes before 118 never-before-seen candidates');
 assert.equal(resumed.revision,stalled.revision,'research results use the same source revision and saved sidecar');
 assert.equal(resumed.attempts,2);
 assert.notEqual(resumed.job_key,active.job_key,'in-flight sibling must never be stolen');
 assert.equal(await finishV4JobWork(db,stalled,{now:16102}),false,'old owner cannot commit a stale result');
 assert.equal(await finishV4JobWork(db,resumed,{now:16103,completed:true}),true);
 assert.equal(local.prepare("SELECT COUNT(*) AS n FROM hhba_v4_job_work_queue WHERE state='PENDING'").get().n,118);
});


test('new 300-candidate tasks enqueue every JD and only 30 ranked in-depth reports',async()=>{
 const {db,local}=fixture();
 const urls=Array.from({length:300},(_,i)=>url+'/goal-300-'+String(i+1).padStart(4,'0'));
 const ranked=urls.slice(250,290);
 const cp={candidate_target:300,final_target:30,phase:'reporting',
  rows:urls.map(u=>[u,{...source(),employer_proof_url:u}]),processedEarlier:[],processedEvidence:[],
  matches:ranked.map(u=>({...scored(),official_url:u,research_candidate_url:u})),
  globalOrder:ranked,globalRankState:{done:true}};
 let last=Infinity,remaining=Infinity;
 for(let i=0;i<20;i++){
  const result=await reconcileV4JobWork(db,taskKey,0,cp,{now:1000+i,maxChanges:40});
  assert.ok(result.createdOrUpdated<=40,'each execution preserves bounded D1 writes');
  assert.ok(result.remaining<=last,'every page moves forward');
  last=result.remaining;remaining=result.remaining;
  if(!remaining)break;
 }
 assert.equal(remaining,0);
 assert.equal(local.prepare("SELECT COUNT(*) AS n FROM hhba_v4_job_work_queue WHERE lane='verification'").get().n,300);
 assert.equal(local.prepare("SELECT COUNT(*) AS n FROM hhba_v4_job_work_queue WHERE lane='reporting'").get().n,30);
 const result=await reconcileV4JobWork(db,taskKey,0,cp,{now:5000,maxChanges:40});
 assert.equal(result.createdOrUpdated,0,'repeated recovery must not reset the queue');
});
test('legacy 500→50 checkpoint retains original ranked report eligibility after release',async()=>{
 const cp={phase:'reporting',candidate_target:500,final_target:50,rows:[[url,source()]],matches:[scored()],globalOrder:[url],globalRankState:{done:true},processedEarlier:[]};
 const work=await desiredV4JobWork(taskKey,0,cp);
 assert.deepEqual(work.map(w=>w.lane),['verification','reporting']);
});


test('repeatedly crashed JD work cannot monopolize 300 untouched candidates',async()=>{
 const {db,local}=fixture();
 const urls=Array.from({length:9},(_,i)=>url+'/fair-'+String(i+1).padStart(3,'0'));
 const cp={phase:'research',rows:urls.map(u=>[u,{...source(),employer_proof_url:u}]),processedEarlier:[],processedEvidence:[],matches:[]};
 await reconcileV4JobWork(db,taskKey,0,cp,{now:1000,maxChanges:40});
 const first=await claimV4JobWork(db,taskKey,0,'verification',{now:1100,leaseMs:15000,owner:'first'});
 assert.ok(first);
 const once=await claimV4JobWork(db,taskKey,0,'verification',{now:16101,leaseMs:15000,owner:'recovered-once'});
 assert.equal(once.job_key,first.job_key,'a single crashed attempt retains first recovery priority');
 assert.equal(once.attempts,2);
 const firstFresh=await claimV4JobWork(db,taskKey,0,'verification',{now:31102,leaseMs:15000,owner:'first-fresh'});
 assert.ok(firstFresh);
 assert.notEqual(firstFresh.job_key,first.job_key,'a repeatedly crashed job cannot starve untouched job research');
 assert.equal(firstFresh.attempts,1);
 assert.equal(await finishV4JobWork(db,firstFresh,{now:31103,completed:true}),true);
 for(let i=0;i<7;i++){
  const fresh=await claimV4JobWork(db,taskKey,0,'verification',{now:31104+i,leaseMs:15000,owner:'untouched-'+i});
  assert.ok(fresh,'untouched research remains schedulable even if old leased sidecar still exists');
  assert.notEqual(fresh.job_key,first.job_key);
  assert.equal(fresh.attempts,1);
  assert.equal(await finishV4JobWork(db,fresh,{now:31105+i,completed:true}),true);
 }
 const later=await claimV4JobWork(db,taskKey,0,'verification',{now:31120,leaseMs:15000,owner:'eventual-recovery'});
 assert.ok(later,'old JD is retained for continuation once other candidates have had a chance');
 assert.equal(later.job_key,first.job_key);
 assert.equal(later.attempts,3,'research attempts are not capped');
 assert.equal(local.prepare("SELECT COUNT(*) n FROM hhba_v4_job_work_queue WHERE state='COMPLETED'").get().n,8);
});


test('source-driven checkpoint schedules every discovered JD but only top 30 confirmed ranked reports',async()=>{
 const {db,local}=fixture();
 const urls=Array.from({length:45},(_,i)=>url+'/unbounded-'+String(i+1).padStart(4,'0'));
 const ranked=urls.slice(4,41);
 const cp={phase:'reporting',search_mode:'source_pool',candidate_target:null,final_target:30,
  rows:urls.map(u=>[u,{...source(),employer_proof_url:u}]),processedEarlier:[],processedEvidence:[],
  matches:ranked.map(u=>({...scored(),official_url:u,research_candidate_url:u})),
  globalOrder:ranked,globalRankState:{done:true}};
 for(let i=0;i<5;i++){
  const progress=await reconcileV4JobWork(db,taskKey,0,cp,{now:5000+i,maxChanges:40});
  if(!progress.remaining)break;
 }
 assert.equal(local.prepare("SELECT COUNT(*) n FROM hhba_v4_job_work_queue WHERE lane='verification'").get().n,45,
  'no 30- or 300-job cap on real JD verification');
 assert.equal(local.prepare("SELECT COUNT(*) n FROM hhba_v4_job_work_queue WHERE lane='reporting'").get().n,30,
  'only the global top 30 enter deep report queue');
});


test('new 20-source task enqueues a reference dossier before source verification or global ranking',async()=>{
 const {completedReferenceReport,eligibleCuratedScore}=await import('../functions/_lib/v4-curated-reports.js');
 const {referenceWorkRevision}=await import('../functions/_lib/v4-job-work-queue.js');
 const {db}=fixture();
 const cp={phase:'research',search_mode:'source_pool',source_stop_target:20,final_target:20,
  rows:[[url,source()]],processedEarlier:[],processedEvidence:[],matches:[]};
 const planned=await desiredV4JobWork(taskKey,0,cp);
 assert.deepEqual(planned.map(x=>x.lane),['verification','reporting']);
 assert.notEqual(planned[0].revision,planned[1].revision);
 assert.ok(!JSON.stringify(planned).includes(url),'D1 work remains digest-only');
 assert.ok(referenceWorkRevision({...source(),requirements:'changed'})!==referenceWorkRevision(source()));
 await reconcileV4JobWork(db,taskKey,0,cp,{now:1000});
 const claimed=await claimV4JobWork(db,taskKey,0,'reporting',{now:1001,owner:'reference-first'});
 assert.ok(claimed,'the reporting lane is claimable before a single JD is verified');
 assert.equal(claimed.revision,planned[1].revision);
 const reference={research_candidate_url:url,official_url:url,company:'测试企业',title:'区域运营',location:'北京',
  source_type:'站外招聘职位',curated_suitable:true,match_score:84,reference_score:84,
  reference_jd_kind:'AI_GENERATED_REFERENCE',reference_jd:'AI 参考岗位职责与能力方向',
  reference_jd_basis:'依据岗位名称推导，招聘要求待核实',evidence_score_status:'AI_REFERENCE_JD_SCORED',
  report_status:'COMPLETE',research_detail:{score_explanation:'简历真实经历与可能职责的具体匹配分析',comparisons:[]}};
 assert.equal(completedReferenceReport(reference),true);
 assert.equal(eligibleCuratedScore(reference),false,'the reference is not a formal or vacancy-verified recommendation');
 const withReport={...cp,priorState:{matches:[reference]}};
 const replay=await desiredV4JobWork(taskKey,0,withReport);
 assert.equal(replay.find(x=>x.lane==='reporting')?.state,'COMPLETED','a completed reference is not generated repeatedly');
});

test('report-first and official report cannot overwrite each other after global ranking',async()=>{
 const {db,local}=fixture();
 const first={phase:'research',search_mode:'source_pool',source_stop_target:20,final_target:20,
  rows:[[url,source()]],processedEarlier:[],processedEvidence:[],matches:[]};
 const created=await reconcileV4JobWork(db,taskKey,5,first,{now:1000});
 assert.equal(created.work,2);
 const reference=await claimV4JobWork(db,taskKey,5,'reporting',{owner:'reference-in-progress',now:1001});
 assert.ok(reference);
 const ranked={...first,phase:'reporting',globalRankState:{done:true},globalOrder:[url],matches:[scored()]};
 const planned=await desiredV4JobWork(taskKey,5,ranked);
 const reports=planned.filter(x=>x.lane==='reporting');
 assert.equal(reports.length,2,'both the early reference and formal report have independent leases');
 assert.notEqual(reports[0].job_key,reports[1].job_key);
 assert.ok(reports.some(x=>x.job_key===reference.job_key&&x.revision===reference.revision),
  'the existing paid reference job must retain its exact key and revision');
 await reconcileV4JobWork(db,taskKey,5,ranked,{now:1002});
 const persisted=local.prepare("SELECT job_key,revision,state,lease_owner FROM hhba_v4_job_work_queue WHERE lane='reporting' ORDER BY job_key").all();
 assert.equal(persisted.length,2);
 assert.equal(persisted.find(x=>x.job_key===reference.job_key).lease_owner,'reference-in-progress',
  'formal ranking must not invalidate an active first-reference lease');
 assert.equal(await finishV4JobWork(db,reference,{now:1003}),true);
 const formal=await claimV4JobWork(db,taskKey,5,'reporting',{owner:'formal-report',now:1004});
 assert.ok(formal);
 assert.notEqual(formal.job_key,reference.job_key);
});


test('first report uses an existing lease slot even while verification has many candidates',async()=>{
 const {db,local}=fixture();
 const rows=Array.from({length:5},(_,i)=>{
  const u=url+'/first-report-'+i;
  return [u,{...source(),employer_proof_url:u}];
 });
 const cp={phase:'research',search_mode:'source_pool',source_stop_target:20,final_target:20,
  rows,processedEarlier:[],processedEvidence:[],matches:[]};
 await reconcileV4JobWork(db,taskKey,0,cp,{now:1000});
 assert.equal(local.prepare("SELECT COUNT(*) n FROM hhba_v4_job_work_queue WHERE lane='reporting'").get().n,5);
 const verification=await claimV4JobWork(db,taskKey,0,'verification',{now:1100,owner:'verify-1'});
 assert.ok(verification);
 assert.equal(await claimV4JobWork(db,taskKey,0,'verification',{now:1101,owner:'verify-2'}),null,
  'verification cannot occupy the only remaining slot while a first report is due');
 const report=await claimV4JobWork(db,taskKey,0,'reporting',{now:1102,owner:'reference-1'});
 assert.ok(report,'the existing second slot is available for a reference dossier');
 assert.equal(await claimV4JobWork(db,taskKey,0,'reporting',{now:1103,owner:'reference-2'}),null,
  'total concurrent work is still limited to the original two leases');
 assert.equal(local.prepare("SELECT COUNT(*) n FROM hhba_v4_job_work_queue WHERE state='LEASED' AND lease_until_ms>1103").get().n,2);
 assert.equal(await finishV4JobWork(db,report,{now:1110}),true);
 assert.ok(await claimV4JobWork(db,taskKey,0,'reporting',{now:1111,owner:'reference-2'}),
  'the next report can continue even as verification is still active');
});
test('cooled-down report attempts do not reserve an idle slot unnecessarily',async()=>{
 const {db,local}=fixture();
 const u=url+'/cooled-down';
 const cp={phase:'research',search_mode:'source_pool',source_stop_target:20,final_target:20,
  rows:[[u,{...source(),employer_proof_url:u}]],processedEarlier:[],processedEvidence:[],matches:[]};
 await reconcileV4JobWork(db,taskKey,0,cp,{now:1000});
 const report=await claimV4JobWork(db,taskKey,0,'reporting',{now:1100,owner:'reference-1'});
 assert.ok(report);
 assert.equal(await finishV4JobWork(db,report,{now:1101,completed:false,error:'AI_REPORT_NOT_READY'}),true);
 const first=await claimV4JobWork(db,taskKey,0,'verification',{now:1102,owner:'verify-1'});
 assert.ok(first);
 assert.equal(local.prepare("SELECT COUNT(*) n FROM hhba_v4_job_work_queue WHERE state='PENDING' AND lane='reporting' AND lease_until_ms>1102").get().n,1);
 // No report is eligible during the persisted cooldown; use spare resources.
 const otherUrl=url+'/other';
 const second={...cp,rows:[...cp.rows,[otherUrl,{...source(),employer_proof_url:otherUrl}]]};
 // A second checkpoint revision could re-open reporting work; deliberately
 // insert only a verification row to exercise cooldown slot accounting.
 const {sha256Hex}=await import('../functions/_lib/real-auth.js');
 const key=await sha256Hex('HHBA_V4_JOB_WORK:'+taskKey+':'+otherUrl);
 const rev=await sha256Hex('HHBA_V4_JOB_REV:'+candidateRevision(second.rows[1][1]));
 local.prepare("INSERT INTO hhba_v4_job_work_queue(task_key,generation,lane,job_key,revision,state,lease_owner,lease_until_ms,attempts,created_at_ms,updated_at_ms) VALUES(?,0,'verification',?,?,'PENDING',NULL,0,0,1000,1000)").run(taskKey,key,rev);
 assert.ok(await claimV4JobWork(db,taskKey,0,'verification',{now:1103,owner:'verify-2'}),
  'unused second slot is not held hostage by a cooldown');
});


test('report-first claim order still permits one verification and never a third lease',async()=>{
 const {db,local}=fixture();
 const rows=Array.from({length:3},(_,i)=>{
  const u=url+'/reverse-order-'+i;
  return [u,{...source(),employer_proof_url:u}];
 });
 const cp={phase:'research',search_mode:'source_pool',source_stop_target:20,final_target:20,
  rows,processedEarlier:[],processedEvidence:[],matches:[]};
 await reconcileV4JobWork(db,taskKey,0,cp,{now:1000});
 const report=await claimV4JobWork(db,taskKey,0,'reporting',{now:1100,owner:'report-first'});
 assert.ok(report);
 const verify=await claimV4JobWork(db,taskKey,0,'verification',{now:1101,owner:'verify-second'});
 assert.ok(verify,'a running report must not block the available verification slot');
 assert.equal(await claimV4JobWork(db,taskKey,0,'verification',{now:1102,owner:'third'}),null);
 assert.equal(await claimV4JobWork(db,taskKey,0,'reporting',{now:1102,owner:'third-report'}),null);
 assert.equal(local.prepare("SELECT COUNT(*) n FROM hhba_v4_job_work_queue WHERE state='LEASED' AND lease_until_ms>1102").get().n,2);
});

test('expired report lease reserves a recoverable slot against additional verification',async()=>{
 const {db}=fixture();
 const rows=Array.from({length:3},(_,i)=>{
  const u=url+'/expired-report-'+i;
  return [u,{...source(),employer_proof_url:u}];
 });
 const cp={phase:'research',search_mode:'source_pool',source_stop_target:20,final_target:20,
  rows,processedEarlier:[],processedEvidence:[],matches:[]};
 await reconcileV4JobWork(db,taskKey,0,cp,{now:1000});
 const report=await claimV4JobWork(db,taskKey,0,'reporting',{now:1100,leaseMs:15000,owner:'crashed'});
 assert.ok(report);
 assert.ok(await claimV4JobWork(db,taskKey,0,'verification',{now:16101,owner:'verify-first'}));
 assert.equal(await claimV4JobWork(db,taskKey,0,'verification',{now:16102,owner:'verify-second'}),null);
 const recovered=await claimV4JobWork(db,taskKey,0,'reporting',{now:16103,owner:'report-recovery'});
 assert.equal(recovered?.job_key,report.job_key);
 assert.equal(recovered?.attempts,2);
});

test('new employer-first sessions admit at most twenty-one actual reference report jobs, not every discovered posting',async()=>{
 const {BONUS_REPORT_TARGET,v4ReportDeliveryLimit,v4ReferenceReportSelection}=
  await import('../functions/_lib/v4-curated-reports.js');
 const urls=Array.from({length:48},(_,i)=>url+'/bonus-'+String(i));
 const cp={phase:'research',search_mode:'source_pool',research_goal:'EMPLOYER_COVERAGE_V1',
  employer_search_goal:20,source_stop_target:20,final_target:20,
  rows:urls.map((u,i)=>[u,{company:'企业'+i,title:'区域督导',location:'广州',requirements:'实际要求'+i}]),
  matches:[],processedEarlier:[],processedEvidence:[]};
 assert.equal(v4ReportDeliveryLimit(cp),BONUS_REPORT_TARGET);
 assert.equal(v4ReportDeliveryLimit({...cp,research_goal:undefined}),20);
 assert.equal(v4ReferenceReportSelection(cp).size,21);
 const desired=await desiredV4JobWork(taskKey,0,cp);
 assert.equal(desired.filter(x=>x.lane==='verification').length,48,
  'the report limit does not reduce JD/candidate research');
 assert.equal(desired.filter(x=>x.lane==='reporting').length,21,
  'exactly twenty-one independent initial report jobs can be scheduled');
 const legacy=await desiredV4JobWork(taskKey,0,{...cp,research_goal:undefined});
 assert.equal(legacy.filter(x=>x.lane==='reporting').length,48,
  'already-paid legacy job contracts do not silently change');
 const {db,local}=fixture();
 await reconcileV4JobWork(db,taskKey,0,cp,{now:1000,maxChanges:100});
 await reconcileV4JobWork(db,taskKey,0,cp,{now:1001,maxChanges:100});
 assert.equal(local.prepare("SELECT COUNT(*) AS n FROM hhba_v4_job_work_queue WHERE lane='reporting'").get().n,21);
 local.close();
});
test('report-first queue prioritizes higher scored independent requisitions without delaying completed reports',async()=>{
 const {v4ReferenceReportSelection}=await import('../functions/_lib/v4-curated-reports.js');
 const urls=Array.from({length:25},(_,i)=>url+'/scored-priority-'+i);
 const rows=urls.map((link,i)=>[link,{company:'企业甲',title:'区域督导',location:'济南',
  requirements:'实际任职要求版本'+i,preliminary_score:i===23?96:i===22?91:31}]);
 const completed={official_url:urls[24],research_candidate_url:urls[24],
  company:'企业甲',title:'区域督导',location:'济南',
  curated_suitable:true,match_score:60,reference_jd_kind:'AI_GENERATED_REFERENCE',
  reference_jd:'岗位职责参考',reference_jd_basis:'非官方公开线索',
  report_status:'COMPLETE',research_detail:{score_explanation:'真实简历经验对照',comparisons:[]}};
 const cp={phase:'research',search_mode:'source_pool',research_goal:'EMPLOYER_COVERAGE_V1',
  employer_search_goal:20,source_stop_target:20,final_target:20,rows,
  matches:[completed],processedEarlier:[],processedEvidence:[]};
 const selection=v4ReferenceReportSelection(cp);
 assert.equal(selection.size,21);
 assert.ok(selection.has(urls[24]),'an already complete report retains its reserved slot');
 assert.ok(selection.has(urls[23]),'score 96 appears even though late in discovery order');
 assert.ok(selection.has(urls[22]),'score 91 appears despite 21 earlier low-priority leads');
 assert.equal(selection.has(urls[20]),false,'low-priority extra lead cannot displace stronger research');
 assert.equal([...selection][0],urls[24],'completed work is available before pending work');
 assert.equal([...selection][1],urls[23],'pending work receives largest grounded priority first');
 const again=v4ReferenceReportSelection(cp);
 assert.deepEqual([...again],[...selection],'selection is deterministic across reloads');
});
test('declined reports free their slot, and true completed reference reports occupy exactly one each',async()=>{
 const {v4ReferenceReportSelection}=await import('../functions/_lib/v4-curated-reports.js');
 const urls=Array.from({length:26},(_,i)=>url+'/replacement-'+String(i));
 const rows=urls.map((u,i)=>[u,{company:'企业'+i,title:'督导',location:'广州'}]);
 const reference=i=>({research_candidate_url:urls[i],official_url:urls[i],company:'企业'+i,
  source_type:'站外官方招聘',reference_jd_kind:'AI_GENERATED_REFERENCE',
  reference_jd:'岗位职责详解',reference_jd_basis:'可核验来源',
  curated_suitable:true,match_score:82,report_status:'COMPLETE',
  research_detail:{score_explanation:'对应真实经历',comparisons:[]}});
 const cp={phase:'research',search_mode:'source_pool',research_goal:'EMPLOYER_COVERAGE_V1',
  employer_search_goal:20,source_stop_target:20,final_target:20,rows,
  matches:[{official_url:urls[0],research_candidate_url:urls[0],report_status:'DECLINED',
   curated_suitable:false},reference(1)],priorState:{matches:[]}};
 const chosen=v4ReferenceReportSelection(cp);
 assert.equal(chosen.size,21);
 assert.equal(chosen.has(urls[0]),false);
 assert.equal(chosen.has(urls[21]),true,'a genuine replacement receives the freed slot');
 assert.equal(chosen.has(urls[1]),true,'completed evidence is never displaced');
 cp.matches=urls.slice(0,21).map((u,i)=>reference(i));
 assert.equal(v4ReferenceReportSelection(cp).size,21);
 const work=await desiredV4JobWork(taskKey,0,cp);
 assert.equal(work.filter(x=>x.lane==='reporting'&&x.state==='PENDING').length,0,
  'after all twenty-one succeed, no twenty-second paid report is scheduled');
});
