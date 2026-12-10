import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequest,__resetCapacityAdmissionEdgeStateForTests} from '../functions/api/_ops/capacity-v5-admission.js';
import {V5AdmissionCoordinator} from '../../../services/match-background/admission-do.mjs';

const branch='chore/hhba-capacity-smoke-20261208';
const host='https://a1b2c3d4.hhba-talent.pages.dev';
class MemoryKV{
 constructor(){this.values=new Map();this.writes=0;}
 get(key){const value=this.values.get(key);return value===undefined?undefined:structuredClone(value);}
 put(key,value){this.values.set(key,structuredClone(value));this.writes++;}
}
function fixture(){
 __resetCapacityAdmissionEdgeStateForTests();
 const kv=new MemoryKV();
 const coordinator=new V5AdmissionCoordinator({storage:{kv}},{HHBA_V5_GLOBAL_ACTIVE_LIMIT:'4'});
 let serviceCalls=0;
 const service={fetch:request=>{serviceCalls++;return coordinator.fetch(request);}};
 const env={CF_PAGES_BRANCH:branch,HHBA_V5_ADMISSION_ENABLED:'1',HHBA_V5_MATCH_BACKGROUND:service,
  HHBA_PNVS_AUTH_DB:{prepare(){throw Error('D1 must not be touched by the DO smoke route');}}};
 return {kv,coordinator,env,get serviceCalls(){return serviceCalls;}};
}
const post=(body,env)=>onRequest({request:new Request(host+'/api/_ops/capacity-v5-admission',{
 method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),
}),env});
const id=n=>String(n).padStart(8,'0')+'-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

test('the synthetic DO route is invisible outside its dedicated preview branch and host',async()=>{
 const {env}=fixture();
 const wrongBranch=await onRequest({request:new Request(host+'/api/_ops/capacity-v5-admission'),env:{...env,CF_PAGES_BRANCH:'main'}});
 const wrongHost=await onRequest({request:new Request('https://hhba.work/api/_ops/capacity-v5-admission'),env});
 assert.equal(wrongBranch.status,404);
 assert.equal(wrongHost.status,404);
});

test('malformed preview request URL is caught and returned as a diagnostic 503, not an uncaught 1101',async()=>{
 const {env}=fixture();
 const response=await onRequest({request:{url:'not a valid URL',method:'POST'},env});
 assert.equal(response.status,503);
 assert.match(response.headers.get('server-timing')||'',/hhba-edge;dur=[0-9.]+/);
 const payload=await response.json();
 assert.equal(payload.error,'V5_ADMISSION_SMOKE_FAILED');
 assert.equal(payload.debug.phase,'preview_guard');
 assert.match(payload.debug.message,/Invalid URL/);
 assert.ok(payload.debug.stack.includes('previewOnly'));
});
test('preflight verifies the isolated four-permit DO coordinator is empty',async()=>{
 const {env}=fixture();
 const response=await onRequest({request:new Request(host+'/api/_ops/capacity-v5-admission'),env});
 assert.equal(response.status,200);
 assert.match(response.headers.get('server-timing')||'',/hhba-edge;dur=[0-9.]+/);
 const payload=await response.json();
 assert.equal(payload.mode,'v5-admission-do-smoke');
 assert.equal(payload.globalActiveLimit,4);
 assert.equal(payload.totalSlots,4);
 assert.equal(payload.occupiedSlots,0);
 const held=await post({action:'claim',run_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',request_id:id(1)},env);
 assert.equal(held.status,200);
 const busy=await onRequest({request:new Request(host+'/api/_ops/capacity-v5-admission'),env});
 assert.equal(busy.status,409);
});

test('300 concurrent synthetic requests admit exactly four and cleanup releases all four DO leases',async()=>{
 const {kv,env}=fixture();
 const run_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const responses=await Promise.all(Array.from({length:300},(_,i)=>post({
  action:'claim',run_id,request_id:id(i+1),
 },env)));
 assert.ok(responses.every(r=>r.status===200));
 const payloads=await Promise.all(responses.map(r=>r.json()));
 assert.equal(payloads.filter(x=>x.outcome==='ADMITTED').length,4);
 assert.equal(payloads.filter(x=>x.outcome==='CAPACITY').length,296);
 assert.equal(kv.writes,4,'rejected claims must not write to durable storage');
 const cleanup=await post({action:'cleanup',run_id},env);
 assert.equal(cleanup.status,200);
 const result=await cleanup.json();
 assert.equal(result.released,4);
 assert.equal(result.remaining_occupied,0);
 assert.equal(kv.writes,5,'one scoped cleanup write releases the four active permits');
});

test('edge coalescing bounds coordinator fan-in during a full-pool burst',async()=>{
 const fixtureData=fixture();
 const {kv,env}=fixtureData;
 const run_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const responses=await Promise.all(Array.from({length:500},(_,i)=>post({
  action:'claim',run_id,request_id:id(i+1000),
 },env)));
 assert.ok(responses.every(r=>r.status===200));
 const payloads=await Promise.all(responses.map(r=>r.json()));
 assert.equal(payloads.filter(x=>x.outcome==='ADMITTED').length,4);
 assert.equal(payloads.filter(x=>x.outcome==='CAPACITY'||x.edgeCached===true).length,496);
 assert.ok(fixtureData.serviceCalls<=9,'only the bounded first wave and at most one full-state probe should reach the authoritative DO');
 assert.equal(kv.writes,4,'edge rejections must not write durable storage');
 const cleanup=await post({action:'cleanup',run_id},env);
 const result=await cleanup.json();
 assert.equal(result.released,4);
 assert.equal(result.remaining_occupied,0);
 assert.equal(kv.writes,5);
});

test('cleanup is scoped to its run id and invalid requests fail closed',async()=>{
 const {env}=fixture();
 const runA='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const runB='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 const a=await post({action:'claim',run_id:runA,request_id:id(1)},env);
 const b=await post({action:'claim',run_id:runB,request_id:id(2)},env);
 assert.equal(a.status,200);
 assert.equal(b.status,200);
 const cleanup=await post({action:'cleanup',run_id:runA},env);
 const result=await cleanup.json();
 assert.equal(result.released,1);
 assert.equal(result.remaining_occupied,1,'the other run lease must remain untouched');
 const cleanupB=await post({action:'cleanup',run_id:runB},env);
 const resultB=await cleanupB.json();
 assert.equal(resultB.released,1);
 assert.equal(resultB.remaining_occupied,0);
 const invalid=await post({action:'claim',run_id:'not-a-uuid',request_id:id(3)},env);
 assert.equal(invalid.status,400);
});

test('missing DO service binding fails closed without falling back to D1',async()=>{
 const response=await onRequest({request:new Request(host+'/api/_ops/capacity-v5-admission'),env:{
  CF_PAGES_BRANCH:branch,HHBA_V5_ADMISSION_ENABLED:'1',
  HHBA_PNVS_AUTH_DB:{prepare(){throw Error('unexpected D1 fallback');}},
 }});
 assert.equal(response.status,503);
});
