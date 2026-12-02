import test from 'node:test';
import assert from 'node:assert/strict';
import {scheduleV5Background} from '../functions/api/match-v5/[[path]].js';
import {v5Call} from '../functions/_lib/v5-provider.js';
import {v5EventStream} from '../functions/_lib/v5-events.js';

const taskId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const row={task_id:taskId,owner_hash:'anonymous-owner-hash'};
const secret='v5-resilience-tests-only-long-key-not-a-production-secret';

test('a lost Workflow acknowledgement retries one signed instance without a second paid task',async()=>{
 const payloads=[],delays=[];
 let called=0;
 const env={HHBA_V5_STORAGE_SECRET:secret,HHBA_MATCH_BACKGROUND:{
  async fetch(_url,init){
   payloads.push(JSON.parse(init.body));called++;
   if(called===1)throw Error('transport interruption');
   return Response.json({ok:true,reused:true});
  }
 }};
 const started=await scheduleV5Background(env,row,{wait:async ms=>{delays.push(ms);}});
 assert.equal(started,true);
 assert.equal(called,2);
 assert.deepEqual(payloads[0],payloads[1]);
 assert.equal(payloads[0].task_id,taskId);
 assert.equal(payloads[0].ticket.length,64);
 assert.equal(delays.length,1);
 assert.ok(delays[0]>=150&&delays[0]<=220);
});

test('permanent invalid background route does not repeat a rejected start',async()=>{
 let calls=0;
 const env={HHBA_V5_STORAGE_SECRET:secret,HHBA_MATCH_BACKGROUND:{
  async fetch(){calls++;return new Response('invalid',{status:403});}
 }};
 assert.equal(await scheduleV5Background(env,row,{wait:async()=>{}}),false);
 assert.equal(calls,1);
});

test('three temporary failures fail closed while keeping stable signed operation',async()=>{
 const calls=[];
 const env={HHBA_V5_STORAGE_SECRET:secret,HHBA_MATCH_BACKGROUND:{
  async fetch(_url,init){calls.push(JSON.parse(init.body));return new Response('',{status:503});}
 }};
 assert.equal(await scheduleV5Background(env,row,{wait:async()=>{}}),false);
 assert.equal(calls.length,3);
 assert.deepEqual(calls[0],calls[2]);
});

test('many idle SSE viewers use a bounded D1 check interval while still detecting changes',async()=>{
 const waits=[];
 let reads=0;
 const response=v5EventStream({},taskId,'owner',{
  since:2,priorState:'RUNNING',priorPhase:'REPORT',maxChecks:4,
  read:async()=>{reads++;return {revision:2,state:'RUNNING',phase:'REPORT'};},
  wait:async ms=>{waits.push(ms);}
 });
 await response.text();
 assert.equal(reads,4);
 assert.deepEqual(waits,[2400,2400,2400,2400]);
});

test('lost executor lease aborts its upstream model request and does not record success',async()=>{
 const abort=new AbortController(),env={HHBA_MATCH_OPENAI_API_KEY:'test-credential-sufficiently-long'};
 let outboundSignal=null;
 await assert.rejects(()=>v5Call(env,{input:'test'},'resume-profile',{
  signal:abort.signal,
  fetcher:async(_url,opts)=>{
   outboundSignal=opts.signal;
   abort.abort();
   throw new DOMException('aborted','AbortError');
  }
 }),e=>e?.code==='V5_LEASE_LOST');
 assert.equal(outboundSignal.aborted,true);
});
