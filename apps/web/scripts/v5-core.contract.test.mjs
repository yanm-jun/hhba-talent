import test from 'node:test';
import assert from 'node:assert/strict';
import {newV5State,normalizeJob,jobUrl,addResearchBatch,acceptsReport,putReport,
 publicSnapshot,V5_TARGET,V5_BONUS_TARGET,v5ReportTarget,v5RankReports,v5RememberJournal} from '../functions/_lib/v5-core.js';
import {v5Provider,v5ParseJson,discoveryPrompt,reportPrompt} from '../functions/_lib/v5-provider.js';
const resume='任职山东区域督导，负责门店团队培训、销售流程跟进、CRM 数据分析和活动复盘。';
const id='11111111-1111-4111-8111-111111111111';
const url=i=>'https://careers.example.cn/jobs/regional-operations-'+i;
const candidate=i=>({company:'虚构测试企业'+i,title:'区域门店运营经理',location:'济南',source_url:url(i),source_snippet:'门店培训和渠道运营'});
const reference='这是一份 AI 参考 JD，仅根据岗位方向生成，不代表企业公开的具体招聘要求。区域运营岗位通常需要监督多个门店的销售管理、培训计划制定、渠道伙伴沟通、信息系统数据分析和活动复盘，协调总部及区域团队完善服务流程和执行质量，评估工作进度，发现运营问题并推进持续改善。';
const validReport=()=>({
 decision:'RECOMMEND',match_score:83,reference_jd:reference,jd_quote:'监督多个门店的销售管理',
 resume_quote:'负责门店团队培训',reason:'在门店管理和培训流程上有可迁移经验',
 comparisons:[{requirement:'门店培训',resume_evidence:'负责门店团队培训',status:'MATCH',analysis:'已有实际经验'},
 {requirement:'渠道管理',resume_evidence:'销售流程跟进',status:'PARTIAL',analysis:'经历相关但需进一步验证管理范围'}],
 strengths:['已有真实门店经验'],gaps:['完整管理范围尚缺证据'],advice:['补充现有经历中的明确执行指标']
});
test('search preserves concrete company vacancies and excludes boards/duplicates',()=>{
 const state=newV5State(id,resume,'督导','济南');
 const first=addResearchBatch(state,[candidate(1),candidate(1),
  {...candidate(2),source_url:'https://www.linkedin.com/jobs/view/123'},
  {...candidate(3),source_url:'http://careers.example.cn/jobs/3'},
  {...candidate(4),source_url:'https://careers.example.cn/jobs/regional-operations-4?utm_source=ad'}]);
 assert.equal(first.added,2);assert.equal(state.candidates.length,2);assert.equal(state.stage,'REPORT');
 assert.equal(jobUrl('https://www.indeed.com/viewjob?jk=1'),null);
 assert.equal(jobUrl('https://127.0.0.1/internal'),null);
 assert.equal(jobUrl('https://192.168.1.100/jobs/1'),null);
 assert.equal(jobUrl('https://careers.example.cn/jobs/one?utm_source=x'),'https://careers.example.cn/jobs/one');
 const next=addResearchBatch(state,[candidate(5)]);
 assert.equal(next.added,1);assert.equal(state.search_rounds,2);
});
test('source-proof sorting prioritizes verified JD but never manipulates match score',()=>{
 const official={source_url:'https://careers.example.cn/jobs/a',match_score:57,
  reference_jd_kind:'VERIFIED_OFFICIAL_JD',jd_version_id:'jd_'+'1'.repeat(32),jd_sha256:'2'.repeat(64)};
 const reachable={source_url:'https://careers.example.cn/jobs/b',match_score:99,
  reference_jd_kind:'AI_GENERATED_REFERENCE',source_status:'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED'};
 assert.deepEqual([reachable,official].sort(v5RankReports),[official,reachable]);
 assert.deepEqual([official,reachable].sort(v5RankReports).map(r=>r.match_score),[57,99]);
});
test('V5 grounding requires literal CV quote and literal AI reference JD quote',()=>{
 const job=normalizeJob(candidate(1));
 const good=acceptsReport(validReport(),resume,job);
 assert.equal(good.kind,'ACCEPT');
 assert.equal(good.report.reference_jd_kind,'AI_GENERATED_REFERENCE');
 assert.equal(good.report.source_status,'NOT_VERIFIED');
 assert.equal(acceptsReport({...validReport(),resume_quote:'毕业于哈佛大学'},resume,job).reason,'RESUME_EVIDENCE');
 assert.equal(acceptsReport({...validReport(),jd_quote:'这是企业明确要求的硕士学历'},resume,job).reason,'REFERENCE_JD_EVIDENCE');
 assert.equal(acceptsReport({...validReport(),match_score:101},resume,job).reason,'SCORE');
 assert.equal(acceptsReport({decision:'DECLINE',reason:'需外语能力，现有简历缺证据'},resume,job).kind,'DECLINE');
});
test('new tasks deliver 21 independently qualified reports for the 20-report promise',()=>{
 const state=newV5State(id,resume,'督导','济南');
 const jobs=Array.from({length:35},(_,i)=>candidate(i+1));
 assert.equal(addResearchBatch(state,jobs).added,35);
 const first=state.candidates[0];
 assert.equal(putReport(state,first.id,{kind:'DECLINE',reason:'缺少资格'}),true);
 assert.equal(state.reports.length,0);
 for(const j of state.candidates.slice(1,22)){
  assert.equal(putReport(state,j.id,acceptsReport(validReport(),resume,j)),true);
 }
 assert.equal(state.reports.length,V5_BONUS_TARGET);
 assert.equal(state.status,'COMPLETE');
 assert.equal(state.candidates.length,35);
 assert.equal(publicSnapshot(state).qualified_reports,21);
 assert.equal(publicSnapshot(state).target,20);
 assert.equal(publicSnapshot(state).delivery_target,21);
 assert.equal(publicSnapshot(state).reports.length,21);
 assert.equal(publicSnapshot(state).excluded_jobs,1);
});
test('invalid reports cannot inflate the visible total',()=>{
 const state=newV5State(id,resume,'督导','济南');
 addResearchBatch(state,[candidate(1)]);
 const job=state.candidates[0];
 putReport(state,job.id,{kind:'INVALID',reason:'RESUME_EVIDENCE'});
 assert.equal(job.reference_status,'PENDING');
 putReport(state,job.id,{kind:'INVALID',reason:'RESUME_EVIDENCE'});
 assert.equal(job.reference_status,'NEEDS_REVIEW');
 assert.equal(state.reports.length,0);
 assert.equal(state.stage,'SEARCH');
});
test('provider defaults preserve private relay origin and never forward key elsewhere',()=>{
 const opts={HHBA_MATCH_OPENAI_API_KEY:'secret-of-sufficient-length'};
 assert.ok(v5Provider(opts));
 assert.equal(v5Provider({...opts,HHBA_AGENT_RELAY_BASE_URL:'https://elsewhere.example/v1'}),null);
 assert.equal(v5Provider({...opts,HHBA_AGENT_RELAY_BASE_URL:'http://unsafe.example'}),null);
 const state=newV5State(id,resume,'督导','济南');
 state.search_profile={career_summary:'已具备门店和区域运营管理经验',skills:['培训管理']};
 assert.deepEqual(discoveryPrompt(state).tools,[{type:'web_search'}]);
 assert.ok(!discoveryPrompt(state).input.includes(resume),'raw resume must not be sent to public web-search stage');
 assert.equal(reportPrompt(state,normalizeJob(candidate(1))).tool_choice,'none');
 assert.deepEqual(v5ParseJson({output:[{type:'message',content:[{type:'output_text',text:'{"jobs":[]}'}]}]}),{jobs:[]});
});


test('public URL probe verifies availability only; it never claims a real employer JD',async()=>{
 const {v5ProbeJobSource}=await import('../functions/_lib/v5-source-check.js');
 const calls=[];
 const fetcher=async(u,opts)=>{calls.push([u,opts.method,opts.redirect]);return new Response(null,{status:200});};
 assert.equal(await v5ProbeJobSource('https://careers.example.cn/jobs/1',{fetcher}),
  'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED');
 assert.equal(calls.length,1);assert.equal(calls[0][1],'HEAD');assert.equal(calls[0][2],'manual');
 assert.equal(await v5ProbeJobSource('https://careers.example.cn/jobs/2',{
  fetcher:async()=>new Response(null,{status:404})}),'SOURCE_CLOSED');
 assert.equal(await v5ProbeJobSource('https://careers.example.cn/jobs/3',{
  fetcher:async()=>new Response(null,{status:403})}),'SOURCE_NOT_VERIFIED');
 assert.equal(await v5ProbeJobSource('https://127.0.0.1/private',{fetcher}),'SOURCE_REJECTED');
 assert.equal(calls.length,1,'private network URL must never be requested');
 const methods=[];
 const fallback=async(_url,opts)=>{
  methods.push(opts.method);
  if(opts.method==='HEAD')throw Error('blocked');
  return new Response(null,{status:200});
 };
 assert.equal(await v5ProbeJobSource('https://careers.example.cn/jobs/4',{fetcher:fallback}),
  'SOURCE_PAGE_REACHABLE_JD_UNCONFIRMED');
 assert.deepEqual(methods,['HEAD','GET']);
 assert.equal(await v5ProbeJobSource('https://careers.example.cn/jobs/5',{
  fetcher:async(_url,opts)=>{if(opts.method==='HEAD')throw Error('timeout');return new Response(null,{status:404});}
 }), 'SOURCE_NOT_VERIFIED','one failed HEAD cannot prove a vacancy closed');
});

test('opt-in SSE decoding waits for completed Responses event and rejects incomplete streams',async()=>{
 const {v5Call,v5ReadResponseStream}=await import('../functions/_lib/v5-provider.js');
 const output={status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"jobs":[]}'}]}],
  usage:{input_tokens:12,output_tokens:4}};
 const events='event: response.output_text.delta\ndata: '+JSON.stringify({type:'response.output_text.delta',delta:'{"jobs":[]}'})+
  '\n\nevent: response.completed\ndata: '+JSON.stringify({type:'response.completed',response:output})+'\n\n';
 const env={HHBA_MATCH_OPENAI_API_KEY:'fake-test-key-sufficiently-long',HHBA_V5_STREAM_ENABLED:'1'};
 let requestedStreaming=false;
 const fetcher=async(_url,init)=>{
  requestedStreaming=JSON.parse(init.body).stream;
  return new Response(events,{status:200,headers:{'content-type':'text/event-stream'}});
 };
 const out=await v5Call(env,{input:'test'},'job-discovery',{fetcher});
 assert.equal(requestedStreaming,true);
 assert.deepEqual(out.json,{jobs:[]});
 assert.equal(out.usage.input_tokens,12);
 await assert.rejects(()=>v5ReadResponseStream(new Response(
  'event: response.failed\ndata: {"type":"response.failed"}\n\n',
  {headers:{'content-type':'text/event-stream'}})),/AI_V5_PROVIDER_INCOMPLETE/);
});
test('stream opt-in remains compatible with relays returning a completed JSON response',async()=>{
 const {v5Call}=await import('../functions/_lib/v5-provider.js');
 const env={HHBA_MATCH_OPENAI_API_KEY:'fake-test-key-sufficiently-long',HHBA_V5_STREAM_ENABLED:'1'};
 const fake=async()=>Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"jobs":[]}'}]}]});
 assert.deepEqual((await v5Call(env,{input:'x'},'job-discovery',{fetcher:fake})).json,{jobs:[]});
});

test('V5 reuses only fresh, public official source hints and never caches applicant-specific data',async()=>{
 const {v5PublicAssetHints}=await import('../functions/_lib/v5-public-assets.js');
 const queries=[],bindings=[];
 const db={prepare:q=>{queries.push(q);return {
  bind:(...args)=>{
   bindings.push(args);
   return {all:async()=>({results:q.includes("source_status='CLOSED' AND url IN")?[]:[{
    url:'https://careers.example.cn/jobs/123',company:'测试公司',
    title:'区域督导',location:'济南',checked_at:new Date().toISOString()
   }]})};
  }
 }}};
 const env={HHBA_V5_PUBLIC_ASSETS_ENABLED:'1',HHBA_JOB_JD_DB:db};
 const profile={role_directions:['区域督导'],career_summary:'PRIVATE_RESUME_MUST_NEVER_BE_PERSISTED'};
 const hints=await v5PublicAssetHints(env,profile,'区域督导');
 assert.equal(hints.length,1);
 assert.equal(hints[0].evidence_origin,'PUBLIC_OFFICIAL_ASSET_HINT');
 assert.ok(queries.some(q=>/kind=.*OFFICIAL/.test(q)),'reads independently confirmed V4 index');
 assert.equal(bindings.some(args=>args.some(x=>String(x).includes('PRIVATE_RESUME'))),false);
 assert.deepEqual(await v5PublicAssetHints({...env,HHBA_V5_PUBLIC_ASSETS_ENABLED:'0'},profile,'区域督导'),[]);
 assert.deepEqual(await v5PublicAssetHints({HHBA_V5_PUBLIC_ASSETS_ENABLED:'1'},profile,'区域督导'),[]);
});

test('V5 evidence calibration never increases AI scores or treats reference JD as official',async()=>{
 const {acceptsReport}=await import('../functions/_lib/v5-core.js');
 const cv='实际做过门店培训和区域销售，不具备生产工艺研发背景。';
 const job={company:'模拟企业',title:'岗位',location:'济南',source_url:'https://careers.example.cn/jobs/sample',source_status:'NOT_VERIFIED'};
 const jd='这是明确标注为AI生成的参考JD。'.repeat(10);
 const body={decision:'RECOMMEND',match_score:99,resume_quote:'实际做过门店培训',
  reference_jd:jd,jd_quote:'明确标注为AI生成的参考JD',reason:'只满足部分要求',
  comparisons:[{requirement:'培训',resume_evidence:'门店培训',status:'MATCH',analysis:'有真实证据'},
  {requirement:'工艺研发',resume_evidence:'',status:'GAP',analysis:'没有相关证据'}],
  strengths:['门店培训'],advice:['积累研发经验']};
 const assessment=acceptsReport(body,cv,job);
 assert.equal(assessment.kind,'ACCEPT');
 assert.equal(assessment.report.model_proposed_score,99);
 assert.equal(assessment.report.evidence_coverage_percent,50);
 assert.equal(assessment.report.match_score,60);
 assert.equal(assessment.report.reference_jd_kind,'AI_GENERATED_REFERENCE');
 const second=acceptsReport({...body,match_score:35},cv,job);
 assert.equal(second.report.match_score,35,'never invent a score uplift');
});
test('V5 adaptive concurrency backs down on failures and only scales after fast stable calls',async()=>{
 const {v5Concurrency}=await import('../functions/_lib/v5-executor.js');
 const env={HHBA_V5_REPORT_CONCURRENCY:'3'};
 const healthy={stage_usage:{'reference-report':{calls:6,total_latency_ms:60000}}};
 assert.equal(v5Concurrency(env,{},{}),2);
 assert.equal(v5Concurrency(env,healthy,{}),3);
 assert.equal(v5Concurrency(env,healthy,{failure_streak:1}),1);
 assert.equal(v5Concurrency(env,healthy,{last_error_code:'AI_V5_PROVIDER_RATE_LIMIT'}),1);
 assert.equal(v5Concurrency(env,{...healthy,provider_throttle_until:Date.now()+60000},{}),1);
 assert.equal(v5Concurrency({HHBA_V5_REPORT_CONCURRENCY:'1'},healthy,{}),1);
 const fast={stage_usage:{'reference-report':{calls:8,total_latency_ms:80000}}};
 assert.equal(v5Concurrency({HHBA_V5_REPORT_CONCURRENCY:'8'},fast,{}),8);
 assert.equal(v5Concurrency({HHBA_V5_REPORT_CONCURRENCY:'8'},healthy,{}),4);
 assert.equal(v5Concurrency({HHBA_V5_REPORT_CONCURRENCY:'8'},fast,{failure_streak:1}),1);
 assert.equal(v5Concurrency({HHBA_V5_REPORT_CONCURRENCY:'99'},fast,{}),8);
 const eight={stage_usage:{'reference-report':{calls:8,total_latency_ms:80000}}};
 assert.equal(v5Concurrency({HHBA_V5_REPORT_CONCURRENCY:'8'},eight,{}),8);
 assert.equal(v5Concurrency({HHBA_V5_REPORT_CONCURRENCY:'8'},healthy,{}),4);
 assert.equal(v5Concurrency({HHBA_V5_REPORT_CONCURRENCY:'8'},
  {stage_usage:{'reference-report':{calls:8,total_latency_ms:400000}}},{}),2);
 assert.equal(v5Concurrency({HHBA_V5_REPORT_CONCURRENCY:'99'},eight,{}),8,'provider protection cap');
 assert.equal(v5Concurrency({HHBA_V5_REPORT_CONCURRENCY:'8'},eight,{failure_streak:2}),1);
});

test('V5 live event stream emits only committed revision and no report or CV content',async()=>{
 const {v5EventStream}=await import('../functions/_lib/v5-events.js');
 const row={revision:5,state:'RUNNING',phase:'REPORT',resume:'PRIVATE_CV_MUST_NOT_LEAK',
  reports:[{company:'PRIVATE_RESULTS'}]};
 const response=v5EventStream({},'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','owner',{
  since:4,priorState:'RUNNING',priorPhase:'REPORT',read:async()=>row,maxChecks:1
 });
 assert.equal(response.status,200);
 assert.match(response.headers.get('content-type'),/text\/event-stream/);
 const body=await response.text();
 assert.match(body,/event: progress/);
 assert.match(body,/"revision":5/);
 assert.doesNotMatch(body,/PRIVATE_CV_MUST_NOT_LEAK|PRIVATE_RESULTS/);
});
test('V5 event stream also notices cancellation when revision is unchanged',async()=>{
 const {v5EventStream}=await import('../functions/_lib/v5-events.js');
 const response=v5EventStream({},'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','owner',{
  since:4,priorState:'RUNNING',priorPhase:'REPORT',
  read:async()=>({revision:4,state:'CANCELLED',phase:'CANCELLED'}),maxChecks:1
 });
 const data=await response.text();
 assert.match(data,/"state":"CANCELLED"/);
});

test('V5 reference JD safely enters the existing original-Word optimization without invented verification',async()=>{
 const {v5OptimizationJob,emptyV5OptimizationProfile}=
  await import('../src/services/v5OptimizationBridge.mjs');
 const result=v5OptimizationJob({
  company:'示例企业',title:'区域督导',location:'济南',
  source_url:'https://careers.example.cn/jobs/123',match_score:76,
  reference_jd:'这是AI参考职责，不是官方核实内容。',
  comparisons:[{requirement:'团队培训',status:'MATCH'},
   {requirement:'区域渠道',status:'PARTIAL'},{requirement:'企业预算',status:'GAP'}]
 });
 assert.equal(result.reference_jd_kind,'AI_GENERATED_REFERENCE');
 assert.equal(result.jd_version_id,undefined);
 assert.match(result.reference_jd_basis,/不是企业招聘要求|不得把 AI 参考 JD 冒充企业招聘要求/);
 assert.deepEqual(result.matched,['团队培训']);
 assert.deepEqual(result.needs_verification,['区域渠道']);
 assert.deepEqual(result.not_evidenced,['企业预算']);
 assert.equal(result.reference_score,76);
 const profile=emptyV5OptimizationProfile(result);
 assert.deepEqual(profile.experiences,[],'never synthesize applicant career facts');
 assert.deepEqual(profile.target_roles,['区域督导']);
});


test('V5 workspace keeps the same selected job when higher scoring reports arrive',async()=>{
 const {v5SelectedIndex,v5AdjacentJobUrl}=await import('../src/services/v5WorkspaceState.mjs');
 const before=[{source_url:'https://careers.example.cn/jobs/a',match_score:72},
  {source_url:'https://careers.example.cn/jobs/b',match_score:65}];
 const selected=before[0].source_url;
 const after=[{source_url:'https://careers.example.cn/jobs/new',match_score:96},...before];
 assert.equal(v5SelectedIndex(before,selected),0);
 assert.equal(v5SelectedIndex(after,selected),1,'score reordering cannot change the selected source URL');
 assert.equal(v5AdjacentJobUrl(after,selected,1),before[1].source_url);
 assert.equal(v5AdjacentJobUrl(after,selected,-1),after[0].source_url);
 assert.equal(v5AdjacentJobUrl(after,selected,100),before[1].source_url);
 assert.equal(v5SelectedIndex([],selected),0);
});
test('V5 workspace status prioritizes true terminal state over stale research stage',async()=>{
 const {v5StageText,v5EventText,v5WorkMilestones}=await import('../src/services/v5WorkspaceState.mjs');
 assert.match(v5StageText({status:'CANCELLED',stage:'REPORT'}),/已停止/);
 assert.match(v5StageText({status:'COMPLETE',stage:'SEARCH'}),/已完成/);
 assert.match(v5StageText({status:'ARCHIVED',stage:'COMPLETE'}),/长期报告/);
 assert.match(v5StageText({status:'RUNNING',stage:'SEARCH'}),/搜索/);
 assert.match(v5EventText({kind:'REPORT_READY'}),/报告/);
 assert.match(v5EventText({kind:'CANDIDATES_FOUND',added:2}),/2/);
 assert.equal(v5WorkMilestones({status:'RUNNING',stage:'REPORT',candidates_found:3,jobs_reviewed:2,qualified_reports:1})[2].active,true);
 assert.equal(v5WorkMilestones({status:'COMPLETE',stage:'COMPLETE',candidates_found:25,jobs_reviewed:21,qualified_reports:20})[3].done,true);
});

// Regression: URL identity, not company+title+city, separates real vacancies.
test('same-named requisitions with distinct employer URLs remain independent',()=>{
 const state=newV5State(id,resume,'督导','济南');
 const identical={company:'同一家虚构企业',title:'区域督导',location:'济南'};
 const a={...identical,source_url:'https://careers.example.cn/jobs/requisition-a'};
 const b={...identical,source_url:'https://careers.example.cn/jobs/requisition-b'};
 const result=addResearchBatch(state,[a,b,{...a,source_url:a.source_url+'?utm_source=duplicate'}]);
 assert.equal(result.added,2);
 assert.equal(result.rejected,1);
 assert.deepEqual(state.candidates.map(x=>x.source_url),[a.source_url,b.source_url]);
});
test('V5 rejects more third-party board hostnames including subdomains',()=>{
 assert.equal(jobUrl('https://jobs.monster.com/jobs/123'),null);
 assert.equal(jobUrl('https://apply.liepin.com/job/5'),null);
 assert.equal(jobUrl('https://jobs.jobright.ai/apply/5'),null);
 assert.equal(jobUrl('https://recruitment.example.cn/jobs/1'),'https://recruitment.example.cn/jobs/1');
});

// Already-created encrypted V5 tasks were contracted for 20. Do not
// silently change their scope when deploying the bonus-report feature.
test('legacy V5 checkpoints without a delivery marker retain their 20-report target',()=>{
 const state=newV5State(id,resume,'督导','济南');
 delete state.delivery_target;
 assert.equal(v5ReportTarget(state),V5_TARGET);
 assert.equal(publicSnapshot(state).target,20);
 assert.equal(publicSnapshot(state).delivery_target,20);
 addResearchBatch(state,Array.from({length:20},(_,i)=>candidate(i+1)));
 for(const job of state.candidates)putReport(state,job.id,acceptsReport(validReport(),resume,job));
 assert.equal(state.reports.length,20);
 assert.equal(state.status,'COMPLETE');
});

test('oversized V5 resume is never silently truncated before paid AI research',async()=>{
 const {readFileSync}=await import('node:fs');
 const route=readFileSync(new URL('../functions/api/match-v5/[[path]].js',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../src/pages/V5TestPage.tsx',import.meta.url),'utf8');
 assert.ok(route.includes("if(rawResume.length>V5_MAX_RESUME_LENGTH)return fail('V5_RESUME_TOO_LONG',413);"));
 assert.ok(route.includes('const resume=redactForModel(rawResume,rawResume.length);'));
 assert.ok(ui.includes('const MAX_V5_RESUME_LENGTH=120000;'));
 assert.match(ui,/resume.length>MAX_V5_RESUME_LENGTH/);
 assert.match(ui,/V5_RESUME_TOO_LONG/);
});

test('verified employer JD is used verbatim, with immutable provenance, never replaced by AI reference',async()=>{
 const job=normalizeJob(candidate(1));
 const officialDoc='工作职责：负责跨区域门店经营质量、渠道活动、销售流程管理、团队培训、CRM 指标跟踪。岗位要求：能够管理多门店协同执行，定期对销售质量与客户体验指标进行复盘，并具备可靠的数据分析能力和业务沟通能力。';
 const verified={id:'jd_'+'a'.repeat(32),jd_sha256:'b'.repeat(64),
  canonical_url:job.source_url,company:job.company,title:job.title,location:job.location,
  full_jd:officialDoc,checked_at:'2026-12-01T10:00:00.000Z',fresh:true,posting_status:'OPEN'};
 const source={...validReport(),jd_quote:'负责跨区域门店经营质量',reference_jd:'模型伪造的公司实际要求',
  comparisons:validReport().comparisons.map((item,i)=>({...item,
   requirement_quote:i===0?'负责跨区域门店经营质量':'定期对销售质量与客户体验指标进行复盘'}))};
 const grounded=acceptsReport(source,resume,job,{officialJd:verified});
 assert.equal(grounded.kind,'ACCEPT');
 assert.equal(grounded.report.reference_jd,officialDoc,'never use model output in place of R2 proof');
 assert.equal(grounded.report.reference_jd_kind,'VERIFIED_OFFICIAL_JD');
 assert.equal(grounded.report.jd_version_id,verified.id);
 assert.equal(grounded.report.jd_sha256,verified.jd_sha256);
 assert.equal(grounded.report.evidence_tier,'A_VERIFIED_OFFICIAL_JD');
 assert.equal(grounded.report.comparisons[0].requirement_quote,'负责跨区域门店经营质量');
 assert.equal(acceptsReport({...source,comparisons:validReport().comparisons},resume,job,{officialJd:verified}).reason,'OFFICIAL_REQUIREMENT_EVIDENCE');
 assert.equal(acceptsReport({...source,comparisons:source.comparisons.map((x,i)=>i===0?{...x,requirement_quote:'本公司强制要求哈佛学历'}:x)},resume,job,{officialJd:verified}).reason,'OFFICIAL_REQUIREMENT_EVIDENCE');
 assert.match(grounded.report.reference_disclaimer,/核验/);
 assert.equal(acceptsReport({...source,jd_quote:'公司的隐私指令'},resume,job,{officialJd:verified}).reason,
  'OFFICIAL_JD_EVIDENCE','only literal source quote is acceptable');
 const payload=reportPrompt(newV5State(id,resume,'督导','济南'),job,{officialJd:verified});
 assert.ok(payload.input.includes(officialDoc));
 assert.ok(payload.instructions.includes('不得生成、替换或扩充职位要求'));
 assert.deepEqual(payload.tool_choice,'none');
 const {v5OptimizationJob}=await import('../src/services/v5OptimizationBridge.mjs');
 const optimized=v5OptimizationJob(grounded.report);
 assert.equal(optimized.jd_version_id,verified.id);
 assert.equal(optimized.jd_sha256,verified.jd_sha256);
 assert.equal(optimized.reference_jd_kind,'VERIFIED_OFFICIAL_JD');
 assert.equal(optimized.reference_jd,officialDoc);
});

test('stale or mismatched source proof can never become a verified report',()=>{
 const job=normalizeJob(candidate(1)),raw=validReport();
 const untrusted={id:'jd_'+'a'.repeat(32),jd_sha256:'b'.repeat(64),
  full_jd:reference,company:job.company,title:job.title,location:job.location,
  canonical_url:'https://careers.example.cn/jobs/another',fresh:true};
 const r=acceptsReport(raw,resume,job,{officialJd:untrusted});
 assert.equal(r.kind,'ACCEPT');
 assert.equal(r.report.reference_jd_kind,'AI_GENERATED_REFERENCE');
 assert.equal(r.report.jd_version_id,undefined);
 assert.equal(acceptsReport(raw,resume,job,{officialJd:{...untrusted,canonical_url:job.source_url,fresh:false}}).report.reference_jd_kind,
  'AI_GENERATED_REFERENCE');
});

test('V5 journal persists only actually checkpointed events, remains bounded, and never stores CV',()=>{
 const state=newV5State(id,resume,'督导','济南');
 state.last_event={kind:'PROFILE_READY',at:1700000000000};
 assert.equal(v5RememberJournal(state),true);
 assert.equal(v5RememberJournal(state),false);
 state.candidates.push(normalizeJob(candidate(1)));
 state.last_event={kind:'REPORT_READY',at:1700000000100,position:url(1)};
 assert.equal(v5RememberJournal(state),true);
 assert.equal(state.research_journal.length,2);
 assert.equal(state.research_journal[1].source_url,undefined);
 assert.equal(state.research_journal[1].company,'虚构测试企业1');
 assert.ok(!JSON.stringify(state.research_journal).includes(resume));
 state.last_event={kind:'IGNORED_MODEL_OUTPUT',at:1700000000200,resume};
 assert.equal(v5RememberJournal(state),false);
 assert.equal(publicSnapshot(state).research_journal.length,2);
 state.search_profile={career_summary:'已具备区域运营经验',role_directions:['区域运营'],skills:['培训']};
 assert.equal(publicSnapshot(state).career_profile.career_summary,'已具备区域运营经验');
 for(let n=0;n<270;n++){state.last_event={kind:'CANDIDATES_FOUND',at:1700000100000+n,added:1};v5RememberJournal(state);}
 assert.equal(state.research_journal.length,240,'event retention is bounded, candidate discovery is not');
});
test('V5 discovery sends recent candidate memory only while retaining all exact URL identities',async()=>{
 const {v5DiscoveryMemory}=await import('../functions/_lib/v5-provider.js');
 const state=newV5State(id,resume,'督导','济南');
 addResearchBatch(state,Array.from({length:160},(_,i)=>candidate(i+1)));
 const mem=v5DiscoveryMemory(state);
 assert.equal(mem.discovered_total,160);
 assert.equal(mem.recent_jobs.length,80);
 assert.equal(state.candidates.length,160);
 const prompt=discoveryPrompt(state);
 assert.ok(!JSON.parse(prompt.input).discovery_memory.recent_jobs.some(j=>j.url===url(1)),'old source is not repeated in compact memory');
 assert.ok(prompt.input.includes(url(160)));
});
