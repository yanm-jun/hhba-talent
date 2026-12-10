import test from 'node:test';
import assert from 'node:assert/strict';
import {parseOptions,validatePreviewUrl,accessHeaders,runV5AdmissionTest,isStageAccepted} from './hhba-v5-admission-smoke.mjs';

const url='https://a1b2c3d4.hhba-talent.pages.dev';
test('only the dedicated preview deployment or stable branch alias is accepted',()=>{
 assert.equal(validatePreviewUrl(url),'https://a1b2c3d4.hhba-talent.pages.dev');
 assert.equal(validatePreviewUrl('https://chore-hhba-capacity-smoke-20.hhba-talent.pages.dev'),
  'https://chore-hhba-capacity-smoke-20.hhba-talent.pages.dev');
 for(const bad of ['https://hhba.work','https://hhba-talent.pages.dev','http://a1b2c3d4.hhba-talent.pages.dev',
  'https://other.pages.dev','https://a1b2c3d4.hhba-talent.pages.dev/path'])assert.throws(()=>validatePreviewUrl(bad));
});
test('300 VU requires explicit confirmation and request budget stays bounded',()=>{
 assert.throws(()=>parseOptions(['--url',url,'--stages','10,50,100,300']));
 const options=parseOptions(['--url',url,'--stages','10,50,100,300','--duration','5','--confirm-300']);
 assert.deepEqual(options.stages,[10,50,100,300]);
 assert.equal(options.plannedRequests,2300);
 assert.throws(()=>parseOptions(['--url',url,'--stages','10,10']));
 assert.throws(()=>parseOptions(['--url',url,'--duration','16']));
});
test('500 VU requires explicit confirmation and stays within the request budget',()=>{
 assert.throws(()=>parseOptions(['--url',url,'--stages','500','--duration','15']));
 const options=parseOptions(['--url',url,'--stages','500','--duration','15','--confirm-500']);
 assert.deepEqual(options.stages,[500]);
 assert.equal(options.plannedRequests,7500);
 assert.throws(()=>parseOptions(['--url',url,'--stages','10,50,100,300,500','--duration','15','--confirm-500']));
 assert.throws(()=>parseOptions(['--url',url,'--stages','500','--duration','15','--confirm-300']));
});
test('750 VU requires explicit confirmation and stays within the request budget',()=>{
 assert.throws(()=>parseOptions(['--url',url,'--stages','750','--duration','10']));
 const options=parseOptions(['--url',url,'--stages','750','--duration','10','--confirm-750']);
 assert.deepEqual(options.stages,[750]);
 assert.equal(options.plannedRequests,7500);
 assert.throws(()=>parseOptions(['--url',url,'--stages','500,750','--duration','10','--confirm-750']));
 assert.throws(()=>parseOptions(['--url',url,'--stages','750','--duration','10','--confirm-500']));
});
test('1000 VU requires explicit confirmation and stays within the request budget',()=>{
 assert.throws(()=>parseOptions(['--url',url,'--stages','1000','--duration','8']));
 const options=parseOptions(['--url',url,'--stages','1000','--duration','8','--confirm-1000']);
 assert.deepEqual(options.stages,[1000]);
 assert.equal(options.plannedRequests,8000);
 assert.throws(()=>parseOptions(['--url',url,'--stages','750,1000','--duration','8','--confirm-1000']));
 assert.throws(()=>parseOptions(['--url',url,'--stages','1000','--duration','8','--confirm-750']));
});
test('600 VU requires explicit confirmation and stays within the request budget',()=>{
 assert.throws(()=>parseOptions(['--url',url,'--stages','600','--duration','15']));
 const options=parseOptions(['--url',url,'--stages','600','--duration','15','--confirm-600']);
 assert.deepEqual(options.stages,[600]);
 assert.equal(options.plannedRequests,9000);
 assert.throws(()=>parseOptions(['--url',url,'--stages','500,600','--duration','15','--confirm-600']));
 assert.throws(()=>parseOptions(['--url',url,'--stages','600','--duration','15','--confirm-500']));
});
test('diagnostic request interval can stay below Pages log visibility threshold',()=>{
 const options=parseOptions(['--url',url],{HHBA_SMOKE_INTERVAL_MS:'1250'});
 assert.equal(options.requestIntervalMs,1250);
 assert.throws(()=>parseOptions(['--url',url],{HHBA_SMOKE_INTERVAL_MS:'100'}),/500 to 5000/);
});
test('the live run pins its Pages preflight to the exact GitHub commit SHA',async()=>{
 const options=parseOptions(['--url',url],{GITHUB_SHA:'a'.repeat(40)});
 assert.equal(options.expectedCommitSha,'a'.repeat(40));
 const fakeFetch=async()=>Response.json({ok:true,environment:'preview',
  branch:'chore/hhba-capacity-smoke-20261208',commitSha:'b'.repeat(40),
  mode:'v5-admission-do-smoke',readOnly:false,totalSlots:4,occupiedSlots:0,globalActiveLimit:4});
 await assert.rejects(()=>runV5AdmissionTest({...options,stages:[10],durationSeconds:3},
  {fetchImpl:fakeFetch,log:()=>{},settleMs:0,waitForDeployment:false}),/commit SHA mismatch/);
});
test('the live smoke waits for the exact Pages SHA instead of failing during deployment',async()=>{
 const expected='a'.repeat(40),stale='b'.repeat(40);
 const options={baseUrl:url,headers:{},stages:[],durationSeconds:3,plannedRequests:0,expectedCommitSha:expected};
 let calls=0;
 const fakeFetch=async()=>{
  calls++;
  return Response.json({ok:true,environment:'preview',branch:'chore/hhba-capacity-smoke-20261208',
   commitSha:calls===1?stale:expected,mode:'v5-admission-do-smoke',readOnly:false,
   totalSlots:4,occupiedSlots:0,globalActiveLimit:4});
 };
 const result=await runV5AdmissionTest(options,{fetchImpl:fakeFetch,log:()=>{},settleMs:0,
  waitForDeployment:true,sleepImpl:async()=>{}});
 assert.equal(result.preview.commitSha,expected);
 assert.ok(calls>=5,'the smoke must re-check the deployed commit before any write stage');
});
test('all post-deploy probes wait through stale Pages edges before any write stage',async()=>{
 const expected='a'.repeat(40),stale='b'.repeat(40);
 const options={baseUrl:url,headers:{},stages:[],durationSeconds:3,plannedRequests:0,expectedCommitSha:expected};
 let calls=0;
 const fakeFetch=async()=>{
  calls++;
  const commitSha=calls===2?stale:expected;
  return Response.json({ok:true,environment:'preview',
   branch:'chore/hhba-capacity-smoke-20261208',commitSha,
   mode:'v5-admission-do-smoke',readOnly:false,totalSlots:4,occupiedSlots:0,globalActiveLimit:4});
 };
 const result=await runV5AdmissionTest(options,{fetchImpl:fakeFetch,log:()=>{},settleMs:0,
  waitForDeployment:true,sleepImpl:async()=>{}});
 assert.equal(result.preview.commitSha,expected);
 assert.ok(calls>=5,'the stale second edge must be retried before the three final probes complete');
});
test('P95 above five seconds fails acceptance even when every HTTP request succeeds',()=>{
 const base={invariantOk:true,failures:0,latencyMs:{p95:4999}};
 assert.equal(isStageAccepted(base),true);
 assert.equal(isStageAccepted({...base,latencyMs:{p95:5000}}),true);
 assert.equal(isStageAccepted({...base,latencyMs:{p95:5000.1}}),false);
 assert.equal(isStageAccepted({...base,failures:1}),false);
 assert.equal(isStageAccepted({...base,invariantOk:false}),false);
 assert.equal(isStageAccepted({...base,latencyMs:{p95:null}}),false);
});
test('Cloudflare Access headers must be configured as a pair',()=>{
 assert.throws(()=>accessHeaders({CF_ACCESS_CLIENT_ID:'id'}));
 assert.deepEqual(accessHeaders({CF_ACCESS_CLIENT_ID:'id',CF_ACCESS_CLIENT_SECRET:'secret'}),{
  'CF-Access-Client-Id':'id','CF-Access-Client-Secret':'secret'});
});
test('each stage releases four DO permits without extra persistent writes',async()=>{
 const calls=[];
 const fakeFetch=async(input,init={})=>{
  const headers={'Server-Timing':'hhba-edge;dur=12.3','cf-ray':'abc123-SJC','cf-cache-status':'DYNAMIC'};
  const path=new URL(input).pathname;
  if(init.method==='GET')return Response.json({ok:true,environment:'preview',
   branch:'chore/hhba-capacity-smoke-20261208',mode:'v5-admission-do-smoke',
   readOnly:false,totalSlots:4,occupiedSlots:0,globalActiveLimit:4,expectedAdmissions:4},{headers});
  const body=JSON.parse(init.body);
  if(body.action==='claim'){
   calls.push(body);
   const admitted=calls.filter(x=>x.run_id===body.run_id).length<=4;
   return Response.json({ok:true,outcome:admitted?'ADMITTED':'CAPACITY',admitted},{headers});
  }
  return Response.json({ok:true,released:4,remaining_occupied:0},{headers});
 };
 const options={baseUrl:url,headers:{},stages:[10],durationSeconds:3,plannedRequests:30};
 const result=await runV5AdmissionTest(options,{fetchImpl:fakeFetch,log:()=>{},settleMs:0});
 assert.equal(result.results.length,1);
 assert.ok(result.results[0].requests>=30&&result.results[0].requests<=40);
 assert.equal(result.results[0].admitted,4);
 assert.equal(result.results[0].capacityRejected,result.results[0].requests-4);
 assert.equal(result.results[0].invariantOk,true);
 assert.equal(result.results[0].cleanup.released,4);
 assert.equal(result.results[0].cleanup.remaining_occupied,0);
 assert.ok(result.results[0].maxInFlight>=1);
 assert.ok(result.results[0].serverLatencyMs.samples>0);
 assert.equal(result.results[0].serverLatencyMs.p95,12.3);
 assert.equal(result.results[0].serverLatencyMs.missingSamples,0);
 assert.equal(result.results[0].clientOutsideEdgeMs.samples,result.results[0].requests);
 assert.ok(result.results[0].clientOutsideEdgeMs.p95>=0);
 assert.equal(result.results[0].cfColoCounts.SJC,result.results[0].requests);
 assert.equal(result.results[0].cacheStatusCounts.DYNAMIC,result.results[0].requests);
});


test('network exceptions preserve sanitized cause details and client-side scheduling metrics',async()=>{
 const options={baseUrl:url,headers:{},stages:[10],durationSeconds:3,plannedRequests:30};
 const fakeFetch=async(input,init={})=>{
  if(init.method==='GET')return Response.json({ok:true,environment:'preview',
   branch:'chore/hhba-capacity-smoke-20261208',mode:'v5-admission-do-smoke',
   readOnly:false,totalSlots:4,occupiedSlots:0,globalActiveLimit:4});
  const body=JSON.parse(init.body);
  if(body.action==='claim'){
   const cause=Object.assign(new Error('socket hang up'),{code:'ECONNRESET'});
   throw new TypeError('fetch failed',{cause});
  }
  return Response.json({ok:true,released:0,remaining_occupied:0});
 };
 const result=await runV5AdmissionTest(options,{fetchImpl:fakeFetch,log:()=>{},settleMs:0});
 const stage=result.results[0];
 assert.ok(stage.failures>0);
 assert.equal(stage.errors['TypeError:ECONNRESET'],stage.failures);
 assert.equal(stage.errorSamples[0].name,'TypeError');
 assert.equal(stage.errorSamples[0].message,'fetch failed');
 assert.equal(stage.errorSamples[0].causeCode,'ECONNRESET');
 assert.equal(stage.errorSamples[0].causeMessage,'socket hang up');
 assert.equal(stage.requestStartLagMs.samples,stage.requests);
 assert.equal(stage.clientOutsideEdgeMs.samples,0);
});
