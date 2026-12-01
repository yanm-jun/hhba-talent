import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 EMPLOYER_COVERAGE_GOAL,EMPLOYER_COVERAGE_TARGET,
 v4TaskTargets,v4EmployerCoverage,v4SourceStopReached,
 v4PlanReferenceReplenishment,v4BalancedEmployerCandidates,curatedUrl
} from '../functions/_lib/v4-curated-reports.js';
import {v4Match} from '../functions/_lib/simple-match-v4.js';
import {candidateRevision} from '../functions/_lib/v4-research-pipeline.js';
import {v4PostingIdentity,v4EmployerIdentity,uniquePostingEntries} from '../functions/_lib/v4-posting-identity.js';

const provider={key:'TEST_ONLY_SYNTHETIC',baseUrl:'https://provider.invalid/v1',model:'test'};
const cv='本人负责汽车经销商渠道运营、门店销售管理、区域销售督导和团队培训。';
const profile={summary:'汽车渠道运营与区域督导',roles:['区域督导'],target_roles:['区域督导'],skills:[],facts:[],education:null};
const job=(id,company='企业'+(id%4),title='区域督导')=>({
 url:'https://careers.example.cn/posting/'+id,company,title,location:'济南',
 requirements:'招聘岗位 '+id+' 需要的独立职责说明。',source_kind:'employer_official'
});
const pool=(count,employers)=>Array.from({length:count},(_,i)=>{
 const j=job(i,'企业'+(i%employers));
 return [curatedUrl(j.url),j];
});
const newTask=(rows=[])=>({phase:'research',round:1,search_mode:'source_pool',
 research_goal:EMPLOYER_COVERAGE_GOAL,employer_search_goal:20,
 source_stop_target:20,final_target:20,rows,toolUrls:rows.map(([u])=>u),
 profile,rounds:[],sourceLeads:[],observedSearchSources:[],diagnostics:{}
});
const model=(value,urls)=>Response.json({status:'completed',output:[
 {type:'web_search_call',action:{query:'公开企业官方岗位',sources:urls.map(url=>({url}))}},
 {type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}]});

test('brand-new tasks target 20 different employers; old 20/27/30/50-report checkpoints never silently migrate',()=>{
 const fresh=v4TaskTargets(null);
 assert.equal(fresh.employerDriven,true);
 assert.equal(fresh.employerTarget,EMPLOYER_COVERAGE_TARGET);
 assert.equal(fresh.employerSearchGoal,20);
 assert.equal(fresh.finalTarget,20);
 const ongoing=v4TaskTargets(newTask(pool(20,4)));
 assert.equal(ongoing.employerDriven,true);
 assert.equal(ongoing.employerSearchGoal,20);
 assert.equal(v4TaskTargets({...newTask(),employer_search_goal:35}).employerSearchGoal,35);
 for(const cap of [20,27,35]){
  const previous=v4TaskTargets({phase:'research',search_mode:'source_pool',
   source_stop_target:cap,final_target:20,rows:pool(cap,4)});
  assert.equal(previous.employerDriven,undefined);
  assert.equal(previous.sourceStopTarget,cap);
 }
 assert.equal(v4TaskTargets({phase:'research',search_mode:'source_pool',
  source_stop_target:30,final_target:30}).finalTarget,30);
 assert.equal(v4TaskTargets({phase:'reporting',candidate_target:500,final_target:50}).finalTarget,50);
 assert.equal(v4SourceStopReached({sourceDriven:true,sourceStopTarget:20,
  employerDriven:true,employerCount:4,employerSearchGoal:20,candidateCount:89}),false);
 assert.equal(v4SourceStopReached({sourceDriven:true,sourceStopTarget:20,
  employerDriven:true,employerCount:20,employerSearchGoal:20,candidateCount:89}),true);
 assert.equal(v4SourceStopReached({sourceDriven:true,sourceStopTarget:20,candidateCount:20}),true);
});

test('different employers and same-name postings keep independently versioned job evidence',()=>{
 const twinA=job('req-101','企业甲','区域督导'),
  twinB={...job('req-102','企业甲','区域督导'),requirements:'只招渠道管理及区域销售数据分析'},
  other=job('req-103','企业乙','区域督导');
 const rows=[[twinA.url,twinA],[twinB.url,twinB],[other.url,other]];
 assert.deepEqual(v4EmployerCoverage(rows),
  {candidates:3,companies:2,largestCompanyJobs:2});
 assert.notEqual(curatedUrl(twinA.url),curatedUrl(twinB.url));
 assert.notEqual(candidateRevision(twinA),candidateRevision(twinB),
  'distinct requirements are not transplanted across different requisitions');
 assert.equal(v4EmployerCoverage([...rows,[twinA.url,{...twinA,excluded_closed:true}]]).candidates,3);
 const balanced=v4BalancedEmployerCandidates([[twinA.url,twinA],[twinB.url,twinB],[other.url,other]]);
 assert.equal(balanced[0][1].company,'企业甲');
 assert.equal(balanced[1][1].company,'企业乙');
 assert.equal(balanced[2][1].company,'企业甲');
 const noInvented=job('not-known','企业待核实');
 assert.equal(v4EmployerCoverage([[noInvented.url,noInvented]]).companies,0);
});

test('independent report delivery can replenish more employers without changing finished reports or imposing a job-count cap',()=>{
 const cp={...newTask(pool(20,20)),phase:'verification',priorState:{matches:[]}};
 // Twenty truly completed reports still leave one genuine bonus slot.
 cp.matches=cp.rows.map(([u,j])=>({
  official_url:u,research_candidate_url:u,company:j.company,
  source_type:'站外官方招聘',curated_suitable:true,match_score:85,
  reference_jd_kind:'AI_GENERATED_REFERENCE',reference_jd:'岗位具体职责',
  reference_jd_basis:'职位公开资料',report_status:'COMPLETE',
  research_detail:{score_explanation:'简历匹配证据',comparisons:[]}
 }));
 const next=v4PlanReferenceReplenishment(cp,{pendingReports:0,completedReports:20});
 assert.equal(next.phase,'research');
 assert.equal(next.research_goal,EMPLOYER_COVERAGE_GOAL);
 assert.equal(next.employer_search_goal,21,'only one real additional employer is needed for the bonus slot');
 assert.equal(next.source_stop_target,20,'source_stop_target stays a legacy reference-first compatibility field');
 assert.equal(next.rows.length,20);
 assert.equal(v4PlanReferenceReplenishment(next,{pendingReports:0,completedReports:20}),null,
  'same incomplete evidence batch cannot request identical discovery forever');
});

test('real V4 matching does not stop at twenty same-company candidates, and retains separate JDs for matching titles',async()=>{
 const old=pool(20,4);
 const twins=[job('independent-1','企业第五','区域督导'),
  {...job('independent-2','企业第五','区域督导'),requirements:'此岗位专门负责门店培训制度'},
  job('independent-3','企业第六','区域督导')];
 let calls=0,publicHints=[];
 const fetcher=async(url,opts)=>{
  calls++;
  const payload=JSON.parse(opts.body);
  assert.ok(payload.tools?.some(t=>t.type==='web_search'),'model performs real discovery stage');
  return model({research_complete:false,continue_search:true,
   search_strategy:'搜索尚未覆盖的真实企业与独立招聘编号',jobs:twins},twins.map(j=>j.url));
 };
 const result=await v4Match(fetcher,provider,cv,'区域督导',{
  curated:true,officialOnly:true,stepMode:true,
  env:{HHBA_MATCH_V4_READY:'1',__v4SchedulePublicHints:jobs=>publicHints.push(...jobs)},checkpoint:newTask(old)});
 assert.equal(calls,1,'20 candidates from only four employers MUST NOT stop discovery');
 assert.equal(result.status,'CONTINUE');
 assert.equal(result.checkpoint.research_goal,EMPLOYER_COVERAGE_GOAL);
 assert.ok(result.checkpoint.rows.length>=23,'new unique postings are retained');
 const found=new Map(result.checkpoint.rows);
 assert.equal(found.get(twins[0].url).requirements,twins[0].requirements);
 assert.equal(found.get(twins[1].url).requirements,twins[1].requirements);
 assert.equal(v4EmployerCoverage(result.checkpoint.rows).companies,6);
 assert.equal(publicHints.length,3,'every actually cited new public job hint is scheduled once');
 assert.ok(publicHints.every(x=>Object.keys(x).sort().join(',')==='company,location,source_url,title'));
 assert.ok(publicHints.some(x=>x.source_url===twins[0].url));
 assert.ok(publicHints.some(x=>x.source_url===twins[1].url));
 assert.notEqual(publicHints[0].source_url,publicHints[1].source_url,'same title does not erase independent requisitions');
 const report=result.checkpoint;
 assert.equal(report.source_stop_target,20,'report-first compatibility preserved');
});

test('when twenty distinct employers are found, V4 hands off to verification without another redundant AI search',async()=>{
 let calls=0;
 const result=await v4Match(async()=>{calls++;throw Error('not needed');},provider,cv,'区域督导',{
  curated:true,officialOnly:true,stepMode:true,
  env:{HHBA_MATCH_V4_READY:'1'},checkpoint:newTask(pool(23,20))});
 assert.equal(calls,0);
 assert.equal(result.status,'CONTINUE');
 assert.equal(result.checkpoint.phase,'verification');
 assert.equal(result.checkpoint.rows.length,23);
 assert.equal(result.checkpoint.research_goal,EMPLOYER_COVERAGE_GOAL);
});

test('standard goal remains 20 while the earned result cap is 21; historical reports stay unchanged',async()=>{
 const {v4ReportDeliveryLimit,v4PlanReferenceReplenishment}=await import('../functions/_lib/v4-curated-reports.js');
 const newCheckpoint={...newTask(pool(21,21)),phase:'verification',matches:[],
  priorState:{matches:[]}};
 assert.equal(v4TaskTargets(newCheckpoint).finalTarget,20);
 assert.equal(v4ReportDeliveryLimit(newCheckpoint),21);
 assert.equal(v4ReportDeliveryLimit({...newCheckpoint,research_goal:undefined}),20);
 assert.equal(v4ReportDeliveryLimit({phase:'reporting',final_target:50,candidate_target:500}),50);
 const complete=i=>({
  official_url:newCheckpoint.rows[i][0],research_candidate_url:newCheckpoint.rows[i][0],
  source_type:'站外官方招聘',reference_jd_kind:'AI_GENERATED_REFERENCE',reference_jd:'真实岗位参考职责',
  reference_jd_basis:'公开招聘线索',curated_suitable:true,match_score:81,
  report_status:'COMPLETE',research_detail:{score_explanation:'简历和职位对照',comparisons:[]}
 });
 newCheckpoint.matches=Array.from({length:21},(_,i)=>complete(i));
 assert.equal(v4PlanReferenceReplenishment(newCheckpoint,{pendingReports:0,completedReports:21}),null,
  '21 genuine finished reports terminate reference replenishment');
 newCheckpoint.matches=newCheckpoint.matches.slice(0,20);
 assert.equal(v4PlanReferenceReplenishment(newCheckpoint,{pendingReports:0,completedReports:20}),null,
  'the remaining discovered candidate is admitted before new paid search');
 const src=readFileSync(new URL('../functions/_lib/simple-match-v4.js',import.meta.url),'utf8');
 assert.match(src,/slice\(0,deliveryLimit\)/);
 assert.match(src,/completed\+earlyInFlight\.size>=deliveryLimit/);
 assert.match(src,/sourceStopReached\(\)/);
 assert.match(src,/final.length<deliveryLimit/);
 assert.match(src,/bonus_report_limit:deliveryLimit/);
});

test('real URL and requisition identity removes link aliases but preserves separate same-title JDs',()=>{
 const sourceA={...job('req-a','企业甲','区域督导'),requirements:'市场渠道管理'},
  aliasA={...sourceA,url:sourceA.url+'/?utm_source=search&utm_medium=ad#results'},
  sourceB={...job('req-b','企业甲','区域督导'),requirements:'营销数据分析'},
  sourceC={...job('req-c','企业乙','区域督导'),requirements:'线下督导'};
 assert.equal(v4PostingIdentity(sourceA.url),v4PostingIdentity(aliasA.url));
 assert.notEqual(v4PostingIdentity(sourceA.url),v4PostingIdentity(sourceB.url));
 assert.equal(v4PostingIdentity('https://jobs.example.cn/find?reqId=11&gclid=abc'),
  'https://jobs.example.cn/find?reqId=11');
 assert.notEqual(v4PostingIdentity('https://jobs.example.cn/find?reqId=11'),
  v4PostingIdentity('https://jobs.example.cn/find?reqId=12'));
 assert.equal(v4PostingIdentity('https://jobs.example.cn/find?token=private'),null);
 assert.equal(v4EmployerIdentity(sourceA),v4EmployerIdentity(sourceB));
 assert.notEqual(v4EmployerIdentity(sourceA),v4EmployerIdentity(sourceC));
 const raw=[[sourceA.url,sourceA],[aliasA.url,aliasA],[sourceB.url,sourceB],[sourceC.url,sourceC]];
 const unique=uniquePostingEntries(raw);
 assert.equal(unique.length,3,'same vacancy aliases must count once');
 assert.deepEqual(v4EmployerCoverage(raw),{candidates:3,companies:2,largestCompanyJobs:2});
 const balanced=v4BalancedEmployerCandidates(raw);
 assert.equal(balanced.length,3);
 assert.notEqual(candidateRevision(sourceA),candidateRevision(sourceB),'two genuine req IDs keep separate JDs');
});
test('discovery events cannot increase progress by rediscovering tracker aliases',async()=>{
 const {createV4DiscoveryIdentityIndex}=await import('../functions/_lib/v4-discovery-candidate-events.js');
 const idx=createV4DiscoveryIdentityIndex(['https://jobs.example.cn/jobs/001?utm_source=campaign']);
 assert.equal(idx.claim('https://jobs.example.cn/jobs/001/'),false);
 assert.equal(idx.claim('https://jobs.example.cn/jobs/002'),true);
 assert.equal(idx.claim('https://jobs.example.cn/jobs/002?utm_medium=feed'),false);
});

test('career opportunity grouped cards use the same employer key as backend coverage',()=>{
 const a=v4EmployerIdentity({company:'ABC 集团（中国）'});
 const b=v4EmployerIdentity({company:'ＡＢＣ集团(中国)'});
 assert.equal(a,b,'fullwidth letters and punctuation should group as one label');
 assert.notEqual(v4EmployerIdentity({company:'ABC 集团'}),v4EmployerIdentity({company:'ABC 子公司'}),
  'do not infer parent/subsidiary identity from similar names');
 const ui=readFileSync(new URL('../src/components/LiveResearchViews.tsx',import.meta.url),'utf8');
 assert.match(ui,/import \{v4EmployerIdentity\} from '..\/..\/functions\/_lib\/v4-posting-identity\.js'/);
 assert.match(ui,/const key=v4EmployerIdentity\(\{company:name\}\)/);
});
