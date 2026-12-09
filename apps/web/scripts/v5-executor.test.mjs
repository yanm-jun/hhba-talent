import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {newV5State,normalizeJob} from '../functions/_lib/v5-core.js';
import {v5Owner,v5InputDigest,v5Create,v5ReadState,v5TaskRow,v5Acquire,v5Release,
 v5Cancel,v5Delete,v5FindHistory,v5Commit,v5WriteState,v5Ready} from '../functions/_lib/v5-store.js';
import {v5Execute,v5Progress} from '../functions/_lib/v5-executor.js';
import {v5AdmissionAcquire,v5AdmissionRelease} from '../functions/_lib/v5-admission.js';
import {V5AdmissionCoordinator} from '../../../services/match-background/admission-do.mjs';
const sql=readFileSync(new URL('../d1/20261129_v5_backend.sql',import.meta.url),'utf8');
const archiveSql=readFileSync(new URL('../d1/20261130_v5_report_archive.sql',import.meta.url),'utf8');
const archiveV2Sql=readFileSync(new URL('../d1/20261201_v5_archive_unlimited_count.sql',import.meta.url),'utf8');
const deliverySql=readFileSync(new URL('../d1/20261202_v5_delivery_observability.sql',import.meta.url),'utf8');
const admissionSql=readFileSync(new URL('../d1/20261202_v5_global_admission.sql',import.meta.url),'utf8');

const resume='负责门店销售流程监督、员工培训、团队指导和 CRM 数据分析，曾经参与区域渠道活动组织及门店经营复盘。';
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const sessionHash='b'.repeat(64),phone='13100000000';
function fixture(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(sql);sqlite.exec(archiveSql);sqlite.exec(archiveV2Sql);sqlite.exec(deliverySql);
 sqlite.exec('CREATE TABLE hhba_auth_sessions(token_hash TEXT PRIMARY KEY,phone TEXT,revoked INTEGER NOT NULL DEFAULT 0,expires_at TEXT)');
 sqlite.prepare('INSERT INTO hhba_auth_sessions VALUES(?,?,?,?)').run(sessionHash,phone,0,new Date(Date.now()+3600000).toISOString());
 const blobs=new Map();
 const db={prepare(query){return {bind(...args){return {
  async first(){return sqlite.prepare(query).get(...args)},
  async all(){return {results:sqlite.prepare(query).all(...args)}},
  async run(){const r=sqlite.prepare(query).run(...args);return {success:true,meta:{changes:Number(r.changes)}}}
 }}}}};
 const r2={async put(key,value){blobs.set(key,new Uint8Array(value));},
  async get(key){const b=blobs.get(key);return b?{arrayBuffer:async()=>b.slice().buffer}:null;},
  async list({prefix}){return {objects:[...blobs.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key})),truncated:false};},
  async delete(key){for(const item of Array.isArray(key)?key:[key])blobs.delete(item)}};
 const env={HHBA_PNVS_AUTH_DB:db,HHBA_PRIVATE_RESUMES:r2,
  HHBA_V5_STORAGE_SECRET:'v5-test-secret-never-used-in-real-production-64chars',
  HHBA_AGENT_RELAY_API_KEY:'v5-test-openai-key-with-sufficient-length'};
 return {env,sqlite,blobs};
}
async function begin(env,taskId=id){
 const owner=await v5Owner(env,phone),digest=await v5InputDigest(env,resume,'区域督导','济南');
 const state=newV5State(taskId,resume,'区域督导','济南');
 state.session_hash=sessionHash;state.session_phone=phone;
 await v5Create(env,owner,digest,state);
 return owner;
}
const jd='这是一份AI根据区域督导职位方向编写的参考JD，不是企业的真实招聘要求。主要负责门店销售团队培训、区域渠道活动执行、客户管理跟进、定期经营复盘，以及跨部门协同工作。岗位可能需要熟悉运营指标的分析方法和客户沟通流程。工作地点和待遇以企业具体公开信息为准。';
function fakeProvider(){
 const requests=[];
 const fetcher=async(url,opts)=>{
  assert.match(url,/\/responses$/);
  const body=JSON.parse(opts.body);requests.push(body);
  const data=body.instructions?.includes('履历理解顾问')?
   {career_summary:'具有区域督导和门店管理培训相关经验，熟悉CRM数据分析和活动复盘。',
    role_directions:['区域督导','门店运营管理'],skills:['团队培训','CRM数据分析'],
    industry_experience:['区域零售销售']}:
   body.tools?.length?{jobs:[{company:'示例企业',title:'区域督导',location:'济南',
    source_url:'https://careers.example.cn/jobs/v5-director',
    source_snippet:'区域销售与门店培训工作'}],research_summary:'企业官网候选'}:{
     decision:'RECOMMEND',match_score:86,resume_quote:'负责门店销售流程监督',
     reference_jd:jd,jd_quote:'负责门店销售团队培训',reason:'有运营督导及培训经历',
     comparisons:[{requirement:'门店培训',resume_evidence:'员工培训',status:'MATCH',analysis:'曾培训员工'},
       {requirement:'区域渠道执行',resume_evidence:'区域渠道活动组织',status:'PARTIAL',analysis:'有相关经验'}],
     strengths:['门店经营基础'],gaps:['具体业绩需补充'],advice:['完善岗位指标及对应数据']
    };
  return new Response(JSON.stringify({status:'completed',output:[{type:'message',
   content:[{type:'output_text',text:JSON.stringify(data)}]}],
   usage:{input_tokens:30,output_tokens:50}}),{status:200,headers:{'content-type':'application/json'}});
 };
 return {fetcher,requests};
}
test('real encrypted R2 + D1 business cycle: one search call then one reference report, no JD dependency',async()=>{
 const {env,sqlite,blobs}=fixture();
 const owner=await begin(env);
 assert.equal(v5Ready(env),true);
 const firstKey=[...blobs.keys()].find(k=>k.startsWith('v5-secure-tasks/'+id+'/snapshots/'));
 assert.ok(firstKey,'encrypted initial state uses an immutable key');
 assert.equal(new TextDecoder().decode(blobs.get(firstKey)).includes(resume),false,'private CV is encrypted');
 const provider=fakeProvider();
 const profile=await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 assert.equal(profile.status,'CONTINUE');assert.equal(profile.stage,'SEARCH');
 const search=await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 assert.equal(search.status,'CONTINUE');assert.equal(search.stage,'REPORT');
 assert.equal(search.candidates_found,1);
 const score=await v5Execute(env,id,{owner,fetcher:provider.fetcher,probeSource:async()=> 'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'});
 assert.equal(score.status,'CONTINUE');assert.equal(score.qualified_reports,1);
 const result=await v5Progress(env,id,owner);
 assert.equal(result.qualified_reports,1);
 assert.equal(result.stage_usage['job-discovery'].calls,2);
 assert.ok(result.timing.first_report_at_ms>=result.timing.started_at_ms);
 assert.ok(result.timing.first_report_elapsed_ms>=0);
 assert.equal(result.timing.completed_at_ms,null);
 assert.equal(result.reports[0].reference_jd_kind,'AI_GENERATED_REFERENCE');
 assert.equal(result.reports[0].source_status,'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED');
 assert.equal(result.reports[0].resume_quote,'负责门店销售流程监督');
 assert.equal(provider.requests.length,4);
 assert.equal(provider.requests[0].tool_choice,'none');
 assert.equal(provider.requests[1].tools[0].type,'web_search');
 assert.equal(provider.requests.filter(r=>r.tool_choice==='none').length,2);
 assert.equal(provider.requests[1].input.includes(resume),false,'web search must not receive the private CV');
 assert.equal(sqlite.prepare('SELECT revision FROM hhba_v5_tasks WHERE task_id=?').get(id).revision,6);
 const stored=await v5ReadState(env,id);assert.equal(stored.reports.length,1);
 sqlite.close();
});
test('global capacity backpressure waits before paid calls and safely releases task lease',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 sqlite.exec(admissionSql);
 env.HHBA_V5_ADMISSION_ENABLED='1';
 env.HHBA_V5_GLOBAL_ACTIVE_LIMIT='1';
 const blocker=await v5AdmissionAcquire(env,'other-account-task','other-lease');
 assert.ok(blocker);
 const provider=fakeProvider();
 const waiting=await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 assert.equal(waiting.status,'WAIT');
 assert.equal(waiting.reason,'CAPACITY');
 assert.equal(provider.requests.length,0,'saturated admission pool may not spend tokens');
 assert.equal((await v5TaskRow(env,id,owner)).lease_owner,null,'task lease is freed while queued');
 assert.equal(await v5AdmissionRelease(env,blocker),true);
 const running=await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 assert.equal(running.status,'CONTINUE');
 assert.equal(provider.requests.length,1);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM hhba_v5_admission_slots WHERE lease_owner IS NOT NULL').get().n,0);
 sqlite.close();
});

test('lease contention and explicit user cancellation prevent duplicate paid work',async()=>{
 const {env,sqlite,blobs}=fixture(),owner=await begin(env);
 const first=await v5Acquire(env,id,owner);
 assert.ok(first);
 assert.equal(await v5Acquire(env,id,owner),null);
 await v5Release(env,first);
 assert.ok(await v5Acquire(env,id,owner));
 assert.equal(await v5Cancel(env,id,owner),true);
 assert.equal([...blobs.keys()].some(k=>k.startsWith('v5-secure-tasks/'+id+'/snapshots/')),true,'stopping preserves reports and encrypted task state');
 assert.equal((await v5Execute(env,id,{owner})).status,'CANCELLED');
 sqlite.close();
});
test('different signed owners cannot read or execute a private applicant task',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 const other=await v5Owner(env,'13999999999');
 await assert.rejects(()=>v5TaskRow(env,id,other),/V5_TASK_NOT_FOUND/);
 await assert.rejects(()=>v5Progress(env,id,other),/V5_TASK_NOT_FOUND/);
 assert.equal(await v5Acquire(env,id,other).catch(()=>null),null);
 assert.equal(await v5Cancel(env,id,other),false);
 const row=await v5TaskRow(env,id,owner);
 assert.equal(row.state,'RUNNING');
 sqlite.close();
});
test('revoked authenticated sessions stop background provider calls',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 sqlite.prepare('UPDATE hhba_auth_sessions SET revoked=1').run();
 let called=false;
 const result=await v5Execute(env,id,{owner,fetcher:async()=>{called=true;throw Error('should not fetch')}});
 assert.equal(result.status,'CANCELLED');
 assert.equal(called,false);
 sqlite.close();
});

test('explicit short-lived recovery authority survives natural login expiry but not revocation',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 const lease=await v5Acquire(env,id,owner),state=await v5ReadState(env,id);
 state.recovery_consent=true;
 state.background_authorized_until_ms=state.created_at+23*3600*1000;
 await v5Commit(env,lease,state);
 sqlite.prepare('UPDATE hhba_auth_sessions SET expires_at=?').run(new Date(Date.now()-60000).toISOString());
 const provider=fakeProvider();
 const first=await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 assert.equal(first.status,'CONTINUE');
 assert.equal(provider.requests.length,1,'one authorized profile request can still run');
 sqlite.prepare('UPDATE hhba_auth_sessions SET revoked=1').run();
 const after=await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 assert.equal(after.status,'CANCELLED');
 assert.equal(provider.requests.length,1,'revocation prevents any further paid request');
 sqlite.close();
});
test('older tasks cannot silently use the new recovery authority',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 sqlite.prepare('UPDATE hhba_auth_sessions SET expires_at=?').run(new Date(Date.now()-60000).toISOString());
 const out=await v5Execute(env,id,{owner,fetcher:async()=>{throw Error('must not call provider')}});
 assert.equal(out.status,'CANCELLED');
 sqlite.close();
});

test('stopped tasks retain owner-visible history and require explicit deletion to purge ciphertext',async()=>{
 const {env,sqlite,blobs}=fixture(),owner=await begin(env);
 assert.equal((await v5FindHistory(env,owner)).length,1);
 const provider=fakeProvider();
 await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 await v5Execute(env,id,{owner,fetcher:provider.fetcher,probeSource:async()=> 'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'});
 assert.equal(await v5Cancel(env,id,owner),true);
 const snapshot=await v5Progress(env,id,owner);
 assert.equal(snapshot.status,'CANCELLED');
 assert.equal(snapshot.qualified_reports,1);
 assert.equal(snapshot.reports.length,1);
 assert.equal((await v5FindHistory(env,owner))[0].state,'CANCELLED');
 assert.equal(await v5Delete(env,id,owner),true);
 assert.equal([...blobs.keys()].some(k=>k.startsWith('v5-secure-tasks/'+id+'/snapshots/')),false);
 assert.deepEqual(await v5FindHistory(env,owner),[]);
 await assert.rejects(()=>v5Progress(env,id,owner),/V5_TASK_NOT_FOUND/);
 sqlite.close();
});
test('parallel reports save the first completed report before a slower sibling returns',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 env.HHBA_V5_REPORT_CONCURRENCY='2';
 const provider=fakeProvider();
 await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 const claim=await v5Acquire(env,id,owner),state=await v5ReadState(env,id);
 state.candidates.push(normalizeJob({company:'另一个测试企业',title:'渠道运营经理',
  location:'济南',source_url:'https://careers.example.cn/jobs/second-job'}));
 await v5Commit(env,claim,state);
 let releaseSecond,signalSecond;
 const secondStarted=new Promise(resolve=>signalSecond=resolve);
 const secondGate=new Promise(resolve=>releaseSecond=resolve);
 const fetcher=async(url,opts)=>{
  const payload=JSON.parse(opts.body);
  if(payload.input?.includes('second-job')){signalSecond();await secondGate;}
  return provider.fetcher(url,opts);
 };
 const running=v5Execute(env,id,{owner,fetcher,probeSource:async()=> 'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'});
 await secondStarted;
 let partial=null;
 for(let attempt=0;attempt<40;attempt++){
  partial=await v5Progress(env,id,owner);
  if(partial.qualified_reports===1)break;
  await new Promise(resolve=>setTimeout(resolve,10));
 }
 assert.equal(partial.qualified_reports,1,'first report is already durable while second AI request is pending');
 releaseSecond();
 const result=await running;
 assert.equal(result.qualified_reports,2);
 assert.equal((await v5Progress(env,id,owner)).qualified_reports,2);
 sqlite.close();
});

test('cancel retains a live lease until the in-flight provider call exits; delete fails closed',async()=>{
 const {env,sqlite,blobs}=fixture(),owner=await begin(env);
 const claim=await v5Acquire(env,id,owner);
 assert.ok(claim);
 assert.equal(await v5Cancel(env,id,owner),true);
 const row=await v5TaskRow(env,id,owner);
 assert.equal(row.state,'CANCELLED');
 assert.equal(row.lease_owner,claim.lease,'cancellation does not pretend a pending AI call has finished');
 await assert.rejects(()=>v5Delete(env,id,owner),e=>e?.code==='V5_TASK_BUSY');
 assert.equal([...blobs.keys()].some(k=>k.startsWith('v5-secure-tasks/'+id+'/snapshots/')),true);
 await v5Release(env,claim);
 assert.equal(await v5Delete(env,id,owner),true);
 assert.equal([...blobs.keys()].some(k=>k.startsWith('v5-secure-tasks/'+id+'/snapshots/')),false);
 sqlite.close();
});

test('completed task permanent deletion removes both encrypted report and D1 history metadata',async()=>{
 const {env,sqlite,blobs}=fixture(),owner=await begin(env);
 sqlite.prepare("UPDATE hhba_v5_tasks SET state='COMPLETE',phase='COMPLETE' WHERE task_id=?").run(id);
 assert.equal(await v5Delete(env,id,owner),true);
 assert.equal([...blobs.keys()].some(k=>k.startsWith('v5-secure-tasks/'+id+'/snapshots/')),false);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM hhba_v5_tasks WHERE task_id=?').get(id).n,0);
 assert.deepEqual(await v5FindHistory(env,owner),[]);
 sqlite.close();
});

test('successful restart records prior failed executions once without inflating model usage',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 sqlite.prepare('UPDATE hhba_v5_tasks SET failure_streak=3').run();
 const result=await v5Execute(env,id,{owner,fetcher:fakeProvider().fetcher});
 assert.equal(result.status,'CONTINUE');
 const p=await v5Progress(env,id,owner);
 assert.deepEqual(p.recovery,{recovered_steps:1,recovered_failures:3});
 assert.equal(p.model_usage.input_tokens,30);
 assert.equal(sqlite.prepare('SELECT failure_streak FROM hhba_v5_tasks WHERE task_id=?').get(id).failure_streak,0);
 sqlite.close();
});

test('unfinished D1 task with completed encrypted final state closes without another paid model request',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 const state=await v5ReadState(env,id);
 state.status='COMPLETE';state.stage='COMPLETE';delete state.delivery_target; // Legacy 20-report task.
 state.reports=Array.from({length:20},(_,i)=>({source_url:'https://careers.example.cn/jobs/'+i}));
 const replacementKey=await v5WriteState(env,state);
 sqlite.prepare('UPDATE hhba_v5_tasks SET checkpoint_key=? WHERE task_id=?').run(replacementKey,id);
 let modelCalls=0;
 const r=await v5Execute(env,id,{owner,fetcher:async()=>{modelCalls++;throw Error('model must not be retried')}});
 assert.equal(r.status,'COMPLETE');
 assert.equal(r.qualified_reports,20);
 assert.equal(modelCalls,0);
 const row=await v5TaskRow(env,id,owner);
 assert.equal(row.state,'COMPLETE');
 const progress=await v5Progress(env,id,owner);
 assert.equal(progress.qualified_reports,20);
 assert.ok(progress.timing.total_elapsed_ms>=0);
 sqlite.close();
});

test('complete synthetic 21-report V5 workflow saves every real report and stops without candidate cap',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 env.HHBA_V5_REPORT_CONCURRENCY='2';
 const base=fakeProvider();
 const jobs=Array.from({length:26},(_,i)=>({
  company:'演示企业'+String(i+1),title:'区域督导',
  location:'济南',source_url:'https://careers.example.cn/jobs/synthetic-'+String(i+1),
  source_snippet:'区域销售与门店运营'
 }));
 let searches=0;
 const fetcher=async(url,opts)=>{
  const request=JSON.parse(opts.body);
  if(request.tools?.length){
   searches++;
   return Response.json({status:'completed',output:[{type:'message',content:[{
    type:'output_text',text:JSON.stringify({jobs,research_summary:'合成测试数据，不代表真实企业'})
   }]}],usage:{input_tokens:30,output_tokens:50}});
  }
  return base.fetcher(url,opts);
 };
 let result;
 for(let steps=0;steps<20;steps++){
  result=await v5Execute(env,id,{owner,fetcher,probeSource:async()=> 'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'});
  if(result.status==='COMPLETE')break;
  assert.equal(result.status,'CONTINUE','every simulated step should persist successfully');
 }
 assert.equal(result.status,'COMPLETE');
 assert.equal(result.qualified_reports,21);
 assert.equal(searches,1,'no unnecessary repeated paid search call');
 assert.equal(base.requests.length,22,'one profile and exactly 21 unique scored reports');
 const progress=await v5Progress(env,id,owner);
 assert.equal(progress.status,'COMPLETE');
 assert.equal(progress.qualified_reports,21);
 assert.equal(progress.candidates_found,26,'the bonus-report target must not cap research candidates');
 assert.equal(new Set(progress.reports.map(x=>x.source_url)).size,21);
 assert.equal(progress.stage_usage['resume-profile'].calls,1);
 assert.equal(progress.stage_usage['job-discovery'].calls,1);
 assert.equal(progress.stage_usage['reference-report'].calls,21);
 assert.deepEqual(progress.model_usage,{input_tokens:690,output_tokens:1150,cached_input_tokens:0,cache_usage_reported_calls:0});
 assert.ok(progress.timing.first_report_elapsed_ms>=0);
 assert.ok(progress.timing.total_elapsed_ms>=progress.timing.first_report_elapsed_ms);
 assert.equal(sqlite.prepare('SELECT state FROM hhba_v5_tasks WHERE task_id=?').get(id).state,'COMPLETE');
 assert.equal(sqlite.prepare('SELECT qualified_reports FROM hhba_v5_delivery_observability WHERE task_id=?').get(id)?.qualified_reports,21);
 const after=await v5Execute(env,id,{owner,fetcher:async()=>{throw Error('completed tasks must not call paid provider')}});
 assert.equal(after.status,'COMPLETE');
 sqlite.close();
});

test('immutable D1 pointer protects committed reports from stale R2 writes',async()=>{
 const {env,sqlite,blobs}=fixture(),owner=await begin(env);
 const claim=await v5Acquire(env,id,owner);
 const state=await v5ReadState(env,id);
 state.search_profile={career_summary:'测试历史版本'};
 await v5Commit(env,claim,state);
 const committed=await v5TaskRow(env,id,owner);
 const currentKey=committed.checkpoint_key;
 assert.equal((await v5ReadState(env,id)).search_profile.career_summary,'测试历史版本');
 const stale=newV5State(id,'过时的简历','错误岗位','无效城市');
 const orphanKey=await v5WriteState(env,stale);
 assert.notEqual(orphanKey,currentKey,'stale version gets a distinct immutable key');
 assert.equal((await v5ReadState(env,id)).search_profile.career_summary,'测试历史版本',
  'the current R2 state comes only from the D1 committed pointer');
 assert.equal((await v5TaskRow(env,id,owner)).checkpoint_key,currentKey);
 assert.ok(blobs.has(orphanKey));
 const old={...claim,revision:claim.revision-1};
 await assert.rejects(()=>v5Commit(env,old,stale),e=>e?.code==='V5_LEASE_LOST');
 assert.equal((await v5ReadState(env,id)).search_profile.career_summary,'测试历史版本');
 await v5Delete(env,id,owner);
 assert.equal([...blobs.keys()].filter(k=>k.startsWith('v5-secure-tasks/'+id+'/')).length,0);
 sqlite.close();
});

test('V5 can discover a new candidate while two prior reports are still running',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 env.HHBA_V5_REPORT_CONCURRENCY='2';
 const provider=fakeProvider();
 await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 const claim=await v5Acquire(env,id,owner),state=await v5ReadState(env,id);
 state.candidates.push(normalizeJob({company:'第二家企业',title:'渠道管理',
  location:'济南',source_url:'https://careers.example.cn/jobs/second-pipeline'}));
 await v5Commit(env,claim,state);
 let release,signalReport,signalDiscovery;
 const reportStarted=new Promise(resolve=>signalReport=resolve);
 const discoveryStarted=new Promise(resolve=>signalDiscovery=resolve);
 const reportGate=new Promise(resolve=>release=resolve);
 const fetcher=async(url,opts)=>{
  const body=JSON.parse(opts.body);
  if(body.tools?.length){
   signalDiscovery();
   return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',
    text:JSON.stringify({jobs:[{company:'第三家企业',title:'运营管理',location:'济南',
     source_url:'https://careers.example.cn/jobs/third-pipeline'}],
     research_summary:'另一家官网岗位线索'})}]}],usage:{input_tokens:30,output_tokens:50}});
  }
  if(body.input?.includes('second-pipeline')){signalReport();await reportGate;}
  return provider.fetcher(url,opts);
 };
 const run=v5Execute(env,id,{owner,fetcher,probeSource:async()=> 'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'});
 await Promise.all([reportStarted,discoveryStarted]);
 let partial=null;
 for(let i=0;i<40;i++){
  partial=await v5Progress(env,id,owner);
  if(partial.candidates_found===3&&partial.qualified_reports===1)break;
  await new Promise(resolve=>setTimeout(resolve,15));
 }
 assert.equal(partial.candidates_found,3,'new discovery is checkpointed before slow report returns');
 assert.equal(partial.qualified_reports,1,'first report saved while second provider request is pending');
 release();
 const final=await run;
 assert.equal(final.status,'CONTINUE');
 assert.equal(final.qualified_reports,2);
 assert.equal((await v5Progress(env,id,owner)).candidates_found,3);
 sqlite.close();
});

test('consented V5 report archive survives temporary task deletion and is encrypted with owner access',async()=>{
 const {env,sqlite,blobs}=fixture(),owner=await begin(env);
 const {v5ArchiveCreate,v5ArchiveGet,v5ArchiveList,v5ArchiveDelete}=
  await import('../functions/_lib/v5-archive.js');
 const provider=fakeProvider();
 await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 await v5Execute(env,id,{owner,fetcher:provider.fetcher,probeSource:async()=> 'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'});
 assert.equal(await v5Cancel(env,id,owner),true);
 await assert.rejects(()=>v5ArchiveCreate(env,id,owner),e=>e.code==='V5_ARCHIVE_CONSENT_REQUIRED');
 const saved=await v5ArchiveCreate(env,id,owner,{consent:true});
 assert.equal(saved.archived,true);
 assert.equal(saved.report_count,1);
 const again=await v5ArchiveCreate(env,id,owner,{consent:true});
 assert.equal(again.already_saved,true);
 assert.equal((await v5ArchiveList(env,owner)).length,1);
 const row=sqlite.prepare('SELECT snapshot_key FROM hhba_v5_report_archives_v2 WHERE task_id=?').get(id);
 assert.ok(row.snapshot_key.startsWith('v5-report-archives/'));
 assert.equal(new TextDecoder().decode(blobs.get(row.snapshot_key)).includes(resume),false);
 const other=await v5Owner(env,'13999999999');
 await assert.rejects(()=>v5ArchiveGet(env,id,other),e=>e.code==='V5_ARCHIVE_NOT_FOUND');
 await v5Delete(env,id,owner);
 const archived=await v5ArchiveGet(env,id,owner);
 assert.equal(archived.reports.length,1,'archive readable even after short-lived task was deleted');
 assert.equal(await v5ArchiveDelete(env,id,owner),true);
 assert.equal(blobs.has(row.snapshot_key),false);
 assert.deepEqual(await v5ArchiveList(env,owner),[]);
 sqlite.close();
});

test('refill dispatches a third report before a slow sibling completes',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 env.HHBA_V5_REPORT_CONCURRENCY='2';
 const provider=fakeProvider();
 await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 const claim=await v5Acquire(env,id,owner),state=await v5ReadState(env,id);
 for(const slug of ['slow-slot','fast-slot','refilled-slot']){
  state.candidates.push(normalizeJob({company:slug,title:'渠道管理',location:'济南',
   source_url:'https://careers.example.cn/jobs/'+slug}));
 }
 await v5Commit(env,claim,state);
 let release,signal;
 const gate=new Promise(resolve=>release=resolve);
 const started=new Promise(resolve=>signal=resolve);
 const fetcher=async(url,opts)=>{
  const input=JSON.parse(opts.body).input||'';
  if(input.includes('/slow-slot'))await gate;
  if(input.includes('/refilled-slot'))signal();
  return provider.fetcher(url,opts);
 };
 const running=v5Execute(env,id,{owner,fetcher,probeSource:async()=> 'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'});
 const dispatched=await Promise.race([started.then(()=>true),new Promise(r=>setTimeout(()=>r(false),1500))]);
 let partial;
 for(let i=0;i<50;i++){
  partial=await v5Progress(env,id,owner);
  if(partial.qualified_reports===2)break;
  await new Promise(r=>setTimeout(r,10));
 }
 release();
 const result=await running;
 assert.equal(dispatched,true,'a freed slot must accept the next pending report');
 assert.equal(partial.qualified_reports,2,'two reports checkpoint before the slow call ends');
 assert.equal(result.qualified_reports,3);
 sqlite.close();
});

test('V5 discovery survives into public catalog and is reused by a new private matching task',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env),provider=fakeProvider();
 sqlite.exec(readFileSync(new URL('../d1/20261201_v5_public_source_hints.sql',import.meta.url),'utf8'));
 sqlite.exec(readFileSync(new URL('../d1/0090_v4_public_job_assets.sql',import.meta.url),'utf8'));
 env.HHBA_JOB_JD_DB=env.HHBA_PNVS_AUTH_DB;
 env.HHBA_V5_PUBLIC_ASSETS_ENABLED='1';
 await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 const first=await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 assert.equal(first.candidates_found,1);
 const stored=sqlite.prepare('SELECT * FROM hhba_v5_public_source_hints').all();
 assert.equal(stored.length,1,'first search writes one deduplicated public source hint');
 assert.equal(stored[0].source_status,'UNVERIFIED');
 assert.equal(JSON.stringify(stored).includes(resume),false,'CV is not in shared catalog');
 await v5Execute(env,id,{owner,fetcher:provider.fetcher,
  probeSource:async()=> 'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'});
 assert.equal(sqlite.prepare('SELECT source_status FROM hhba_v5_public_source_hints').get().source_status,
  'REACHABLE_UNVERIFIED_JD');
 await v5Cancel(env,id,owner);
 const secondId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 await begin(env,secondId);
 await v5Execute(env,secondId,{owner,fetcher:provider.fetcher});
 const reused=await v5Execute(env,secondId,{owner,fetcher:provider.fetcher});
 const second=await v5ReadState(env,secondId);
 assert.equal(reused.status,'CONTINUE');
 assert.equal(second.public_assets_reused,1,'second task reuses independent public metadata');
 assert.equal(second.candidates[0].evidence_origin,'PUBLIC_SOURCE_HINT');
 assert.equal(second.candidates[0].source_status,'SOURCE_NOT_VERIFIED','the second task performs a new live source check');
 assert.ok(second.candidates[0].source_checked_at,'cached source was probed again');
 assert.ok(sqlite.prepare('SELECT reuse_count FROM hhba_v5_public_source_hints').get().reuse_count>=1);
 sqlite.close();
});

test('a rich cached library speeds reports without replacing fresh AI job discovery',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 sqlite.exec(readFileSync(new URL('../d1/20261201_v5_public_source_hints.sql',import.meta.url),'utf8'));
 env.HHBA_JOB_JD_DB=env.HHBA_PNVS_AUTH_DB;
 env.HHBA_V5_PUBLIC_ASSETS_ENABLED='1';
 const {v5SaveDiscoveredPublicHints}=await import('../functions/_lib/v5-public-assets.js');
 const cached=Array.from({length:28},(_,i)=>({company:'测试缓存企业'+i,
  title:'区域督导',location:'济南',
  source_url:'https://careers.example.cn/jobs/cached-'+i}));
 assert.equal(await v5SaveDiscoveredPublicHints(env,cached),28);
 const provider=fakeProvider();
 let freshSearches=0;
 const fetcher=async(url,opts)=>{
  if(JSON.parse(opts.body)?.tools?.length)freshSearches++;
  return provider.fetcher(url,opts);
 };
 await v5Execute(env,id,{owner,fetcher});
 const outcome=await v5Execute(env,id,{owner,fetcher,
  probeSource:async()=> 'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'});
 assert.equal(freshSearches,1,'cached candidates do not suppress independent AI search');
 assert.ok(outcome.qualified_reports>=1,'cached public hints deliver reports in parallel');
 const state=await v5ReadState(env,id);
 assert.equal(state.public_assets_reused,28);
 assert.equal(state.search_rounds,1,'fresh search round is counted separately from cached reuse');
 sqlite.close();
});

test('pre-authorized V5 archive survives stop; opt-out is the default',async()=>{
 const {env,sqlite,blobs}=fixture(),owner=await begin(env);
 const {v5ArchiveOnCompletion}=await import('../functions/_lib/v5-executor.js');
 assert.deepEqual(await v5ArchiveOnCompletion(env,id,owner),{enabled:false,archived:false});
 const state=await v5ReadState(env,id);state.auto_archive_consent=true;
 const claim=await v5Acquire(env,id,owner);await v5Commit(env,claim,state);
 const provider=fakeProvider();
 await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 await v5Execute(env,id,{owner,fetcher:provider.fetcher,probeSource:async()=> 'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'});
 await v5Cancel(env,id,owner);
 assert.deepEqual(await v5ArchiveOnCompletion(env,id,owner),{enabled:true,archived:true});
 const {v5ArchiveList,v5ArchiveGet}=await import('../functions/_lib/v5-archive.js');
 assert.equal((await v5ArchiveList(env,owner)).length,1);
 assert.equal((await v5ArchiveGet(env,id,owner)).reports.length,1);
 const row=sqlite.prepare('SELECT snapshot_key FROM hhba_v5_report_archives_v2 WHERE task_id=?').get(id);
 assert.equal(new TextDecoder().decode(blobs.get(row.snapshot_key)).includes(resume),false);
 assert.equal((await v5ArchiveOnCompletion(env,id,owner)).archived,true);
 sqlite.close();
});
test('default V5 cancellation cannot silently archive private reports',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 await v5Cancel(env,id,owner);
 const {v5ArchiveOnCompletion}=await import('../functions/_lib/v5-executor.js');
 assert.deepEqual(await v5ArchiveOnCompletion(env,id,owner),{enabled:false,archived:false});
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM hhba_v5_report_archives').get().n,0);
 sqlite.close();
});

test('all 21 real V5 reports fit in a durable archive; legacy 20-row schema remains readable',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 const checkpoint=await v5ReadState(env,id),claim=await v5Acquire(env,id,owner);
 checkpoint.status='COMPLETE';checkpoint.stage='COMPLETE';
 checkpoint.reports=Array.from({length:21},(_,i)=>({
  kind:'V5_AI_REFERENCE_REPORT',source_url:'https://careers.example.cn/job/'+i,
  reference_jd:'AI reference only',match_score:75,title:'Regional role '+i
 }));
 await v5Commit(env,claim,checkpoint);
 const {v5ArchiveCreate,v5ArchiveGet,v5ArchiveList}=await import('../functions/_lib/v5-archive.js');
 const saved=await v5ArchiveCreate(env,id,owner,{consent:true});
 assert.equal(saved.archived,true);assert.equal(saved.report_count,21);
 const metadata=sqlite.prepare('SELECT report_count FROM hhba_v5_report_archives_v2 WHERE task_id=?').get(id);
 assert.equal(metadata.report_count,21);
 assert.equal((await v5ArchiveList(env,owner))[0].report_count,21);
 assert.equal((await v5ArchiveGet(env,id,owner)).reports.length,21);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM hhba_v5_report_archives').get().n,0);
 sqlite.close();
});

test('streamed source is checkpointed instantly, but duplicate callbacks do not rewrite full R2 state',async()=>{
 const {env,sqlite,blobs}=fixture(),owner=await begin(env);
 const claim=await v5Acquire(env,id,owner),state=await v5ReadState(env,id);
 state.search_profile={career_summary:'具有渠道团队管理及区域督导的真实工作背景',
  role_directions:['区域督导'],skills:['培训'],industry_experience:['零售']};
 state.stage='SEARCH';
 await v5Commit(env,claim,state);
 env.HHBA_V5_STREAM_ENABLED='1';
 const candidate={company:'官网测试公司',title:'区域督导',location:'济南',
  source_url:'https://careers.example.cn/jobs/stream-123',source_snippet:'公开职位描述'};
 const modelResult={jobs:[candidate,candidate],research_summary:'独立企业官网岗位研究'};
 const fullText=JSON.stringify(modelResult);
 const complete={status:'completed',output:[{type:'message',content:[{type:'output_text',text:fullText}]}],
  usage:{input_tokens:22,output_tokens:33}};
 let streamController;
 const stream=new ReadableStream({start(controller){
  streamController=controller;
  const text='{"jobs":['+JSON.stringify(candidate)+','+JSON.stringify(candidate)+',';
  controller.enqueue(new TextEncoder().encode('event: response.output_text.delta\n'+
   'data: '+JSON.stringify({type:'response.output_text.delta',delta:text})+'\n\n'));
 }});
 const fetcher=async()=>new Response(stream,{status:200,headers:{'content-type':'text/event-stream'}});
 const inFlight=v5Execute(env,id,{owner,fetcher});
 let observed=null;
 for(let tick=0;tick<70;tick++){
  const progress=await v5Progress(env,id,owner);
  if(progress.candidates_found>0){observed=progress;break;}
  await new Promise(resolve=>setTimeout(resolve,20));
 }
 assert.ok(observed,'first full object must appear before model completes');
 assert.equal(observed.candidates_found,1);
 assert.equal(observed.jobs_reviewed,0);
 assert.equal(observed.research_candidates[0].provisional,true);
 streamController.enqueue(new TextEncoder().encode('event: response.output_text.delta\n'+
  'data: '+JSON.stringify({type:'response.output_text.delta',delta:'],"research_summary":"'+modelResult.research_summary+'"}'})+'\n\n'));
 streamController.enqueue(new TextEncoder().encode('event: response.completed\n'+
  'data: '+JSON.stringify({type:'response.completed',response:complete})+'\n\n'));
 streamController.close();
 const finished=await inFlight;
 assert.equal(finished.status,'CONTINUE');
 const stored=await v5ReadState(env,id);
 assert.equal(stored.search_rounds,1);
 assert.equal(stored.candidates.length,1);
 assert.equal(stored.candidates[0].reference_status,'PENDING');
 assert.equal(stored.empty_searches,0);
 assert.equal(blobs.size,5,'initial, setup, one provisional, final search and final commit only');
 sqlite.close();
});

test('large compressed R2 checkpoint remains AES-GCM private and restores all 21 reports',async()=>{
 const {env,sqlite,blobs}=fixture(),owner=await begin(env);
 const claim=await v5Acquire(env,id,owner),state=await v5ReadState(env,id);
 state.status='COMPLETE';state.stage='COMPLETE';
 state.candidates=Array.from({length:350},(_,i)=>normalizeJob({
  company:'企业官网示例'+i,title:'区域督导',location:'济南',
  source_url:'https://careers.example.cn/jobs/source-'+i
 }));
 state.reports=Array.from({length:21},(_,i)=>({
  source_url:'https://careers.example.cn/jobs/source-'+i,title:'区域督导',
  reference_jd:'岗位参考详情与职责，实际工作要求以官网为准。'.repeat(120),
  reason:'根据完整简历证据匹配。'.repeat(50),match_score:80
 }));
 await v5Commit(env,claim,state);
 const row=await v5TaskRow(env,id,owner),packed=blobs.get(row.checkpoint_key);
 assert.ok(packed?.byteLength>100,'state is still stored as encrypted R2 binary');
 assert.equal(new TextDecoder().decode(packed).includes('岗位参考详情'),false);
 const key=await crypto.subtle.importKey('raw',
  await crypto.subtle.digest('SHA-256',new TextEncoder().encode('hhba-v5-isolated:'+env.HHBA_V5_STORAGE_SECRET)),
  {name:'AES-GCM'},false,['decrypt']);
 const plaintext=new Uint8Array(await crypto.subtle.decrypt({
  name:'AES-GCM',iv:packed.subarray(0,12),additionalData:new TextEncoder().encode('v5:'+id)
 },key,packed.subarray(12)));
 assert.match(new TextDecoder().decode(plaintext.subarray(0,20)),/^HHBA-V5-GZIP-1/);
 const reopened=await v5ReadState(env,id);
 assert.equal(reopened.reports.length,21);
 assert.equal(reopened.candidates.length,350);
 assert.equal(reopened.resume,resume);
 sqlite.close();
});

class PreviewAdmissionKV{
 constructor(){this.value=undefined;this.writes=0;}
 get(){return this.value===undefined?undefined:structuredClone(this.value);}
 put(_key,value){this.value=structuredClone(value);this.writes++;}
}
function previewAdmissionService(){
 const kv=new PreviewAdmissionKV();
 const coordinator=new V5AdmissionCoordinator({storage:{kv}},{HHBA_V5_GLOBAL_ACTIVE_LIMIT:'4'});
 return {kv,coordinator,service:{fetch:request=>coordinator.fetch(request)}};
}
async function callPreviewAdmission(coordinator,body){
 const response=await coordinator.fetch(new Request('https://admission.internal/v5/admission',{
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),
 }));
 return {status:response.status,data:await response.json()};
}
test('preview executor waits at full DO capacity before any paid provider call and never writes D1 admission slots',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 sqlite.exec(admissionSql);
 env.HHBA_V5_ADMISSION_ENABLED='1';env.HHBA_V5_GLOBAL_ACTIVE_LIMIT='4';
 env.CF_PAGES_BRANCH='feat-hhba-v5-isolated-preview-20261209';
 const {coordinator}=previewAdmissionService();
 env.HHBA_V5_MATCH_BACKGROUND={fetch:request=>coordinator.fetch(request)};
 for(let n=1;n<=4;n++){
  const task_id='bbbbbbbb-bbbb-4bbb-8bbb-'+String(n).padStart(12,'0');
  const result=await callPreviewAdmission(coordinator,{action:'claim',task_id,lease:'blocker-lease-'+n});
  assert.equal(result.data.outcome,'ADMITTED');
 }
 const provider=fakeProvider();
 const waiting=await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 assert.equal(waiting.status,'WAIT');
 assert.equal(waiting.reason,'CAPACITY');
 assert.equal(provider.requests.length,0,'a full DO pool must prevent paid provider calls');
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM hhba_v5_admission_slots WHERE lease_owner IS NOT NULL').get().n,0,
  'preview executor must not fall back to D1 admission writes');
 assert.equal((await v5TaskRow(env,id,owner)).lease_owner,null,'the queued task releases its D1 task lease');
 for(let n=1;n<=4;n++){
  const task_id='bbbbbbbb-bbbb-4bbb-8bbb-'+String(n).padStart(12,'0');
  await callPreviewAdmission(coordinator,{action:'release',task_id,lease:'blocker-lease-'+n});
 }
 sqlite.close();
});

test('preview executor acquires and releases the DO permit around a real V5 step without touching D1 admission',async()=>{
 const {env,sqlite}=fixture(),owner=await begin(env);
 sqlite.exec(admissionSql);
 env.HHBA_V5_ADMISSION_ENABLED='1';env.HHBA_V5_GLOBAL_ACTIVE_LIMIT='4';
 env.CF_PAGES_BRANCH='feat-hhba-v5-isolated-preview-20261209';
 const {kv,coordinator}=previewAdmissionService();
 env.HHBA_V5_MATCH_BACKGROUND={fetch:request=>coordinator.fetch(request)};
 const provider=fakeProvider();
 const result=await v5Execute(env,id,{owner,fetcher:provider.fetcher});
 assert.equal(result.status,'CONTINUE');
 assert.equal(provider.requests.length,1);
 const status=await callPreviewAdmission(coordinator,{action:'status'});
 assert.equal(status.data.occupiedSlots,0,'executor finally block releases the DO permit');
 assert.equal(kv.writes,2,'one permit acquire and one permit release are persisted');
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM hhba_v5_admission_slots WHERE lease_owner IS NOT NULL').get().n,0,
  'preview V5 executor must not write D1 admission slots');
 sqlite.close();
});
