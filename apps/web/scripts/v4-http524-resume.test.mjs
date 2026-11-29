import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {v4DiscoveryHttp524Recovery,v4ContextState} from '../functions/_lib/v4-research-tools.js';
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
 const next=source.indexOf("onRecoveryState(()=>continuation('research').checkpoint);",anchor);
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
