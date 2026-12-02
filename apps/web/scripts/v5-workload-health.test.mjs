import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {readV5WorkloadHealth} from '../functions/_lib/v5-workload-health.js';
const taskSql=readFileSync(new URL('../d1/20261129_v5_backend.sql',import.meta.url),'utf8');
const startSql=readFileSync(new URL('../d1/20261202_v5_start_admission.sql',import.meta.url),'utf8');
const throttleSql=readFileSync(new URL('../d1/20261202_v5_provider_backpressure.sql',import.meta.url),'utf8');
const owner=n=>n.toString(16).padStart(64,'0');
const task=n=>'00000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
function fixture(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(taskSql);sqlite.exec(startSql);sqlite.exec(throttleSql);
 const db={prepare(sql){return {
  async first(){return sqlite.prepare(sql).get()},
  bind(...args){return {async first(){return sqlite.prepare(sql).get(...args)}}}
 }}};
 const env={HHBA_V5_START_ADMISSION_ENABLED:'1',HHBA_V5_MAX_PENDING_TASKS:'24'};
 return {sqlite,db,env};
}
function insertTask(sqlite,n,{state='RUNNING',leaseUntil=0,expires,created}){
 const leased=leaseUntil>0?'lease-'+n:null;
 sqlite.prepare('INSERT INTO hhba_v5_tasks(task_id,owner_hash,input_digest,state,phase,lease_owner,lease_until_ms,created_at_ms,updated_at_ms,expires_at_ms) VALUES(?,?,?,?,?,?,?,?,?,?)')
 .run(task(n),owner(n),owner(999),state,state==='COMPLETE'?'COMPLETE':'SEARCH',
  leased,leaseUntil,created,created,expires);
}
test('admin sees only real aggregate running, unleased, near-expiry and provider pressure',async()=>{
 const {sqlite,db,env}=fixture(),now=100000000;
 insertTask(sqlite,1,{leaseUntil:now+60000,expires:now+3600000,created:now-3600000});
 insertTask(sqlite,2,{expires:now+3*3600000,created:now-2*3600000});
 insertTask(sqlite,3,{expires:now-10,created:now-4*3600000});
 insertTask(sqlite,4,{state:'COMPLETE',expires:now+3600000,created:now-1000});
 sqlite.prepare('INSERT INTO hhba_v5_start_reservations VALUES(?,?,?)').run(task(21),owner(21),now+30000);
 sqlite.prepare('INSERT INTO hhba_v5_start_reservations VALUES(?,?,?)').run(task(22),owner(22),now-30000);
 sqlite.prepare('UPDATE hhba_v5_provider_backpressure SET blocked_until_ms=? WHERE id=1').run(now+90000);
 const r=await readV5WorkloadHealth(db,env,{now});
 assert.equal(r.quality,'collected');
 assert.equal(r.runningTasks,2);
 assert.equal(r.leasedTasks,1);
 assert.equal(r.unleasedTasks,1);
 assert.equal(r.expiredRunningTasks,1);
 assert.equal(r.atRiskWithin2h,1);
 assert.equal(r.oldestRunningAgeMs,2*3600000);
 assert.equal(r.earliestExpiryInMs,3600000);
 assert.equal(r.pendingStartReservations,1);
 assert.equal(r.providerCooldownMs,90000);
 assert.equal(r.admissionEnabled,true);
 assert.equal(r.maxPendingTasks,24);
 const rendered=JSON.stringify(r);
 assert.equal(rendered.includes(task(1)),false);
 assert.equal(rendered.includes(owner(1)),false);
 assert.equal(rendered.includes('lease-1'),false);
 sqlite.close();
});
test('missing migration cannot masquerade as zero tasks, and configuration errors are visible',async()=>{
 const {sqlite,db,env}=fixture();
 sqlite.exec('DROP TABLE hhba_v5_start_reservations');
 const missing=await readV5WorkloadHealth(db,env,{now:10000000});
 assert.equal(missing.quality,'unavailable');
 assert.equal(missing.runningTasks,null);
 env.HHBA_V5_MAX_PENDING_TASKS='-1';
 const bad=await readV5WorkloadHealth(db,env,{now:10000000});
 assert.equal(bad.quality,'invalid_configuration');
 sqlite.close();
});
test('admin route requires existing authenticated admin and adds private aggregate only',()=>{
 const route=readFileSync(new URL('../functions/api/admin/metrics.js',import.meta.url),'utf8');
 const dashboard=readFileSync(new URL('../../../admin-preview/dashboard.js',import.meta.url),'utf8');
 assert.match(route,/verifyAdmin\(request,env\)/);
 assert.match(route,/v5WorkloadHealth:await readV5WorkloadHealth/);
 for(const key of ['runningTasks','unleasedTasks','atRiskWithin2h','providerCooldownMs','pendingStartReservations'])
  assert.ok(dashboard.includes('backlog.'+key),'dashboard missing '+key);
});
