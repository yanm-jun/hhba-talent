import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {candidateRevision} from '../functions/_lib/v4-research-pipeline.js';
import {reconcileV4JobWork,claimV4JobWork,finishV4JobWork} from '../functions/_lib/v4-job-work-queue.js';
import {independentJobKey,v4JobExecutorEnabled,mergeIndependentV4Jobs,runIndependentV4Job,v4IndependentJobTransport,persistCompletedReport} from '../functions/_lib/v4-job-executor.js';
const schema=readFileSync(new URL('../d1/20261126_v4_job_work_queue.sql',import.meta.url),'utf8');
const taskKey='b'.repeat(64),url='https://careers.real.test/job/22';
const candidate=()=>({company:'真实雇主',title:'区域督导',location:'上海',requirements:'销售运营经验',employer_proof_url:url});
const scored=()=>({research_candidate_url:url,official_url:url,company:'真实雇主',title:'区域督导',location:'上海',curated_suitable:true,source_type:'站外官方招聘',match_score:86,jd_source_status:'VERIFIED_JD',evidence_status:'VERIFIED_FULL_JD',score_evidence_status:'GROUNDED_JD_RESUME_QUOTES',evidence_excerpt:'销售运营经验'});
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(schema);
 const db={prepare(sql){return {bind(...args){return {async all(){return {results:sqlite.prepare(sql).all(...args)}},async first(){return sqlite.prepare(sql).get(...args)},async run(){const r=sqlite.prepare(sql).run(...args);return {success:true,meta:{changes:Number(r.changes)}}}}}}},async batch(statements){return Promise.all(statements.map(s=>s.run()))}};
 const env={HHBA_V4_JOB_EXECUTOR_ENABLED:'1',HHBA_V4_JOB_QUEUE_ENABLED:'1',HHBA_PNVS_AUTH_DB:db};
 return {db,env};
}
test('the D1 report archive must confirm durability before work is acknowledged',async()=>{
 const details={phone:'16600000000',taskKey,generation:0,resumeId:null,role:'区域督导',
  job:{company:'示例企业'},checkpoint:{search_mode:'source_pool',research_goal:'EMPLOYER_COVERAGE_V1',final_target:20}};
 const env={HHBA_PNVS_AUTH_DB:{}};
 let writes=0;
 const simulate=async(_db,args)=>{writes++;assert.equal(args.deliveryLimit,21);return {saved:false}};
 await assert.rejects(()=>persistCompletedReport(env,details,simulate),/MATCH_REPORT_ARCHIVE_NOT_PERSISTED/);
 const recovered=await persistCompletedReport(env,details,async()=>({saved:true}));
 assert.equal(recovered.saved,true);
 const alreadyFull=await persistCompletedReport(env,details,async()=>({saved:false,limitReached:true}));
 assert.equal(alreadyFull.limitReached,true);
 assert.equal(writes,1);
 const source=readFileSync(new URL('../functions/_lib/v4-job-executor.js',import.meta.url),'utf8');
 assert.match(source,/if\(lane==='reporting'&&acceptedV4Report\(previous.job\)\)/);
 assert.match(source,/HHBA_V4_ARCHIVE_RETRY_WITHOUT_MODEL/);
 assert.match(source,/done=false;retryError='MATCH_REPORT_ARCHIVE_PENDING'/);
 assert.match(source,/return \{status:'RETRY',lane,error:retryError\}/);
});
test('executor is strictly gated by both queue and active worker deployment flags',async()=>{
 assert.equal(v4JobExecutorEnabled({}),false);
 assert.equal(v4JobExecutorEnabled({HHBA_V4_JOB_EXECUTOR_ENABLED:'1'}),false);
 assert.equal(v4JobExecutorEnabled(fixture().env),true);
 assert.deepEqual(await runIndependentV4Job({},'opaque','verification'),{status:'DISABLED'});
});
test('completed verification merges from encrypted job result exactly once',async()=>{
 const {db,env}=fixture(),cp={phase:'verification',rows:[[url,candidate()]],matches:[],processedEarlier:[],processedEvidence:[],read:0,scored:0};
 await reconcileV4JobWork(db,taskKey,0,cp);
 const claim=await claimV4JobWork(db,taskKey,0,'verification',{owner:'one'});assert.ok(claim);
 assert.equal(await finishV4JobWork(db,claim),true);
 const resultKey=await independentJobKey(taskKey,0,'verification',claim.job_key,claim.revision);
 let reads=0;
 const read=async(_env,id)=>{reads++;assert.equal(id,resultKey);return {kind:'V4_INDEPENDENT_JOB_V1',complete:true,generation:0,lane:'verification',job_key:claim.job_key,revision:claim.revision,source_url:url,job:scored(),checkpoint:{read:1,scored:1,archived:1}};};
 const first=await mergeIndependentV4Jobs(env,taskKey,0,cp,{read});
 assert.equal(first.count,1);assert.equal(first.checkpoint.matches.length,1);
 assert.equal(first.checkpoint.matches[0].match_score,86);
 assert.deepEqual(first.checkpoint.processedEarlier,[url]);
 assert.deepEqual(first.checkpoint.processedEvidence,[[url,candidateRevision(candidate())]]);
 assert.equal(first.checkpoint.scored,1);
 const second=await mergeIndependentV4Jobs(env,taskKey,0,first.checkpoint,{read});
 assert.equal(second.count,0);assert.equal(second.checkpoint.scored,1);assert.equal(reads,1);
 assert.equal(second.checkpoint,first.checkpoint,'no new independent results must not clone a 500-job checkpoint');
 const changed={...cp,rows:[[url,{...candidate(),requirements:'要求已变更'}]]};
 const invalidated=await mergeIndependentV4Jobs(env,taskKey,0,changed,{read});
 assert.equal(invalidated.count,0);assert.equal(reads,1,'stale revision never causes a result fetch');
});
test('independent report result can replace only the selected ranked job',async()=>{
 const {db,env}=fixture(),cp={phase:'reporting',rows:[[url,candidate()]],matches:[scored()],globalRankState:{done:true},globalOrder:[url]};
 await reconcileV4JobWork(db,taskKey,1,cp);
 const claim=await claimV4JobWork(db,taskKey,1,'reporting',{owner:'reporter'});assert.ok(claim);
 assert.equal(await finishV4JobWork(db,claim),true);
 const read=async()=>({kind:'V4_INDEPENDENT_JOB_V1',complete:true,generation:1,lane:'reporting',job_key:claim.job_key,revision:claim.revision,source_url:url,job:{...scored(),report_status:'UNAVAILABLE',report_retry_reason:'VALIDATED_EVIDENCE_MISSING'}});
 const records=await db.prepare("SELECT lane,job_key,revision,state FROM hhba_v4_job_work_queue WHERE task_key=? AND generation=?").bind(taskKey,1).all();
 assert.equal(records.results.filter(r=>r.lane==='reporting'&&r.state==='COMPLETED').length,1);
 const result=await mergeIndependentV4Jobs(env,taskKey,1,cp,{read});
 assert.equal(result.count,0,'UNAVAILABLE is not a user-deliverable complete report');
 assert.equal(result.checkpoint,cp,'unavailable sidecar must never replace the original validated score');
 const reopened=await db.prepare("SELECT state,lease_owner FROM hhba_v4_job_work_queue WHERE task_key=? AND generation=? AND lane='reporting'").bind(taskKey,1).first();
 assert.equal(reopened.state,'PENDING','old pre-fix completed/unavailable jobs must be reopened safely');
 assert.equal(reopened.lease_owner,null);
 assert.ok(await claimV4JobWork(db,taskKey,1,'reporting'), 'the same revision remains eligible for recovery');
});

test('independent JD preserves a transport-specific SSE failure across a durable per-job continuation',async()=>{
 const sseError={code:'AI_PROVIDER_UPSTREAM_ERROR',upstreamKind:'SSE_FAILED'};
 assert.equal(v4IndependentJobTransport(null,null,true),'configured');
 assert.equal(v4IndependentJobTransport(null,sseError,true),'json','SSE failure must switch next step to JSON');
 assert.equal(v4IndependentJobTransport({transport_mode:'json'},null,true),'json','retries must not re-enter broken SSE path');
 assert.equal(v4IndependentJobTransport(null,sseError,false),'configured','do not switch an already JSON-only provider');
 assert.equal(v4IndependentJobTransport(null,{code:'AI_PROVIDER_UPSTREAM_ERROR',upstreamKind:'HTTP_503'},true),'configured','a 503 must not be mistaken for SSE transport rejection');
 assert.equal(v4IndependentJobTransport(null,{code:'AI_PROVIDER_NETWORK_ERROR'},true),'configured');
 assert.equal(v4IndependentJobTransport(null,{code:'AI_PROVIDER_NETWORK_ERROR'},true,1),'configured','one network failure is not proof of broken SSE');
 assert.equal(v4IndependentJobTransport(null,{code:'AI_PROVIDER_NETWORK_ERROR'},true,2),'json','second interrupted SSE should switch transport on next durable step');
 assert.equal(v4IndependentJobTransport({transport_mode:'json'},null,true,3),'json','the sidecar must retain network failover');
 assert.equal(v4IndependentJobTransport(null,{code:'AI_PROVIDER_NETWORK_ERROR'},false,3),'configured','already-JSON requests cannot flip a nonexistent SSE connection');
 assert.equal(v4IndependentJobTransport(null,{code:'AI_PROVIDER_UPSTREAM_ERROR',upstreamKind:'HTTP_503'},true,3),'configured','ordinary provider 503 remains a service error');
 const route=readFileSync(new URL('../functions/_lib/v4-job-executor.js',import.meta.url),'utf8');
 assert.match(route,/provider\.stream=false;/,'provider transport must obey persisted per-job fallback');
 assert.match(route,/transport_mode:'json'/,'SSE fallback must be serialized into encrypted job sidecar');
 assert.match(route,/transportMode=v4IndependentJobTransport\(vettedPrevious\?previous:null,e,provider\.stream,claim\.attempts\)/);
 assert.match(route,/await saveMatchTask\(env,resultKey,/,'job checkpoint remains persisted for same candidate and revision');
});


test('job-step control stream writes immediate heartbeat and periodic keepalive before private AI finishes',async()=>{
 const {streamV4JobControl}=await import('../functions/_lib/v4-job-control-stream.js');
 let finishJob;
 const work=new Promise(resolve=>{finishJob=resolve;});
 const result=streamV4JobControl(()=>work,{heartbeatMs:10});
 assert.match(result.headers.get('content-type'),/text\/event-stream/);
 const reader=result.body.getReader(),decoder=new TextDecoder();
 const first=decoder.decode((await reader.read()).value);
 assert.match(first,/event: heartbeat/);
 assert.doesNotMatch(first,/Bearer|resume|research|cv_text/);
 const second=decoder.decode((await reader.read()).value);
 assert.match(second,/event: heartbeat/);
 finishJob({ok:true,body:{status:'DONE',lane:'verification'}});
 const third=decoder.decode((await reader.read()).value);
 assert.match(third,/event: complete/);
 assert.match(third,/"status":"DONE"/);
 assert.equal((await reader.read()).done,true);
});
test('job stream returns sanitized failures, not private JD evidence or full exception messages',async()=>{
 const {streamV4JobControl}=await import('../functions/_lib/v4-job-control-stream.js');
 for(const failure of [{ok:false,error:'AI_PROVIDER_UPSTREAM_ERROR'},{ok:false,error:'SECRET_RAW_PROMPT'}]){
  const stream=streamV4JobControl(async()=>failure,{heartbeatMs:10000});
  const frames=await stream.text();
  assert.match(frames,/event: heartbeat/);
  assert.match(frames,/event: failure/);
  assert.doesNotMatch(frames,/SECRET_RAW_PROMPT/);
  assert.ok(frames.includes(failure.error==='AI_PROVIDER_UPSTREAM_ERROR'?'AI_PROVIDER_UPSTREAM_ERROR':'AI_BACKGROUND_EXECUTION_FAILED'));
 }
 const route=readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 assert.match(route,/if\(data\.stream===true\)return streamV4JobControl\(execute\)/);
 assert.match(route,/const result=await execute\(\)/,'legacy caller has JSON fallback');
});


test('resumed isolated JD job uses a full safe phase budget instead of repeated narrow recovery budgets',async()=>{
 const {v4ManagedResourceBudget,v4IndependentJobBudget}=await import('../functions/_lib/v4-phase-budget.js');
 const full=v4IndependentJobBudget(),legacy=v4ManagedResourceBudget({background:true,recovering:true});
 assert.equal(full.snapshot().soft,36);
 assert.equal(full.snapshot().hard,44);
 assert.equal(full.snapshot().progress_reserve,4);
 assert.equal(legacy.snapshot().soft,29,'main discovery recovery keeps its conservative safety margin');
 assert.equal(full.snapshot().external_subrequests.ceiling,46,'real Cloudflare external cap is still enforced');
 assert.ok(full.remainingResearch()>legacy.remainingResearch(),'saved one-job continuation should have more room to finish real JD research');
 for(let i=0;i<28;i++)full.take('fetch');
 assert.equal(full.snapshot().external_subrequests.used,28);
 assert.equal(full.canStart(),false,'phase stops admitting new AI work at the soft budget');
 for(let i=0;i<4;i++)full.take('fetch');
 assert.equal(full.snapshot().used,40,'hard guard holds four units for persistence');
 assert.throws(()=>full.take('fetch'),e=>e.code==='AI_PHASE_RESOURCE_YIELD');
 const source=readFileSync(new URL('../functions/_lib/v4-job-executor.js',import.meta.url),'utf8');
 assert.match(source,/const budget=v4IndependentJobBudget\(\{paid:v4PaidResourcesEnabled\(env\)\}\)/);
 assert.match(source,/HHBA_V4_INDEPENDENT_JOB_BUDGET_YIELD/);
});


test('completed JD model calls are durably replayed by exact payload on a later invocation, not repeated or truncated',async()=>{
 const {phaseModelReplay}=await import('../functions/_lib/v4-phase-budget.js');
 const {v4Call}=await import('../functions/_lib/simple-match-v4.js');
 const reply={status:'completed',output:[
  {type:'reasoning',summary:['private model reasoning must not persist']},
  {type:'message',role:'assistant',content:[{type:'output_text',text:'{"sources":[{"url":"https://employer.test/jobs/22"}]}'}]}
 ]};
 let sent=0,persisted=null,writes=0;
 const fetcher=async()=>{sent++;return Response.json(reply)};
 const payload={input:JSON.stringify({job:'22',company:'employer'}),instructions:'Find the real official posting.'};
 const firstReplay=phaseModelReplay([],{
  onRemember:async entries=>{persisted=structuredClone(entries);writes++;}
 });
 const makeProvider=replay=>({kind:'openai',model:'gpt-test',key:'fake',baseUrl:'https://relay.test/v1',stream:false,phaseReplay:replay});
 const first=await v4Call(fetcher,makeProvider(firstReplay),payload,{stage:'jd_search'});
 assert.equal(first.status,'completed');
 assert.equal(sent,1);
 assert.equal(writes,1,'the successful model result must reach encrypted-sidecar writer before next JD step');
 assert.equal(persisted.length,1);
 assert.deepEqual(persisted[0][1].output,[reply.output[1]],'never persist hidden reasoning');
 const resumed=phaseModelReplay(persisted,{onRemember:async entries=>{persisted=entries;writes++;}});
 const exact=await v4Call(fetcher,makeProvider(resumed),payload,{stage:'jd_search'});
 assert.equal(exact.status,'completed');
 assert.equal(sent,1,'do not repeat an already completed, exact-payload paid call');
 await v4Call(fetcher,makeProvider(resumed),payload,{stage:'jd_search'});
 assert.equal(sent,2,'two intentional same-prompt calls within one invocation are not reused');
 await v4Call(fetcher,makeProvider(resumed),{...payload,input:'different official vacancy'},{stage:'jd_search'});
 assert.equal(sent,3,'new or changed official research is never blocked by replay');
 assert.equal(writes,3);
});
test('independent JD sidecar enforces current lease, account generation and encrypted write for every completed model response',()=>{
 const source=readFileSync(new URL('../functions/_lib/v4-job-executor.js',import.meta.url),'utf8');
 assert.match(source,/const replay=phaseModelReplay\(vettedPrevious\?previous\?\.phaseReplay:\[\],\{/);
 assert.match(source,/onRemember:async entries=>\{/);
 assert.match(source,/await renewV4JobWork\(db,claim,\{leaseMs:300000\}\)/);
 assert.match(source,/await assertSessionTaskActive\(env,session,task\.id,generation\)/);
 assert.match(source,/checkpoint:recovery\(\)\|\|child,phaseReplay:entries,complete:false/);
 assert.match(source,/phaseReplay:replay\.snapshot\(\),complete:false/);
 assert.match(source,/checkpoint:snapshot,phaseReplay:replay\.snapshot\(\),job:result/);
 const model=readFileSync(new URL('../functions/_lib/simple-match-v4.js',import.meta.url),'utf8');
 assert.match(model,/await provider\.phaseReplay\.persist\?\.\(\)/);
});


test('completed JD model calls are encrypted-checkpoint candidates, replayed only on the next invocation',async()=>{
 const {phaseModelReplay}=await import('../functions/_lib/v4-phase-budget.js');
 const persisted=[];
 const first=phaseModelReplay([],{onRemember:async entries=>{persisted.push(structuredClone(entries));}});
 const answer={status:'completed',output:[{type:'reasoning',summary:[]},{type:'message',content:[{type:'output_text',text:'公开招聘依据'}]}]};
 first.remember('exact-jd-stage-and-prompt-digest',answer);
 await first.persist();
 assert.equal(persisted.length,1,'a successful paid model call must be saved before the next JD step');
 assert.equal(persisted[0].length,1);
 assert.ok(!JSON.stringify(persisted).includes('reasoning'),'private model reasoning must not be saved in replay');
 assert.equal(first.take('exact-jd-stage-and-prompt-digest'),null,'same-run deliberate repeat must be live');
 const restarted=phaseModelReplay(persisted[0]);
 const once=restarted.take('exact-jd-stage-and-prompt-digest');
 assert.equal(once.output[0].content[0].text,'公开招聘依据');
 assert.equal(restarted.take('exact-jd-stage-and-prompt-digest'),null,'next deliberate repeat must still research live');
 assert.equal(restarted.take('different-prompt-digest'),null,'new evidence/prompt must never reuse a stale result');
 const source=readFileSync(new URL('../functions/_lib/v4-job-executor.js',import.meta.url),'utf8');
 const model=readFileSync(new URL('../functions/_lib/simple-match-v4.js',import.meta.url),'utf8');
 assert.match(source,/phaseModelReplay\(vettedPrevious\?previous\?\.phaseReplay:/);
 assert.match(source,/phaseReplay:replay\.snapshot\(\)/,'both finished and deferred JD checkpoints retain completed model evidence');
 assert.match(source,/await saveMatchTask\(env,resultKey,/);
 assert.match(model,/await provider\.phaseReplay\.persist\?\.\(\)/,'successful provider response must be saved before later verification can fail');
});
test('failed model answers are not reused and checkpoint write failure remains retryable',async()=>{
 const {phaseModelReplay}=await import('../functions/_lib/v4-phase-budget.js');
 let writes=0;
 const replay=phaseModelReplay([],{onRemember:async()=>{writes++;throw Error('temporary encrypted storage failure')}});
 replay.remember('failed',{status:'incomplete',output:[{type:'message'}]});
 await replay.persist();
 assert.equal(writes,0);
 replay.remember('complete',{status:'completed',output:[{type:'message',content:[]}]});
 await assert.rejects(()=>replay.persist(),/temporary encrypted storage failure/);
 await assert.rejects(()=>replay.persist(),/temporary encrypted storage failure/);
 assert.equal(writes,2,'failed durable writes cannot acknowledge model evidence as persisted');
});


test('independent reference merges before official verification and is retained as a separate fallback',async()=>{
 const {db,env}=fixture();
 const cp={phase:'research',search_mode:'source_pool',source_stop_target:20,final_target:20,
  rows:[[url,candidate()]],matches:[],processedEarlier:[],processedEvidence:[]};
 await reconcileV4JobWork(db,taskKey,2,cp);
 const refClaim=await claimV4JobWork(db,taskKey,2,'reporting',{owner:'reference-first'});
 assert.ok(refClaim,'an unverified source should have an independent reporting job');
 assert.equal(await finishV4JobWork(db,refClaim),true);
 const ref={research_candidate_url:url,official_url:url,company:'真实雇主',title:'区域督导',location:'上海',
  source_type:'站外招聘职位',curated_suitable:true,match_score:84,reference_score:84,report_status:'COMPLETE',
  reference_jd_kind:'AI_GENERATED_REFERENCE',reference_jd:'岗位详情：AI 参考岗位职责',
  reference_jd_basis:'只依据岗位名称整理，非企业实际要求',
  evidence_score_status:'AI_REFERENCE_JD_SCORED',
  research_detail:{comparisons:[],score_explanation:'真实简历与推断职责的适配依据'}};
 const refKey=await independentJobKey(taskKey,2,'reporting',refClaim.job_key,refClaim.revision);
 const records=new Map([[refKey,{kind:'V4_INDEPENDENT_JOB_V1',complete:true,generation:2,lane:'reporting',
  revision:refClaim.revision,source_url:url,job:ref}]]);
 const read=async(_env,id)=>records.get(id)||null;
 const first=await mergeIndependentV4Jobs(env,taskKey,2,cp,{read});
 assert.equal(first.count,1,'a report must merge without any prior JD or score');
 assert.equal(first.checkpoint.priorState.matches[0].report_status,'COMPLETE');
 assert.equal(first.checkpoint.priorState.matches[0].jd_source_status,undefined);
 const verification=await claimV4JobWork(db,taskKey,2,'verification',{owner:'official-verifier'});
 assert.ok(verification,'reference completion must not consume the verification job');
 assert.equal(await finishV4JobWork(db,verification),true);
 const key=await independentJobKey(taskKey,2,'verification',verification.job_key,verification.revision);
 records.set(key,{kind:'V4_INDEPENDENT_JOB_V1',complete:true,generation:2,lane:'verification',
  revision:verification.revision,source_url:url,job:scored(),checkpoint:{read:1,scored:1}});
 const merged=await mergeIndependentV4Jobs(env,taskKey,2,first.checkpoint,{read});
 assert.equal(merged.count,1,'official JD verification must still be merged after a reference report');
 const updated=merged.checkpoint.priorState.matches[0];
 assert.equal(updated.jd_source_status,'VERIFIED_JD');
 assert.equal(updated.reference_report?.reference_jd,'岗位详情：AI 参考岗位职责');
 assert.equal(updated.reference_report?.report_status,'COMPLETE');
 assert.equal(updated.report_status,undefined,'reference must not falsely qualify the official JD assessment');
 assert.equal((await mergeIndependentV4Jobs(env,taskKey,2,merged.checkpoint,{read})).count,0,
  'the same revision-fenced reports never merge twice');
});


test('reference-first AI writes the first full report without a slow employer-page fetch',async()=>{
 const {v4Match,v4Provider}=await import('../functions/_lib/simple-match-v4.js');
 const {completedReferenceReport,qualifiedReport}=await import('../functions/_lib/v4-curated-reports.js');
 const resume='我负责区域门店运营和销售人员培训，也参与销售数据分析。';
 const reference='岗位职责：负责区域门店运营和销售业务协调，整理经营数据并跟踪改善。\n能力方向：需准备运营数据分析、团队沟通与业务协同的真实案例。';
 const report={reference_jd:reference,reference_basis:'根据岗位名称和通用职业知识推导，非雇主确认的岗位职责。',
  suitable:true,score:85,reason:'简历原文中的区域门店运营与岗位方向有关，但企业要求尚未核实。',
  matched:['区域门店运营','销售人员培训'],gaps:['企业实际岗位职责尚待核实'],
  resume_quote:'区域门店运营',jd_quote:'负责区域门店运营',
  comparisons:[{jd_quote:'负责区域门店运营',resume_quote:'区域门店运营',status:'supported',analysis:'有同类区域门店工作经验，不能直接证明符合未知企业的所有条件。'}],
  strengths:'已有门店运营、人员培训与数据跟踪经验。',
  risks:'实际在招状态、学历年限与工作职责均待核实。',
  career_development:'可进一步提升区域经营管理和经营数据分析能力。',
  optimization_advice:'突出真实区域门店案例、培训成果和改善指标。',
  competition:'需准备可核实的运营结果与真实项目证据。',
  extra_sections:[{title:'面试准备',content:'准备区域门店的具体改善案例。'}],
  reference_coverage:{duties_quote:'负责区域门店运营',capabilities_quote:'运营数据分析'},
  reference_source_anchors:{
   duties:{kind:'title_direction',url:'',quote:'区域督导'},
   capabilities:{kind:'title_direction',url:'',quote:'区域督导'}},
  quality_review:{status:'complete',explanation:'已覆盖可能职责、能力方向及真实简历对照，明确非官方信息。',missing:[]},
  reference_material_review:{status:'complete',explanation:'信息仅为岗位方向参考，不虚构企业条件。',missing:[]}};
 let providerCalls=0,externalPages=0;const live=[];
 const fetcher=async(url,opts)=>{
  if(!String(url).includes('/responses')){externalPages++;throw Error('must not fetch official JD before reference report');}
  providerCalls++;
  const sent=JSON.parse(opts.body);
  assert.match(JSON.stringify(sent),/区域督导/);
  return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(report)}]}]});
 };
 const cp={phase:'reference',search_mode:'source_pool',source_stop_target:20,final_target:20,
  rows:[[url,candidate()]],matches:[],profile:{skills:[],target_roles:[]},publicEvidence:[]};
 const provider=v4Provider({HHBA_AGENT_RELAY_API_KEY:'TEST_ONLY_FAKE_KEY_0123456789'});
 provider.stream=false;
 const result=await v4Match(fetcher,provider,resume,'',{
  curated:true,officialOnly:true,parallelResearch:false,pipelineChild:true,stepMode:true,
  env:{HHBA_MATCH_V4_READY:'1'},checkpoint:cp,onPartial:jobs=>live.push(structuredClone(jobs))});
 assert.equal(result.status,'CONTINUE');
 assert.equal(result.checkpoint.phase,'reference');
 assert.equal(result.checkpoint.reference_complete,true);
 assert.equal(externalPages,0,'no employer-page fetch blocks the first reference report');
 assert.equal(providerCalls,1,'one completed AI response can deliver a complete report');
 const job=result.checkpoint.matches[0];
 assert.ok(completedReferenceReport(job),JSON.stringify(job));
 assert.equal(qualifiedReport(job),false,'AI reference alone is not a verified formal recommendation');
 assert.equal(job.reference_vacancy_verified,undefined,'reference must not invent vacancy confirmation');
 assert.ok(live.some(jobs=>jobs.some(completedReferenceReport)),'completed report must be published immediately');
});

test('reference recovery ignores a previous reference_complete flag until a validated full report exists',()=>{
 const source=readFileSync(new URL('../functions/_lib/simple-match-v4.js',import.meta.url),'utf8');
 const worker=readFileSync(new URL('../functions/_lib/v4-job-executor.js',import.meta.url),'utf8');
 assert.match(source,/checkpoint\.reference_complete&&completedReferenceReport\(prior\)/);
 assert.doesNotMatch(worker,/\['DECLINED','UNAVAILABLE'\]\.includes\(job\?\.report_status\)/,
  'an unavailable AI response must never count as a delivered full report');
 assert.match(worker,/state='PENDING',lease_owner=NULL,lease_until_ms=0/,
  'legacy false-completions are returned to their original pending reservation');
});


test('previously reviewed AI JD is reused on the next report attempt without repeating research',async()=>{
 const {v4Match,v4Provider}=await import('../functions/_lib/simple-match-v4.js');
 const {completedReferenceReport,reviewedReferenceMaterial}=await import('../functions/_lib/v4-curated-reports.js');
 const resume='我负责区域门店运营和销售人员培训，也参与销售数据分析。';
 const reference='岗位职责：负责区域门店运营和销售业务协调，整理经营数据并跟踪改善。\\n能力方向：需准备运营数据分析、团队沟通与业务协同的真实案例。';
 const review={status:'complete',explanation:'已区分推测方向与雇主公布的真实要求。',missing:[]};
 const material={
  reference_jd:reference,
  reference_basis:'只根据岗位名称推导职责与可迁移的能力方向，均非企业明确要求。',
  reference_coverage:{duties_quote:'负责区域门店运营',capabilities_quote:'运营数据分析'},
  reference_source_anchors:{
   duties:{kind:'title_direction',url:'',quote:'区域督导'},
   capabilities:{kind:'title_direction',url:'',quote:'区域督导'}
  },
  reference_material_review:review
 };
 const assessed={
  suitable:true,score:85,reason:'简历中明确有区域门店运营和培训经历，与推导职责相关，但岗位未经官方核验。',
  resume_quote:'区域门店运营',jd_quote:'负责区域门店运营',
  comparisons:[{jd_quote:'负责区域门店运营',resume_quote:'区域门店运营',status:'supported',
   analysis:'有直接相关的门店经营经验，仍须核对具体雇主要求。'}],
  strengths:'已有运营管理经验。',risks:'岗位真实性和任职要求仍需核查。',
  career_development:'提升经营数据分析能力。',
  optimization_advice:'使用真实门店业绩、职责和项目案例。',
  competition:'与竞争者比较时需补充可核实成果。',
  quality_review:{status:'complete',explanation:'岗位资料已区分推断；匹配分析包含真实简历和JD引文。',missing:[]}
 };
 const cp={phase:'reference',search_mode:'source_pool',source_stop_target:20,final_target:20,
  rows:[[url,candidate()]],matches:[],publicEvidence:[],profile:{skills:[]}};
 const firstResponse={...material,...assessed,score:null};
 let firstCalls=0;
 const firstFetcher=async(u,opts)=>{
  if(!String(u).includes('/responses'))throw Error('no unverified job website should be fetched');
  firstCalls++;
  return Response.json({status:'completed',
   output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(firstResponse)}]}]});
 };
 const provider=v4Provider({HHBA_AGENT_RELAY_API_KEY:'TEST_ONLY_FAKE_KEY_0123456789'});
 provider.stream=false;
 const first=await v4Match(firstFetcher,provider,resume,'',{
  curated:true,officialOnly:true,stepMode:true,pipelineChild:true,
  env:{HHBA_MATCH_V4_READY:'1'},checkpoint:cp
 });
 assert.equal(first.status,'CONTINUE');
 assert.equal(firstCalls,2,'two identical invalid score attempts end without a model-call hot loop');
 const stored=first.checkpoint.matches[0];
 assert.equal(stored.report_status,'UNAVAILABLE','a missing score remains explicitly incomplete');
 assert.equal(stored.reference_material_reviewed,true,'independently audited material is checkpointed');
 assert.equal(stored.match_score,null);
 assert.equal(reviewedReferenceMaterial(stored).reference_jd,reference);
 assert.equal(reviewedReferenceMaterial({...stored,reference_coverage:{duties_quote:'unquoted',capabilities_quote:'unquoted'}}),null,
  'tampered material must be re-audited rather than reused');
 assert.equal(reviewedReferenceMaterial({...stored,reference_material_reviewed:false}),null,
  'unverified model text cannot be accepted as durable evidence');
 const secondResponse={...assessed}; // Intentionally omits any rebuilt JD or source anchors
 let secondCalls=0;
 const secondFetcher=async(u,opts)=>{
  if(!String(u).includes('/responses'))throw Error('must score saved material, not browse another JD');
  secondCalls++;
  const sent=JSON.parse(opts.body);
  const prompt=JSON.stringify(sent);
  assert.match(prompt,/public_reference_material/,'the second model call must receive previously approved public JD');
  assert.match(prompt,/负责区域门店运营/);
  return Response.json({status:'completed',
   output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(secondResponse)}]}]});
 };
 const resumed=await v4Match(secondFetcher,provider,resume,'',{
  curated:true,officialOnly:true,stepMode:true,pipelineChild:true,
  env:{HHBA_MATCH_V4_READY:'1'},checkpoint:first.checkpoint
 });
 assert.equal(secondCalls,1,'score-only recovery must not regenerate JD or re-query the employer');
 assert.equal(resumed.status,'CONTINUE');
 const ready=resumed.checkpoint.matches[0];
 assert.ok(completedReferenceReport(ready),JSON.stringify(ready));
 assert.equal(ready.reference_jd,reference,'original reviewed JD remains exact');
 assert.equal(ready.reference_vacancy_verified,undefined,'score improvement cannot invent a verified vacancy');
});


test('first reference report repairs an invalid score using the already reviewed JD in the very next provider call',async()=>{
 const {v4Match,v4Provider}=await import('../functions/_lib/simple-match-v4.js');
 const {completedReferenceReport}=await import('../functions/_lib/v4-curated-reports.js');
 const cv='我负责区域门店运营和销售人员培训，也参与销售数据分析。';
 const reference='岗位职责：负责区域门店运营与销售管理。\\n能力方向：需要整理经营数据与分析业务结果。';
 const material={
  reference_jd:reference,
  reference_basis:'仅依据岗位名称整理的求职准备参考，雇主尚未公布职责。',
  reference_coverage:{duties_quote:'负责区域门店运营',capabilities_quote:'整理经营数据'},
  reference_source_anchors:{
   duties:{kind:'title_direction',url:'',quote:'区域督导'},
   capabilities:{kind:'title_direction',url:'',quote:'区域督导'}
  },
  reference_material_review:{status:'complete',explanation:'只依据角色名称，不假装官方JD。',missing:[]}
 };
 const assessment={
  suitable:true,score:84,reason:'简历的区域门店运营经历与参考职责有关，企业具体要求未核实。',
  resume_quote:'区域门店运营',jd_quote:'负责区域门店运营',
  comparisons:[{jd_quote:'负责区域门店运营',resume_quote:'区域门店运营',status:'supported',analysis:'有区域门店经验但不能证明满足未公布的企业条件。'}],
  strengths:'有实际经营管理经验。',risks:'岗位要求及招聘状态待核验。',
  career_development:'准备区域运营业绩案例。',
  optimization_advice:'突出可核实的真实经营改善成果。',
  competition:'完整企业要求仍未知，无法保证录用。',
  quality_review:{status:'complete',explanation:'岗位参考和真实简历对照充分，未知项明确。',missing:[]}
 };
 const first={...material,...assessment,score:null};
 const second={...assessment}; // no reference JD, no coverage or source anchors
 let calls=0;
 const provider=v4Provider({HHBA_AGENT_RELAY_API_KEY:'TEST_ONLY_FAKE_KEY_0123456789'});
 provider.stream=false;
 const fetcher=async(link,opts)=>{
  assert.ok(String(link).includes('/responses'),'no extra job-page calls are required');
  calls++;
  if(calls===2){
   const payload=JSON.stringify(JSON.parse(opts.body));
   assert.match(payload,/public_reference_material/,'second request must reuse the audited JD immediately');
   assert.match(payload,/负责区域门店运营/);
  }
  if(calls>2)throw Error('a second repair needs no third paid provider call');
  return Response.json({status:'completed',output:[{type:'message',
   content:[{type:'output_text',text:JSON.stringify(calls===1?first:second)}]}]});
 };
 const cp={phase:'reference',search_mode:'source_pool',source_stop_target:20,final_target:20,
  rows:[[url,candidate()]],matches:[],publicEvidence:[],profile:{skills:[]}};
 const result=await v4Match(fetcher,provider,cv,'',{checkpoint:cp,curated:true,officialOnly:true,
  stepMode:true,pipelineChild:true,env:{HHBA_MATCH_V4_READY:'1'}});
 assert.equal(calls,2);
 assert.equal(result.status,'CONTINUE');
 const job=result.checkpoint.matches[0];
 assert.ok(completedReferenceReport(job),JSON.stringify(job));
 assert.equal(job.reference_jd,reference);
 assert.equal(job.reference_material_reviewed,true);
 assert.equal(job.reference_vacancy_verified,undefined,'the employer vacancy remains unverified');
});
