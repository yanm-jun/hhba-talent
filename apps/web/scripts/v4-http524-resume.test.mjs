import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {v4DiscoveryHttp524Recovery,v4ContextState,v4RecoverOfficialCandidatesFromSources} from '../functions/_lib/v4-research-tools.js';
import {v4PlanReferenceReplenishment,completedReferenceReport,v4ReportFirstTask}
 from '../functions/_lib/v4-curated-reports.js';

test('524 recovery makes one resumable bounded transport page, without a task-wide search cap',()=>{
 const initial={budget:90000};
 const first=v4DiscoveryHttp524Recovery(initial,{round:8});
 assert.equal(first.discoveryWidth,1);
 assert.equal(first.searchResumePaged,true);
 assert.equal(first.researchContextBudget,18000);
 assert.equal(v4ContextState(first.researchContext).budget,18000);
 assert.match(first.recoveryHint,/524/);
 assert.match(first.recoveryHint,/20份/);
 assert.match(first.recoveryHint,/后续轮次/);
 const second=v4DiscoveryHttp524Recovery(first.researchContext,{round:9});
 assert.equal(second.researchContextBudget,9000);
 assert.equal(v4ContextState(second.researchContext).budget,9000);
 assert.ok(!Object.hasOwn(first,'finalTarget'),'must not change the twenty-report goal');
 assert.ok(!Object.hasOwn(first,'candidateTarget'),'must not discard any candidate');
 assert.ok(!Object.hasOwn(first,'searchRoundsLimit'),'must not cap AI research rounds');
});
test('524 recovery is wired to the actual discovery error and persists before retry',()=>{
 const source=readFileSync(new URL('../functions/_lib/simple-match-v4.js',import.meta.url),'utf8');
 const anchor=source.indexOf("e?.upstreamKind==='HTTP_524'");
 const next=source.indexOf("onRecoveryState(earlySnapshot);",anchor);
 const throwAt=source.indexOf("throw e;",next);
 assert.ok(anchor>0&&next>anchor&&throwAt>next);
 assert.match(source.slice(anchor,throwAt),/researchContext=plan\.researchContext/);
 assert.match(source.slice(anchor,throwAt),/discoveryWidth=plan\.discoveryWidth/);
 assert.match(source.slice(anchor,throwAt),/recoveryHint=plan\.recoveryHint/);
 const transport=readFileSync(new URL('../functions/api/match-v4/[[path]].js',import.meta.url),'utf8');
 assert.match(transport,/input\.recoveryState=\(\)=>recoveryState\(\)/);
 assert.match(transport,/saveMatchTask\(env,input\.taskKey,\{checkpoint:latestCheckpoint/);
 assert.match(transport,/AI_PROVIDER_UPSTREAM_ERROR/);
});
test('existing reference-first replenishment and completed reports are preserved',()=>{
 const src={search_mode:'source_pool',source_stop_target:20,final_target:20};
 assert.equal(v4ReportFirstTask(src),true);
 assert.equal(v4ReportFirstTask({...src,source_stop_target:31}),true);
 const rows=Array.from({length:20},(_,i)=>{
  const url='https://careers.example'+i+'.cn/jobs/'+i;
  return [url,{company:'企业'+i,title:'门店经理',location:'济南',url}];
 });
 const checkpoint={...src,phase:'verification',rows,priorState:{matches:[]}};
 const next=v4PlanReferenceReplenishment(checkpoint,{pendingReports:0,completedReports:20});
 assert.equal(next.phase,'research');
 assert.equal(next.rows.length,20);
 assert.equal(next.source_stop_target,40,'candidate research continues, twenty is the report target');
 assert.ok(next.reference_backfill_signature);
 assert.equal(v4PlanReferenceReplenishment(next,{pendingReports:0,completedReports:20}),null,
  'no duplicate research wave on unchanged source/result signature');
});


test('524 provider failure retains already streamed concrete candidates and cited sources in the durable recovery callback',()=>{
 const source=readFileSync(new URL('../functions/_lib/simple-match-v4.js',import.meta.url),'utf8');
 assert.match(source,/const earlySnapshot=\(\)=>\{/);
 assert.match(source,/for\(const \[url,j\] of earlyRows\)/);
 assert.match(source,/cp\.sourceLeads=\[\.\.\.new Set\(\[\.\.\.cp\.sourceLeads,\.\.\.earlySources\]\)\]/);
 const catchAt=source.indexOf("e?.upstreamKind==='HTTP_524'");
 const callback=source.indexOf('onRecoveryState(earlySnapshot);',catchAt);
 const throwAt=source.indexOf('throw e;',callback);
 assert.ok(catchAt>0&&callback>catchAt&&throwAt>callback,
  '524 recovery must use live overlay, never a stale continuation snapshot');
 assert.match(source.slice(catchAt,callback),/researchContext=plan\.researchContext/);
});
test('524 fallback walks previously found public sources without inventing or leaking a position',async()=>{
 const a='https://official.example.cn/jobs/1',b='https://official.example.cn/jobs/2',
  invalid='https://official.example.cn/jobs/3',repeat='https://official.example.cn/jobs/4',
  excluded='https://www.linkedin.com/jobs/view/123';
 const sources=[a,b,invalid,repeat,excluded];
 const reads=[];
 const read=async u=>{
  reads.push(u);
  if(u===a)return {company:'真实企业一',title:'门店督导',location:'济南',canonical_url:a,
   source_confirmed:true,independently_read:true,vacancy_confirmed:true};
  if(u===b)return {company:'真实企业二',title:'渠道运营',location:'济南',canonical_url:b,
   source_confirmed:false,independently_read:true,vacancy_confirmed:false};
  if(u===invalid)return {company:'真实企业三',title:'销售',location:'济南',canonical_url:invalid,
   source_confirmed:true,independently_read:true,vacancy_confirmed:true,excluded_closed:true};
  return {company:'真实企业四',title:'区域运营',location:'杭州',canonical_url:repeat,
   source_confirmed:true,independently_read:true,vacancy_confirmed:true};
 };
 const p1=await v4RecoverOfficialCandidatesFromSources(sources,0,{
  existing:new Set(),read,excluded:u=>u.includes('linkedin.com'),maxChecks:2
 });
 assert.equal(p1.cursor,2);assert.equal(p1.checked,2);
 assert.equal(p1.candidates.length,1);
 assert.equal(p1.candidates[0].source_status,'INDEPENDENT_PUBLIC_EMPLOYER_READ');
 assert.equal(p1.candidates[0].url,a);
 const p2=await v4RecoverOfficialCandidatesFromSources(sources,p1.cursor,{
  existing:new Set([a]),read,excluded:u=>u.includes('linkedin.com'),maxChecks:2
 });
 assert.equal(p2.candidates.length,1);assert.equal(p2.candidates[0].url,repeat);
 assert.equal(p2.cursor,4);
 const p3=await v4RecoverOfficialCandidatesFromSources(sources,p2.cursor,{
  existing:new Set([a,repeat]),read,excluded:u=>u.includes('linkedin.com'),maxChecks:2
 });
 assert.equal(p3.cursor,5);assert.equal(p3.checked,0);
 assert.deepEqual(reads,[a,b,invalid,repeat],'do not re-fetch any already processed link');
});
test('new public-source fallback is a bounded per-call operation, not a search round or candidate cap',()=>{
 const source=readFileSync(new URL('../functions/_lib/simple-match-v4.js',import.meta.url),'utf8');
 assert.match(source,/checkpoint\?\.providerRecovery==='AI_PROVIDER_HTTP_524'/);
 assert.match(source,/sourceFallbackCursor=result\.cursor/);
 assert.match(source,/newCandidates\.length\)\{/);
 assert.match(source,/return continuation\('research'\)/);
 assert.match(source,/sourceFallbackCursor,reviewedSources:/);
});
