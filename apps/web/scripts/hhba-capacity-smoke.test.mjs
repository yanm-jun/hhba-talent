import test from 'node:test';
import assert from 'node:assert/strict';
import {
 CAPACITY_TEST_BRANCH,SAFE_TARGETS,accessHeaders,parseOptions,runCapacityTest,validatePreviewUrl,
} from './hhba-capacity-smoke.mjs';
import { onRequestGet as capacityMarker } from '../functions/api/_ops/capacity-test.js';
import { onRequestGet as capacityDbProbe } from '../functions/api/_ops/capacity-db-test.js';
import { onRequestGet as capacityJdRead } from '../functions/api/_ops/capacity-jd-read.js';

const preview='https://a1b2c3d4.hhba-talent.pages.dev';
const env={};

test('only the dedicated Pages preview host family is accepted',()=>{
 assert.equal(validatePreviewUrl(preview).hostname,'a1b2c3d4.hhba-talent.pages.dev');
 assert.equal(validatePreviewUrl('https://chore-hhba-capacity-smoke-20261208.hhba-talent.pages.dev').hostname,'chore-hhba-capacity-smoke-20261208.hhba-talent.pages.dev');
 for(const url of [
  'https://hhba.work',
  'https://www.hhba.work',
  'https://hhba-talent.pages.dev',
  'https://hhba.com.cn',
  'https://other-project.pages.dev',
  'http://a1b2c3d4.hhba-talent.pages.dev',
  'https://user:pass@a1b2c3d4.hhba-talent.pages.dev',
  'https://a1b2c3d4.hhba-talent.pages.dev/api',
  'https://a1b2c3d4.hhba-talent.pages.dev/?x=1',
 ])assert.throws(()=>validatePreviewUrl(url));
});

test('default test plan is read-only and excludes the 300-user stage',()=>{
 const options=parseOptions(['--url',preview],env);
 assert.deepEqual(options.stages,[10,50,100]);
 assert.equal(options.durationSeconds,5);
 assert.equal(options.plannedRequests,800);
 assert.deepEqual(options.headers,{});
});

test('300-user stage requires explicit confirmation',()=>{
 assert.throws(()=>parseOptions(['--url',preview,'--stages','10,50,100,300'],env),/confirm-300/);
 const options=parseOptions(['--url',preview,'--stages','10,50,100,300','--confirm-300'],env);
 assert.deepEqual(options.stages,[10,50,100,300]);
 assert.equal(options.plannedRequests,2300);
});

test('load plan rejects duplicate, descending, unsupported, and oversized stages',()=>{
 assert.throws(()=>parseOptions(['--url',preview,'--stages','10,10'],env));
 assert.throws(()=>parseOptions(['--url',preview,'--stages','50,10'],env));
 assert.throws(()=>parseOptions(['--url',preview,'--stages','500'],env));
 assert.throws(()=>parseOptions(['--url',preview,'--duration','16'],env));
 assert.throws(()=>parseOptions(['--url',preview,'--duration','2'],env));
});

test('Access service token must be supplied as a complete pair',()=>{
 assert.throws(()=>accessHeaders({CF_ACCESS_CLIENT_ID:'id'}),/required together/);
 assert.deepEqual(accessHeaders({CF_ACCESS_CLIENT_ID:'id',CF_ACCESS_CLIENT_SECRET:'secret'}),{
  'CF-Access-Client-Id':'id','CF-Access-Client-Secret':'secret',
 });
});

test('preview marker is visible only on the dedicated branch and Pages preview host',async()=>{
 const request=new Request('https://a1b2c3d4.hhba-talent.pages.dev/api/_ops/capacity-test');
 const previewResponse=await capacityMarker({request,env:{CF_PAGES_BRANCH:CAPACITY_TEST_BRANCH}});
 assert.equal(previewResponse.status,200);
 const marker=await previewResponse.json();
 assert.equal(marker.readOnly,true);
 assert.ok(marker.allowedPaths.includes('/api/_ops/capacity-db-test'));
 assert.ok(marker.allowedPaths.includes('/api/_ops/capacity-jd-read'));
 const production=await capacityMarker({request:new Request('https://hhba.work/api/_ops/capacity-test'),env:{CF_PAGES_BRANCH:'main'}});
 assert.equal(production.status,404);
 const wrongBranch=await capacityMarker({request,env:{CF_PAGES_BRANCH:'feature/other'}});
 assert.equal(wrongBranch.status,404);
});

test('preview D1 probe executes a read-only count on the staging binding only',async()=>{
 const statements=[];
 const db={prepare(sql){statements.push(sql);return {first:async()=>({slots:64})};}};
 const request=new Request('https://a1b2c3d4.hhba-talent.pages.dev/api/_ops/capacity-db-test');
 const response=await capacityDbProbe({request,env:{CF_PAGES_BRANCH:CAPACITY_TEST_BRANCH,HHBA_PNVS_AUTH_DB:db}});
 assert.equal(response.status,200);
 const payload=await response.json();
 assert.equal(payload.database,'preview-staging');
 assert.equal(payload.slots,64);
 assert.match(statements[0],/^SELECT COUNT\(\*\)/i);
 assert.doesNotMatch(statements[0],/\b(INSERT|UPDATE|DELETE|REPLACE)\b/i);
 const production=await capacityDbProbe({request:new Request('https://hhba.work/api/_ops/capacity-db-test'),env:{CF_PAGES_BRANCH:'main',HHBA_PNVS_AUTH_DB:db}});
 assert.equal(production.status,404);
});

test('only fixed public and preview-staging GET targets are included; no paid or mutation endpoints',()=>{
 assert.deepEqual(SAFE_TARGETS.map(x=>x.path),['/','/api/public/homepage','/api/metrics/public','/api/_ops/capacity-db-test','/api/_ops/capacity-jd-read']);
 assert.equal(CAPACITY_TEST_BRANCH,'chore/hhba-capacity-smoke-20261208');
 assert.ok(SAFE_TARGETS.every(x=>!/match|resume|payment|order|credit|admin|start|write|delete/i.test(x.path)));
});


test('empty but valid staging admission table is a successful read',async()=>{
 const db={prepare(){return {first:async()=>({slots:0})};}};
 const request=new Request('https://a1b2c3d4.hhba-talent.pages.dev/api/_ops/capacity-db-test');
 const response=await capacityDbProbe({request,env:{CF_PAGES_BRANCH:CAPACITY_TEST_BRANCH,HHBA_PNVS_AUTH_DB:db}});
 assert.equal(response.status,200);
 assert.equal((await response.json()).slots,0);
});

test('preview D1 probe fails closed when staging binding or schema is unavailable',async()=>{
 const request=new Request('https://a1b2c3d4.hhba-talent.pages.dev/api/_ops/capacity-db-test');
 const missing=await capacityDbProbe({request,env:{CF_PAGES_BRANCH:CAPACITY_TEST_BRANCH}});
 assert.equal(missing.status,503);
 const brokenDb={prepare(){return {first:async()=>{throw new Error('no schema');}};}};
 const broken=await capacityDbProbe({request,env:{CF_PAGES_BRANCH:CAPACITY_TEST_BRANCH,HHBA_PNVS_AUTH_DB:brokenDb}});
 assert.equal(broken.status,503);
});

test('failed preflight stops before any load requests',async()=>{
 let calls=0;
 const fakeFetch=async()=>{
  calls++;
  return Response.json({
   ok:true,environment:'preview',branch:'wrong-branch',readOnly:true,
   allowedPaths:SAFE_TARGETS.map(x=>x.path),
  });
 };
 await assert.rejects(
  runCapacityTest({baseUrl:new URL(preview).origin,headers:{},stages:[10],durationSeconds:0.05},{fetchImpl:fakeFetch,log:()=>{}}),
  /not the dedicated read-only HHBA capacity-test preview/
 );
 assert.equal(calls,1);
});

test('HTTP 5xx at the first stage stops all higher concurrency stages',async()=>{
 let calls=0;
 const fakeFetch=async input=>{
  calls++;
  const path=new URL(input).pathname;
  if(path==='/api/_ops/capacity-test'){
   return Response.json({
    ok:true,environment:'preview',branch:CAPACITY_TEST_BRANCH,readOnly:true,
    allowedPaths:SAFE_TARGETS.map(x=>x.path),
   });
  }
  return new Response('upstream failure',{status:500});
 };
 const result=await runCapacityTest({
  baseUrl:new URL(preview).origin,headers:{},stages:[5,10],durationSeconds:0.05,
 },{fetchImpl:fakeFetch,log:()=>{}});
 assert.equal(result.results.length,1);
 assert.equal(result.results[0].concurrency,5);
 assert.equal(result.results[0].failures,5);
 assert.equal(result.results[0].statusCounts[500],5);
 assert.equal(calls,6);
});


test('public JD read probe uses D1 Sessions API and returns replica telemetry only',async()=>{
 const sqls=[];
 const db={
  withSession(mode){
   assert.equal(mode,'first-unconstrained');
   return {prepare(sql){
    sqls.push(sql);
    return {all:async()=>({
     results:[{enterprise:'Example employer',recruitment_url:'https://careers.example/jobs'}],
     meta:{served_by_region:'APAC',served_by_primary:false,timings:{sql_duration_ms:0.5},rows_read:24},
    })};
   }};
  }
 };
 const request=new Request('https://a1b2c3d4.hhba-talent.pages.dev/api/_ops/capacity-jd-read');
 const response=await capacityJdRead({request,env:{CF_PAGES_BRANCH:CAPACITY_TEST_BRANCH,HHBA_JOB_JD_DB:db}});
 assert.equal(response.status,200);
 const payload=await response.json();
 assert.equal(payload.database,'preview-public-jd');
 assert.equal(payload.rows,1);
 assert.equal(payload.servedByRegion,'APAC');
 assert.equal(payload.servedByPrimary,false);
 assert.match(sqls[0],/^SELECT/i);
 assert.doesNotMatch(sqls[0],/\\b(INSERT|UPDATE|DELETE|REPLACE)\\b/i);
 const production=await capacityJdRead({request:new Request('https://hhba.work/api/_ops/capacity-jd-read'),env:{CF_PAGES_BRANCH:'main',HHBA_JOB_JD_DB:db}});
 assert.equal(production.status,404);
});
