import test from 'node:test';
import assert from 'node:assert/strict';
import {V5AdmissionCoordinator} from './admission-do.mjs';

class MemoryKV{
 constructor(){this.values=new Map();this.writes=0;}
 get(key){const value=this.values.get(key);return value===undefined?undefined:structuredClone(value);}
 put(key,value){this.values.set(key,structuredClone(value));this.writes++;}
}
function fixture(limit='4'){
 const kv=new MemoryKV();
 const coordinator=new V5AdmissionCoordinator({storage:{kv}},{HHBA_V5_GLOBAL_ACTIVE_LIMIT:limit});
 return {kv,coordinator};
}
async function call(coordinator,body){
 const response=await coordinator.fetch(new Request('https://admission.internal/',{
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),
 }));
 return {status:response.status,data:await response.json()};
}
const id=n=>String(n).padStart(8,'0')+'-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

test('500 simultaneous claims admit exactly four and reject the rest without durable writes',async()=>{
 const {kv,coordinator}=fixture();
 const results=await Promise.all(Array.from({length:500},(_,i)=>call(coordinator,{
  action:'claim',task_id:id(i+1),lease:'lease:'+id(i+1),
 })));
 assert.ok(results.every(x=>x.status===200&&x.data.ok===true));
 assert.equal(results.filter(x=>x.data.outcome==='ADMITTED').length,4);
 assert.equal(results.filter(x=>x.data.outcome==='CAPACITY').length,496);
 assert.equal(kv.writes,4,'only the four permit transitions should be persisted');
 const status=await call(coordinator,{action:'status'});
 assert.deepEqual({total:status.data.totalSlots,occupied:status.data.occupiedSlots},{total:4,occupied:4});
});

test('claim is idempotent for the same task and lease after a retried request',async()=>{
 const {kv,coordinator}=fixture();
 const body={action:'claim',task_id:id(1),lease:'lease:'+id(1)};
 const first=await call(coordinator,body),second=await call(coordinator,body);
 assert.equal(first.data.outcome,'ADMITTED');
 assert.equal(second.data.outcome,'ADMITTED');
 assert.equal(second.data.idempotent,true);
 assert.equal(second.data.slot_id,first.data.slot_id);
 assert.equal(kv.writes,1);
});

test('requested admission limit must match the coordinator limit',async()=>{
 const {coordinator}=fixture('4');
 const response=await call(coordinator,{action:'claim',task_id:id(1),lease:'lease:'+id(1),limit:2});
 assert.equal(response.status,409);
 assert.equal(response.data.error,'V5_ADMISSION_LIMIT_MISMATCH');
 const accepted=await call(coordinator,{action:'claim',task_id:id(1),lease:'lease:'+id(1),limit:4});
 assert.equal(accepted.data.outcome,'ADMITTED');
});
test('a task cannot hold two permits under different lease owners',async()=>{
 const {kv,coordinator}=fixture();
 const first=await call(coordinator,{action:'claim',task_id:id(1),lease:'lease:first'});
 const duplicate=await call(coordinator,{action:'claim',task_id:id(1),lease:'lease:second'});
 assert.equal(first.data.outcome,'ADMITTED');
 assert.equal(duplicate.data.outcome,'CAPACITY');
 assert.equal(kv.writes,1);
});

test('renewal and release persist only actual lease transitions',async()=>{
 const {kv,coordinator}=fixture();
 const task_id=id(1),lease='lease:'+task_id;
 await call(coordinator,{action:'claim',task_id,lease});
 const renewed=await call(coordinator,{action:'renew',task_id,lease,ttl_ms:60000});
 assert.equal(renewed.data.renewed,true);
 const released=await call(coordinator,{action:'release',task_id,lease});
 assert.equal(released.data.released,true);
 const status=await call(coordinator,{action:'status'});
 assert.equal(status.data.occupiedSlots,0);
 assert.equal(kv.writes,3);
});

test('expired permits are pruned before the next admission decision',async()=>{
 const {kv,coordinator}=fixture();
 const originalNow=Date.now;let now=100000;
 Date.now=()=>now;
 try{
  const task_id=id(1),lease='lease:'+task_id;
  await call(coordinator,{action:'claim',task_id,lease,ttl_ms:30000});
  now+=30001;
  const status=await call(coordinator,{action:'status'});
  assert.equal(status.data.occupiedSlots,0);
  assert.equal(kv.writes,2);
 }finally{Date.now=originalNow;}
});

test('cleanup removes only leases under the exact synthetic run prefix',async()=>{
 const {kv,coordinator}=fixture();
 const runA='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const runB='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 await call(coordinator,{action:'claim',task_id:id(1),lease:'capacity-test:'+runA+':'+id(1)});
 await call(coordinator,{action:'claim',task_id:id(2),lease:'capacity-test:'+runB+':'+id(2)});
 const cleaned=await call(coordinator,{action:'cleanup',lease_prefix:'capacity-test:'+runA+':'});
 assert.equal(cleaned.data.released,1);
 assert.equal(cleaned.data.remaining_occupied,1);
 assert.equal(kv.writes,3);
});

test('invalid lease, cleanup scope and action fail closed',async()=>{
 const {coordinator}=fixture();
 assert.equal((await call(coordinator,{action:'claim',task_id:'bad',lease:'lease:bad'})).status,400);
 assert.equal((await call(coordinator,{action:'cleanup',lease_prefix:'all'})).status,400);
 assert.equal((await call(coordinator,{action:'unknown'})).status,400);
});


test('persisted permits survive coordinator reconstruction and remain exclusive',async()=>{
 const {kv,coordinator}=fixture('1');
 const task_id=id(41),lease='lease:'+task_id;
 const first=await call(coordinator,{action:'claim',task_id,lease});
 assert.equal(first.data.outcome,'ADMITTED');

 // A Durable Object can be evicted and reconstructed. Its SQLite-backed
 // storage must restore the active lease before another claim is admitted.
 const restarted=new V5AdmissionCoordinator({storage:{kv}},{HHBA_V5_GLOBAL_ACTIVE_LIMIT:'1'});
 const restored=await call(restarted,{action:'status'});
 assert.equal(restored.data.occupiedSlots,1);
 const blocked=await call(restarted,{action:'claim',task_id:id(42),lease:'lease:'+id(42)});
 assert.equal(blocked.data.outcome,'CAPACITY');

 const renewed=await call(restarted,{action:'renew',task_id,lease,ttl_ms:60000});
 assert.equal(renewed.data.renewed,true);
 const released=await call(restarted,{action:'release',task_id,lease});
 assert.equal(released.data.released,true);
 const afterRelease=await call(restarted,{action:'claim',task_id:id(42),lease:'lease:'+id(42)});
 assert.equal(afterRelease.data.outcome,'ADMITTED');
});

test('expired lease cannot be renewed after restart and its slot can be reused',async()=>{
 const {kv,coordinator}=fixture('1');
 const originalNow=Date.now;let now=200000;
 Date.now=()=>now;
 try{
  const task_id=id(51),lease='lease:'+task_id;
  await call(coordinator,{action:'claim',task_id,lease,ttl_ms:30000});
  const restarted=new V5AdmissionCoordinator({storage:{kv}},{HHBA_V5_GLOBAL_ACTIVE_LIMIT:'1'});
  now+=30001;
  const staleRenew=await call(restarted,{action:'renew',task_id,lease,ttl_ms:60000});
  assert.equal(staleRenew.data.renewed,false);
  const replacement=await call(restarted,{action:'claim',task_id:id(52),lease:'lease:'+id(52)});
  assert.equal(replacement.data.outcome,'ADMITTED');
  const status=await call(restarted,{action:'status'});
  assert.equal(status.data.occupiedSlots,1);
 }finally{Date.now=originalNow;}
});
