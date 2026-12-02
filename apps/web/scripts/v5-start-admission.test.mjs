import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {v5StartAdmissionEnabled,v5StartAdmissionLimit,v5StartAdmissionAcquire,v5StartAdmissionRelease}
 from '../functions/_lib/v5-start-admission.js';
const migration=readFileSync(new URL('../d1/20261202_v5_start_admission.sql',import.meta.url),'utf8');
const tasks=readFileSync(new URL('../d1/20261129_v5_backend.sql',import.meta.url),'utf8');
const uuid=i=>'00000000-0000-4000-8000-'+i.toString(16).padStart(12,'0');
const owner=i=>i.toString(16).padStart(64,'0');
function fixture(limit='12'){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(tasks);sqlite.exec(migration);
 const db={prepare(q){return {bind(...args){return {
  async run(){const r=sqlite.prepare(q).run(...args);return {success:true,meta:{changes:Number(r.changes)}};},
  async first(){return sqlite.prepare(q).get(...args);}
 }}}}};
 return {sqlite,env:{HHBA_PNVS_AUTH_DB:db,HHBA_V5_START_ADMISSION_ENABLED:'1',HHBA_V5_MAX_PENDING_TASKS:limit}};
}
test('queue start guard is opt-in; invalid limits fail closed',async()=>{
 assert.equal(v5StartAdmissionEnabled({}),false);
 assert.equal(await v5StartAdmissionAcquire({},uuid(1),owner(1)),null);
 for(const limit of ['0','2001','1.5','bad']){
  assert.throws(()=>v5StartAdmissionLimit({HHBA_V5_MAX_PENDING_TASKS:limit}),/V5_START_ADMISSION_LIMIT_INVALID/);
 }
});
test('1000 concurrent paid starts atomically reserve only configured backlog, before payment',async()=>{
 const {sqlite,env}=fixture('20'),now=100000;
 const permits=await Promise.all(Array.from({length:1000},(_,i)=>
  v5StartAdmissionAcquire(env,uuid(i+1),owner(i+1),{now})));
 assert.equal(permits.filter(Boolean).length,20);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM hhba_v5_start_reservations').get().n,20);
 assert.equal(await v5StartAdmissionAcquire(env,uuid(9999),owner(9999),{now}),false);
 await v5StartAdmissionRelease(env,permits.find(Boolean));
 assert.ok(await v5StartAdmissionAcquire(env,uuid(9999),owner(9999),{now}));
 sqlite.close();
});
test('a RUNNING task counts against capacity without requiring an additional queue reservation',async()=>{
 const {sqlite,env}=fixture('2'),now=100000;
 sqlite.prepare('INSERT INTO hhba_v5_tasks(task_id,owner_hash,input_digest,created_at_ms,updated_at_ms,expires_at_ms) VALUES(?,?,?,?,?,?)')
  .run(uuid(10),owner(10),owner(11),now,now,now+1000000);
 const first=await v5StartAdmissionAcquire(env,uuid(20),owner(20),{now});
 assert.ok(first);
 assert.equal(await v5StartAdmissionAcquire(env,uuid(21),owner(21),{now}),false);
 assert.equal(await v5StartAdmissionRelease(env,first),true);
 sqlite.close();
});
test('same task/owner can reclaim lost response but another owner cannot steal admission',async()=>{
 const {sqlite,env}=fixture('1'),now=100000;
 const first=await v5StartAdmissionAcquire(env,uuid(1),owner(1),{now});
 assert.ok(first);
 const reused=await v5StartAdmissionAcquire(env,uuid(1),owner(1),{now});
 assert.equal(reused.reused,true);
 assert.equal(await v5StartAdmissionAcquire(env,uuid(1),owner(2),{now}),false);
 sqlite.close();
});
test('expired reservation no longer consumes a seat or blocks the same owner',async()=>{
 const {sqlite,env}=fixture('1');
 assert.ok(await v5StartAdmissionAcquire(env,uuid(1),owner(1),{now:100000}));
 assert.ok(await v5StartAdmissionAcquire(env,uuid(2),owner(1),{now:100000+10*60000+1}));
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM hhba_v5_start_reservations').get().n,1);
 sqlite.close();
});
test('backlog check happens before paid credit consumption and preserves retry key on busy',()=>{
 const source=readFileSync(new URL('../functions/api/match-v5/[[path]].js',import.meta.url),'utf8');
 const pos=source.indexOf('const admission=await v5StartAdmissionAcquire');
 const after=source.indexOf('await reserveV5PaidMatch(env,session.phone,taskId)',pos);
 assert.ok(pos>0&&after>pos);
 assert.match(source.slice(pos,after),/if\(admission===false\)return fail\('V5_QUEUE_BUSY',503\)/);
 assert.match(source.slice(after),/v5StartAdmissionRelease\(env,admission\)/);
 const client=readFileSync(new URL('../src/pages/V5TestPage.tsx',import.meta.url),'utf8');
 assert.match(client,/code==='V5_QUEUE_BUSY'/);
 assert.match(client,/没有扣除您的匹配额度/);
});
