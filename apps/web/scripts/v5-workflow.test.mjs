import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {driveV5Background,callV5Step} from '../../../services/match-background/runner-v5.mjs';
const ticket='a'.repeat(64),id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
test('V5 Workflow invokes the private Pages step and persists progress one invocation at a time',async()=>{
 const output=[{status:'CONTINUE',qualified_reports:1},{status:'CONTINUE',qualified_reports:2},{status:'COMPLETE',qualified_reports:20}];
 let called=0,waited=0;
 const fetcher=async(url,req)=>{
  assert.equal(url,'https://hhba.work/api/match-v5/background-step');
  assert.equal(req.redirect,'manual');
  const body=JSON.parse(req.body);assert.equal(body.ticket,ticket);assert.equal(body.task_id,id);
  return new Response(JSON.stringify(output[called++]),{status:200});
 };
 const step={
  async do(label,opts,fn){assert.match(label,/v5-single-durable-job/);assert.ok(opts.retries.limit>=1);return fn();},
  async sleep(){waited++;}
 };
 const result=await driveV5Background(step,ticket,id,fetcher,{maxSteps:10});
 assert.equal(result.status,'COMPLETE');assert.equal(result.qualified_reports,20);
 assert.equal(called,3);assert.equal(waited,2);
});
test('V5 Workflow can target a dedicated Preview origin while production keeps its default',async()=>{
 const preview='https://preview-branch.hhba-talent.pages.dev';
 let called='';
 const result=await callV5Step(async(url,init)=>{
  called=url;assert.equal(init.redirect,'manual');
  return Response.json({status:'CONTINUE',qualified_reports:1});
 },ticket,id,{apiBaseUrl:preview});
 assert.equal(called,preview+'/api/match-v5/background-step');
 assert.equal(result.status,'CONTINUE');
 const invalid=await callV5Step(async()=>{throw Error('must not call an invalid origin');},
  ticket,id,{apiBaseUrl:'http://preview-branch.hhba-talent.pages.dev'});
 assert.equal(invalid.error,'V5_API_ORIGIN_INVALID');
});
test('V5 Workflow idles on genuine backoff without making more paid model requests',async()=>{
 let count=0,sleeps=[];
 const step={async do(_name,_opts,fn){return fn();},async sleep(_name,delay){sleeps.push(delay);}};
 const result=await driveV5Background(step,ticket,id,async()=>{
  count++;return new Response(JSON.stringify({status:'WAIT',reason:'SOURCE_BACKOFF',retry_after:180}),{status:200});
 },{maxSteps:2,rollover:async()=>true});
 assert.equal(result.status,'ROLLED_OVER');assert.equal(count,2);
 assert.deepEqual(sleeps,['180 seconds','180 seconds']);
});
test('V5 capacity saturation uses growing, bounded per-task delays without retry stampedes',async()=>{
 const delays=[];
 const step={async do(_name,_opts,fn){return fn();},async sleep(_name,value){delays.push(Number.parseInt(value,10));}};
 const result=await driveV5Background(step,ticket,id,async()=>
  Response.json({status:'WAIT',reason:'CAPACITY',retry_after:20}),
  {maxSteps:4,rollover:async()=>true});
 assert.equal(result.status,'ROLLED_OVER');
 assert.equal(delays.length,4);
 assert.ok(delays[0]>=20&&delays[0]<=36);
 assert.ok(delays[1]>=40&&delays[1]<=56);
 assert.ok(delays[2]>=80&&delays[2]<=96);
 assert.ok(delays[3]>=160&&delays[3]<=176);
 assert.ok(delays.every(x=>x<=196));
});
test('genuine source backoff remains distinct from capacity waiting',async()=>{
 const delays=[];
 const step={async do(_name,_opts,fn){return fn();},async sleep(_name,value){delays.push(value);}};
 await driveV5Background(step,ticket,id,async()=>Response.json({status:'WAIT',reason:'SOURCE_BACKOFF',retry_after:70}),
  {maxSteps:2,rollover:async()=>true});
 assert.deepEqual(delays,['70 seconds','70 seconds']);
});
test('V5 Workflow never treats 503, redirects or malformed replies as report completion',async()=>{
 assert.equal((await callV5Step(async()=>new Response('',{status:503}),ticket,id)).status,'RETRY');
 assert.equal((await callV5Step(async()=>new Response('',{status:302}),ticket,id)).status,'FAILED');
 assert.equal((await callV5Step(async()=>new Response('not-json',{status:200}),ticket,id)).status,'RETRY');
 assert.equal((await callV5Step(async()=>{throw Error('network')},ticket,id)).status,'RETRY');
});
test('V4 stays intact while V5 receives an isolated internal capability route',()=>{
 const worker=readFileSync(new URL('../../../services/match-background/worker.mjs',import.meta.url),'utf8');
 const page=readFileSync(new URL('../functions/api/match-v5/[[path]].js',import.meta.url),'utf8');
 assert.match(worker,/event\.payload\?\.mode==='v5'/);
 assert.match(worker,/driveBackgroundMatch\(step,event\.payload\.ticket,fetch/);
 assert.match(worker,/url\.pathname==='\/v5\/start'/);
 assert.match(page,/sessionOfBearer/);
 assert.match(page,/v5Owner\(env,session\.phone\)/);
 assert.match(page,/secureEqual\(body\.ticket,expected\)/);
 assert.match(page,/v5Cancel\(env,body\.task_id,owner\)/);
 assert.match(page,/if\(!ENABLED\(env\)\)return fail\('V5_DISABLED',503\)/);
 assert.match(page,/background_driver_ready:await driverReady\(env\)/);
 assert.match(page,/if\(!await driverReady\(env\)\)return fail\('V5_BACKGROUND_NOT_READY',503\)/,
  'a configured binding alone cannot authorize a new costly V5 task');
});

test('isolated Preview backend uses a dedicated private Worker and exact Pages Preview host allowlist',()=>{
 const worker=readFileSync(new URL('../../../services/match-background/worker-v5-preview.mjs',import.meta.url),'utf8');
 const page=readFileSync(new URL('../functions/api/match-v5/[[path]].js',import.meta.url),'utf8');
 assert.match(worker,/HHBA_V5_API_BASE_URL/);
 assert.match(worker,/MATCH_REGISTRY/);
 assert.match(worker,/MatchBackgroundPreviewWorkflow/);
 assert.match(worker,/url\.origin!=='https:\/\/hhba-internal\.invalid'/);
 assert.doesNotMatch(worker,/match-v4\/background-step/);
 assert.match(page,/HHBA_V5_MATCH_BACKGROUND/);
 assert.match(page,/HHBA_V5_ALLOWED_HOSTS/);
});
test('rollover exhaustion errors instead of silently marking a running user task complete',async()=>{
 let rolled=0;
 const step={async do(_name,_config,fn){return fn();},async sleep(){}};
 await assert.rejects(
  driveV5Background(step,ticket,id,async()=>Response.json({status:'CONTINUE'}),
   {maxSteps:1,rollover:async()=>{rolled++;return false;}}),
  /V5_ROLLOVER_RETRY/
 );
 assert.equal(rolled,1);
});
test('watchdog recognizes an older V5 RECOVERY_REQUIRED completion as recoverable',()=>{
 const worker=readFileSync(new URL('../../../services/match-background/runner.mjs',import.meta.url),'utf8');
 assert.match(worker,/RECOVERY_REQUIRED/);
});
