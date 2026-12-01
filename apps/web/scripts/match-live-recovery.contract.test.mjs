import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isMainlandEmployerJobUrl,recruitmentSourceKind}
 from '../functions/_lib/match-employer-source.js';
import {normalizeHits,sourceOnlyJobPreviews} from './fixtures/retired-search-evidence.mjs';

const hit={
 id:'j1',title:'华东星海汽车有限公司 · 区域渠道督导 · 上海 招聘',
 url:'https://www.xinghai-auto.cn/recruitment/positions/regional-supervisor-2026',
 summary:'华东星海汽车有限公司社会招聘区域渠道督导。工作地点：上海。岗位职责：培训经销商销售顾问、复盘线索转化、管理区域门店。任职要求有良好沟通协作能力和渠道管理相关经验。',
 snippet:'华东星海汽车有限公司区域渠道督导 工作地点：上海',
 source:'华东星海汽车有限公司',availability:{status:'UNKNOWN'}
};
test('company recruitment-route jobs are candidates, but generic jobs/positions on unknown boards are not',()=>{
 assert.equal(isMainlandEmployerJobUrl(hit.url),true);
 assert.equal(recruitmentSourceKind(hit.url),'EMPLOYER_DOMAIN_CANDIDATE');
 assert.equal(isMainlandEmployerJobUrl('https://www.zhipin.com/jobs/123456789'),false);
 assert.equal(isMainlandEmployerJobUrl('https://www.unidentified-careers-board.com/positions/123456789'),false);
 assert.equal(isMainlandEmployerJobUrl('https://www.indeed.com/positions/123456789'),false);
 const result=normalizeHits([{results:[{...hit,site_name:hit.source}]}]);
 assert.equal(result.length,1);
});
test('a Source-only preview needs real employer, distinct role, explicit Chinese work city, and has NO invented match score',()=>{
 const previews=sourceOnlyJobPreviews([hit],10);
 assert.equal(previews.length,1);
 assert.equal(previews[0].official_url,hit.url);
 assert.equal(previews[0].company,'华东星海汽车');
 assert.equal(previews[0].title,'区域渠道督导');
 assert.equal(previews[0].location,'上海');
 assert.equal(previews[0].match_score,null);
 assert.equal(previews[0].source_status,'SOURCE_SEARCH_PREVIEW');
 assert.match(previews[0].recommendation_reason,/尚未得到足够的模型回复/);
 assert.deepEqual(sourceOnlyJobPreviews([{...hit,summary:'岗位不详',snippet:'公司总部在上海'}]),[]);
 assert.deepEqual(sourceOnlyJobPreviews([{...hit,url:'https://www.zhipin.com/job_detail/abc'}]),[]);
});
test('the modal shows current progress while SSE retains search metrics',()=>{
 const app=readFileSync(new URL('../src/components/CandidateMatchNativeDialog.tsx',import.meta.url),'utf8');
 const service=readFileSync(new URL('../src/services/resumeMatch.ts',import.meta.url),'utf8');
 const route=readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 assert.match(app,/stageTitle\[progressStage\]/);
 assert.match(app,/<ReportFirstMatchExperience/);
 assert.doesNotMatch(app,/DeepSeek|候选来源/);
 assert.match(service,/event==='activity'/);
 assert.match(service,/onActivity\?\.\(/);
 assert.match(route,/send\('activity',latestActivity\)/);
 assert.match(route,/send\('heartbeat',/);
 assert.ok(!route.includes("send('progress',{stage:'waiting'})"),
  'heartbeat must not pretend to be a substantive progress stage');
});

test('managed polling retains the complete report and uses the same report gate as SSE',()=>{
 const route=readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 const service=readFileSync(new URL('../src/services/resumeMatch.ts',import.meta.url),'utf8');
 const dialog=readFileSync(new URL('../src/components/CandidateMatchNativeDialog.tsx',import.meta.url),'utf8');
 const panels=readFileSync(new URL('../src/components/MatchResearchPanels.tsx',import.meta.url),'utf8');
 assert.ok(route.includes('researchEvidence(j)?structuredClone(j)')&&route.includes('researchEvidence=j=>officialJob(j)||'),'completed reports and independently researched intermediate evidence must be preserved, not reduced to preview fields');
 const publisher=readFileSync(new URL('../functions/_lib/v4-progress-publisher.js',import.meta.url),'utf8');
 assert.ok(route.includes("queueProgress(changed||evidenceChanged?'report':newCandidate?'candidate':'routine')"),'report and candidate changes trigger expedited durable publication');
 assert.ok(publisher.includes('routine:20000,candidate:3000,report:1000'),'ordinary heartbeat throttling must not delay new results');
 assert.ok(route.includes('budget?.canPublishProgress(kind)'),'publication checks the dedicated progress allowance');
 assert.ok(route.includes('budget?.tryProgress(kind)'),'actual writes atomically reserve counted capacity');
 const budgetSource=readFileSync(new URL('../functions/_lib/v4-phase-budget.js',import.meta.url),'utf8');
 assert.ok(route.includes('v4ManagedResourceBudget({background:input.background,recovering:input.resourceRecovery,paid:v4PaidResourcesEnabled(env)})')&&
  budgetSource.includes('progressReserve:background?4:0'),'managed background progress has explicit reserved capacity');
 assert.ok(/const reports=readableMatchReports\(liveCandidates\.jobs\(\)\);\s*onPartial\?\.\(reports\)/.test(service),'polling must feed the report pager, not just search results');
 const experience=readFileSync(new URL('../src/components/ReportFirstMatchExperience.tsx',import.meta.url),'utf8');
 assert.ok(experience.includes("useState<View>('profile')"),'career profile must be the default research workspace');
 assert.ok(experience.includes("setView('reports')"),'newly delivered reports remain accessible by user action');
 assert.ok(!experience.includes('firstDelivered'),'completed reports must not hijack the user-selected view');
 assert.ok(panels.includes("pending||provisional?'完整研究报告':'正式推荐'"),'unfinished global ranking must be identified as provisional');
});


test('browser receives individual candidate events immediately and reconciles snapshots without duplicate or fake jobs',async()=>{
 const {createLiveCandidateReception}=await import('../src/services/liveCandidateReception.mjs');
 const base='https://careers.employer.cn/jobs/1',second='https://careers.employer.cn/jobs/2',third='https://careers.employer.cn/jobs/3';
 const event=(url,title='区域督导')=>({event_id:'discovery:'+url,candidate:{company:'企业',title,location:'上海',official_url:url,evidence_status:'RESEARCH_PENDING',match_score:null}});
 const snapshots=[];const state=createLiveCandidateReception(jobs=>snapshots.push(jobs));
 assert.equal(state.receive(event(base)),true);
 assert.equal(snapshots.at(-1).length,1);
 assert.equal(snapshots.at(-1)[0].match_score,null);
 assert.equal(state.receive(event(base+'?utm_source=duplicate')),false);
 assert.equal(state.receive(event('http://example.com/jobs/1')),false);
 assert.equal(state.receive({...event(third),candidate:{...event(third).candidate,match_score:98}}),false);
 assert.equal(state.receive(event(second)),true);
 assert.deepEqual(snapshots.at(-1).map(j=>j.official_url),[base,second]);
 const verified={...snapshots.at(-1)[0],match_score:88,evidence_status:'VERIFIED_FULL_JD',evidence_excerpt:'实际资料',research_detail:{score_explanation:'已核对'}};
 state.snapshot([verified]);
 assert.deepEqual(snapshots.at(-1).map(j=>j.official_url),[base,second],'stale aggregate cannot erase an unacknowledged event');
 assert.equal(state.receive(event(base)),false);
 assert.equal(snapshots.at(-1)[0].match_score,88);
 const newJob={...event(third).candidate,id:'third'};
 assert.equal(state.snapshot([newJob,verified,...snapshots.at(-1).filter(j=>j.official_url===second)]),1);
 assert.deepEqual(snapshots.at(-1).map(j=>j.official_url),[base,second,third]);
 state.snapshot([verified,newJob],{final:true});
 assert.deepEqual(snapshots.at(-1).map(j=>j.official_url),[base,third]);
});

test('browser candidate reception uses direct SSE and actual managed snapshots; report delivery remains intact',()=>{
 const service=readFileSync(new URL('../src/services/resumeMatch.ts',import.meta.url),'utf8');
 const panels=readFileSync(new URL('../src/components/MatchResearchPanels.tsx',import.meta.url),'utf8');
 assert.ok(service.includes("event==='discovery_candidate'"));
 assert.ok(service.includes('liveCandidates.receive(event)'));
 assert.ok(service.includes('addedCandidates=liveCandidates.snapshot(data.progress.jobs)'));
 assert.ok(service.includes('data.failure?.retryable?15000:completed?.blocked?10000:completed?.more?1000:addedCandidates>0||deliveredJobs>0?2000:3000'));
 assert.ok(service.includes('liveCandidates.snapshot(data.research_leads,{final:true})'));
 assert.ok(/const reports=readableMatchReports\(liveCandidates\.jobs\(\)\);\s*onPartial\?\.\(reports\)/.test(service));
 assert.ok(panels.includes('const browseItems=[...jdItems,...all.filter'),'each streamed candidate must appear in the research pager');
 assert.ok(panels.includes('const sourceCount=report?.search_source_count??0'),'real source counts remain observable');
});

test('dedicated progress allowance cannot spend the final reserved report slot on candidates',async()=>{
 const {phaseResourceBudget,PHASE_YIELD}=await import('../functions/_lib/v4-phase-budget.js');
 const budget=phaseResourceBudget({initial:24,soft:24,hard:34,progressReserve:4});
 assert.equal(budget.tryProgress('routine'),false);
 for(let i=0;i<3;i++)assert.equal(budget.tryProgress('candidate'),true);
 assert.equal(budget.tryProgress('candidate'),false);
 budget.take('fetch',6);
 assert.throws(()=>budget.take('fetch'),{code:PHASE_YIELD});
 assert.equal(budget.tryProgress('report'),true);
 assert.equal(budget.used,34);
 assert.equal(budget.tryProgress('report'),false);
});

test('incomplete snapshots retain individually verified vacancies without misleading fabricated score',async()=>{
 const {mergeLiveJobProgress,createV4JobEventJournal}=await import('../functions/_lib/v4-job-progress.js');
 const first='https://careers.example.cn/jobs/1',second='https://careers.example.cn/jobs/2';
 const lead=(url,title='渠道运营')=>({official_url:url,company:'企业',title,location:'上海',match_score:null});
 const grounded={...lead(first),source_type:'站外官方招聘',jd_source_status:'VERIFIED_JD',evidence_excerpt:'公开岗位原文',match_score:86,score_evidence_status:'GROUNDED_JD_RESUME_QUOTES'};
 const all=mergeLiveJobProgress([], [grounded,lead(second)]);
 const partial=mergeLiveJobProgress(all,[lead(second)]);
 assert.equal(partial.length,2);assert.equal(partial[0].match_score,86);
 assert.equal(mergeLiveJobProgress(all,[{...lead(first),excluded_closed:true}]).length,1,'explicitly closed job is removed');
 assert.deepEqual(mergeLiveJobProgress(all,[lead(second)],{final:true}).map(x=>x.official_url),[second]);
 assert.equal(mergeLiveJobProgress(all,[lead(first,'新岗位')])[0].title,'新岗位','changed vacancy identity cannot inherit old JD');
 let clock=100;const journal=createV4JobEventJournal([],{limit:4,now:()=>++clock});
 for(const kind of ['candidate','jd','score','report'])assert.equal(journal.record(kind,first),true);
 assert.equal(journal.record('report',first),false);
 const resumed=createV4JobEventJournal(journal.snapshot(),{limit:4,now:()=>999});
 assert.equal(resumed.record('jd',first),false);
 assert.equal(resumed.record('candidate',second),true);
 assert.equal(resumed.snapshot().at(-1).seq,5);
});
test('browser cannot lose grounded evidence to an old partial snapshot',async()=>{
 const {createLiveCandidateReception}=await import('../src/services/liveCandidateReception.mjs');
 let shown=[];const state=createLiveCandidateReception(j=>{shown=j});
 const u='https://careers.example.cn/jobs/1';
 const preview={official_url:u,company:'真实企业',title:'渠道运营',location:'上海',match_score:null,evidence_status:'RESEARCH_PENDING'};
 const report={...preview,match_score:86,jd_source_status:'VERIFIED_JD',evidence_excerpt:'原文岗位要求',report_status:'COMPLETE',research_detail:{score_explanation:'真实证据'}};
 state.snapshot([report]);state.snapshot([preview]);assert.equal(shown[0].match_score,86);
 state.snapshot([]);assert.equal(shown.length,1);
 state.snapshot([{...preview,excluded_closed:true}]);assert.equal(shown.length,0);
 state.snapshot([report]);state.snapshot([],{final:true});assert.equal(shown.length,0);
});
test('independently complete JD report can open optimizer without cancelling ongoing discovery',()=>{
 const dialog=readFileSync(new URL('../src/components/CandidateMatchNativeDialog.tsx',import.meta.url),'utf8');
 const panel=readFileSync(new URL('../src/components/MatchResearchPanels.tsx',import.meta.url),'utf8');
 const page=readFileSync(new URL('../src/pages/CandidateMatchPage.tsx',import.meta.url),'utf8');
 assert.ok(dialog.includes('const selected=readableMatchReport(job);'));
 assert.ok(dialog.includes('setOptimizationJob(selected);'));
 assert.ok(dialog.includes('{activeJob&&parsedProfile?'));
 assert.ok(dialog.includes('if(pending||taskFailed){backToMatches();return;}'),'unfinished or failed research must preserve editor/job session');;
 assert.ok(panel.includes('disabled={!optimizationAvailable}'));
 const editor=readFileSync(new URL('../src/components/TargetedResumeOptimization.tsx',import.meta.url),'utf8');
 assert.ok(editor.includes('recoverMatchedJdArchive(job.official_url,job.evidence_excerpt,signal)'));
 assert.ok(editor.includes("prior?.score_evidence_status!=='GROUNDED_JD_RESUME_QUOTES'"));
 assert.ok(page.includes('sourceText={optimizationSource||undefined}'));
});

test('live candidate application link opens immediately without waiting for JD verification',async()=>{
 const panel=readFileSync(new URL('../src/components/MatchResearchPanels.tsx',import.meta.url),'utf8');
 const {discoveryApplyDestination}=await import('../src/services/discoveryApplyDestination.mjs');
 const employer='https://careers.real-employer.cn/jobs/123';
 const raw={company:'示例企业',title:'岗位',official_url:employer,source_type:'站外招聘职位',
  evidence_status:'RESEARCH_PENDING',match_score:null};
 assert.equal(discoveryApplyDestination(raw),employer,'discovery-only source is immediately navigable');
 assert.equal(discoveryApplyDestination({...raw,jd_source_status:'VERIFIED_JD'}),employer,'later JD result does not change the destination');
 assert.equal(discoveryApplyDestination({...raw,source_type:undefined}),employer,'SSE early candidate does not need source_type');
 assert.equal(discoveryApplyDestination({...raw,excluded_board:true}),null);
 assert.equal(discoveryApplyDestination({...raw,excluded_closed:true}),null);
 assert.equal(discoveryApplyDestination({...raw,availability_status:'POSSIBLY_CLOSED'}),null);
 assert.equal(discoveryApplyDestination({...raw,official_url:'https://www.zhipin.com/job_detail/1'}),null);
 assert.equal(discoveryApplyDestination({...raw,official_url:'https://www.indeed.com/viewjob?jk=123'}),null);
 assert.equal(discoveryApplyDestination({...raw,official_url:'https://university.edu.cn/companies/brand/jobs/7'}),null);
 for(const unsafe of ['http://careers.real-employer.cn/jobs/123','https://localhost/jobs/12','https://user:pass@careers.real-employer.cn/job/12','javascript:alert(1)'])
  assert.equal(discoveryApplyDestination({...raw,official_url:unsafe}),null);
 assert.match(panel,/function OfficialApplyAction\(/);
 assert.match(panel,/const label='投递官网'/);
 assert.match(panel,/const href=officialApplicationHref\(job\)/);
 assert.match(panel,/discoveryApplyDestination\(job\)/);
 assert.match(panel,/href=\{href\} target="_blank" rel="noopener noreferrer"/);
 assert.match(panel,/if\(!href\)return null/);
 assert.doesNotMatch(panel,/<button type="button" className="hhba-discovery-apply" disabled/);
 assert.match(panel,/recent\.map\(job=>[\s\S]*?<OfficialApplyAction job=\{job\}\/>/);
 assert.match(panel,/visible\.map\(job=>[\s\S]*?<OfficialApplyAction job=\{job\}\/>/);
 assert.doesNotMatch(panel,/查看招聘来源|查看官方招聘页面/,'customer link action stays simple');
});


test('authenticated job completion flows to report pager even before official JD verification',async()=>{
 const {readableMatchReports,readableMatchReport,verifiedMatchReports,isVerifiedMatchReport}=await import('../src/services/verifiedMatchPresentation.mjs');
 const {createLiveCandidateReception}=await import('../src/services/liveCandidateReception.mjs');
 const original={id:'test',company:'真实经历测试企业',title:'区域渠道运营',location:'济南',
  official_url:'https://careers.example.cn/jobs/role-10',source_type:'站外招聘职位',
  report_status:'COMPLETE',reference_jd_kind:'AI_GENERATED_REFERENCE',
  reference_jd:'参考职责：区域门店协调与销售渠道运营。',reference_jd_basis:'岗位方向推断，未核实实际企业JD',
  match_score:82,curated_suitable:true,evidence_score_status:'AI_REFERENCE_JD_SCORED',
  research_detail:{score_explanation:'简历提及区域门店销售协调工作。',
   comparisons:[{requirement:'门店协调',resume_evidence:'门店运营',status:'supported',analysis:'有可迁移经验'}]}};
 assert.equal(isVerifiedMatchReport(original),false,'AI reference must never count as official employer-verified job');
 assert.deepEqual(verifiedMatchReports([original]),[]);
 assert.deepEqual(readableMatchReports([original]),[original],'complete grounded AI reference must enter the report pager');
 const delivered=[];
 const reception=createLiveCandidateReception(jobs=>delivered.push(readableMatchReports(jobs)));
 reception.snapshot([{...original,report_status:'RESEARCH_PENDING',match_score:null,research_detail:undefined}]);
 assert.equal(delivered.at(-1).length,0,'search preview is not a delivered report');
 reception.snapshot([original]);
 assert.equal(delivered.at(-1).length,1,'first complete report is visible immediately');
 // A fresh search-only or verification snapshot may not downgrade a finished report.
 reception.snapshot([{...original,report_status:'RESEARCH_PENDING',match_score:null,research_detail:undefined,
  reference_jd_kind:undefined,reference_jd:undefined}]);
 assert.equal(delivered.at(-1).length,1);
 assert.equal(delivered.at(-1)[0].match_score,82);
 const nested={...original,report_status:'RESEARCH_PENDING',match_score:null,
  reference_jd_kind:undefined,reference_jd:undefined,research_detail:undefined,
  reference_report:original};
 assert.equal(readableMatchReport(nested).match_score,82,
  'finished sidecar report remains readable while employer verification advances');
 for(const wrong of [{...original,report_status:'UNAVAILABLE'},{...original,match_score:null},
  {...original,curated_suitable:false},{...original,excluded_board:true},
  {...original,availability_status:'CLOSED_LISTED'},
  {...original,research_detail:{...original.research_detail,comparisons:[]}}])
  assert.deepEqual(readableMatchReports([wrong]),[],'invalid/closed/incomplete evidence may not enter the pager');
 const route=readFileSync(new URL('../src/services/resumeMatch.ts',import.meta.url),'utf8');
 assert.match(route,/onPartial\?\.\(readableMatchReports\(liveCandidates\.jobs\(\)\)\)/,
  'finished job delta must call the same report selector as normal polling');
 assert.match(route,/const reports=readableMatchReports\(liveCandidates\.jobs\(\)\)/,
  'regular progress polling must use the same selector');
});
