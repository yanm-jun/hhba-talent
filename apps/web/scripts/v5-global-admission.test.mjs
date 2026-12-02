import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {v5AdmissionEnabled,v5AdmissionLimit,v5AdmissionAcquire,v5AdmissionRenew,v5AdmissionRelease}
 from '../functions/_lib/v5-admission.js';
const migration=readFileSync(new URL('../d1/20261202_v5_global_admission.sql',import.meta.url),'utf8');
function fixture(limit='2'){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(migration);
 const db={prepare(sql){return {bind(...args){return {
  async run(){const r=sqlite.prepare(sql).run(...args);return {meta:{changes:Number(r.changes)}};}
 }}}}};
 return {sqlite,env:{HHBA_PNVS_AUTH_DB:db,HHBA_V5_ADMISSION_ENABLED:'1',HHBA_V5_GLOBAL_ACTIVE_LIMIT:limit}};
}
test('admission is off by default, and the limit fails closed on invalid configuration',()=>{
 assert.equal(v5AdmissionEnabled({}),false);
 assert.equal(v5AdmissionLimit({}),4);
 assert.throws(()=>v5AdmissionLimit({HHBA_V5_GLOBAL_ACTIVE_LIMIT:'65'}),/V5_ADMISSION_LIMIT_INVALID/);
 assert.throws(()=>v5AdmissionLimit({HHBA_V5_GLOBAL_ACTIVE_LIMIT:'0'}),/V5_ADMISSION_LIMIT_INVALID/);
 assert.throws(()=>v5AdmissionLimit({HHBA_V5_GLOBAL_ACTIVE_LIMIT:'4.5'}),/V5_ADMISSION_LIMIT_INVALID/);
});
test('concurrent users cannot claim more slots than capacity; releasing wakes the next',async()=>{
 const {sqlite,env}=fixture();
 const now=100000;
 const ids=Array.from({length:12},(_,i)=>({taskId:'task-'+i,lease:'lease-'+i}));
 const attempts=await Promise.all(ids.map(x=>v5AdmissionAcquire(env,x.taskId,x.lease,{now})));
 const granted=attempts.filter(Boolean);
 assert.equal(granted.length,2);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM hhba_v5_admission_slots WHERE lease_owner IS NOT NULL').get().n,2);
 assert.equal(await v5AdmissionRelease(env,granted[0]),true);
 const next=await v5AdmissionAcquire(env,'another-task','another-lease',{now});
 assert.ok(next);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM hhba_v5_admission_slots WHERE lease_owner IS NOT NULL').get().n,2);
 sqlite.close();
});
test('leases renew, expired slots recover, and old owners cannot release replacement leases',async()=>{
 const {sqlite,env}=fixture('1');
 const first=await v5AdmissionAcquire(env,'a','first',{now:100000,ttl:1000});
 assert.ok(first);
 assert.equal(await v5AdmissionRenew(env,first,{now:100500,ttl:1000}),true);
 assert.equal(await v5AdmissionAcquire(env,'b','second',{now:101000,ttl:1000}),null);
 const second=await v5AdmissionAcquire(env,'b','second',{now:101501,ttl:1000});
 assert.ok(second);
 assert.equal(await v5AdmissionRelease(env,first),false);
 assert.equal(await v5AdmissionRenew(env,first,{now:101502}),false);
 assert.equal(await v5AdmissionRelease(env,second),true);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM hhba_v5_admission_slots WHERE lease_owner IS NOT NULL').get().n,0);
 sqlite.close();
});
