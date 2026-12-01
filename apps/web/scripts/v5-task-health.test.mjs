import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {readV5TaskHealth} from '../functions/_lib/v5-task-health.js';
const schema=readFileSync(new URL('../d1/20261129_v5_backend.sql',import.meta.url),'utf8');
const progress=readFileSync(new URL('../d1/20261202_v5_delivery_observability.sql',import.meta.url),'utf8');
const now=Date.parse('2026-12-01T12:00:00Z');
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(schema);db.exec(progress);
 const insert=db.prepare('INSERT INTO hhba_v5_tasks(task_id,owner_hash,state,phase,input_digest,created_at_ms,updated_at_ms,expires_at_ms,last_error_code,failure_streak,lease_owner,lease_until_ms) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
 const add=(id,state,phase,createdAgo,updatedAgo,expiresAgo,error=null,failures=0,leaseExpired=false)=>{
  const owner=id.repeat(64),taskId='00000000-0000-4000-8000-'+String(id).repeat(12);
  insert.run(taskId,owner,state,phase,'a'.repeat(64),now-createdAgo*60000,now-updatedAgo*60000,now+expiresAgo*60000,error,failures,leaseExpired?'b'.repeat(64):null,leaseExpired?now-1000:0);
 };
 add('1','RUNNING','REPORT',40,20,300,'AI_V5_PROVIDER_RATE_LIMIT',2,true);
 add('2','RUNNING','SEARCH',8,2,700);
 add('3','COMPLETE','COMPLETE',90,5,500);
 add('4','CANCELLED','CANCELLED',95,6,500);
 add('5','RUNNING','REPORT',1500,1400,-20);
 db.prepare('INSERT INTO hhba_v5_delivery_observability VALUES(?,?,?)').run('00000000-0000-4000-8000-'+'3'.repeat(12),21,now-500);
 db.prepare('INSERT INTO hhba_v5_delivery_observability VALUES(?,?,?)').run('00000000-0000-4000-8000-'+'4'.repeat(12),7,now-700);
 const cloud={
  prepare(sql){
   return {
    bind(...params){
     return {
      async all(){return {results:db.prepare(sql).all(...params)};}
     };
    }
   };
  }
 };
 return {db,cloud};
}
test('V5 health aggregates actual anonymous task state with no private payload',async()=>{
 const {db,cloud}=fixture();
 const x=await readV5TaskHealth(cloud,'2026-11-30','2026-12-01',{now});
 assert.equal(x.quality,'collected');
 assert.deepEqual({observed:x.summary.observedTasks,active:x.summary.activeTasks,complete:x.summary.completedTasks,cancelled:x.summary.cancelledTasks,expired:x.summary.expiredRunningTasks,stale:x.summary.noProgress15m,leases:x.summary.expiredLeases,recovering:x.summary.recoveringTasks},{observed:5,active:2,complete:1,cancelled:1,expired:1,stale:1,leases:1,recovering:1});
 assert.equal(x.lastErrors[0].code,'AI_V5_PROVIDER_RATE_LIMIT');
 assert.ok(!JSON.stringify(x).includes('00000000-0000-4000'));
 assert.ok(!JSON.stringify(x).includes('owner_hash'));
 assert.equal(x.summary.averageCompletedMs,85*60000);
 assert.equal(x.summary.completed21Tasks,1);
 assert.equal(x.summary.tasksWithReports,2);
 assert.equal(x.summary.cancelledWithReports,1);
 assert.equal(x.summary.completedWithoutDeliveryTelemetry,0);
 db.close();
});
test('V5 metadata source is explicit about not knowing actual AI failure rate or full report delivery',async()=>{
 const {db,cloud}=fixture();
 assert.equal((await readV5TaskHealth(cloud,'2026-12-02','2026-12-03',{now})).quality,'no_records');
 assert.equal((await readV5TaskHealth(null,'2026-12-01','2026-12-01',{now})).quality,'unavailable');
 assert.equal((await readV5TaskHealth(cloud,'wrong','2026-12-01',{now})).quality,'unavailable');
 const api=readFileSync(new URL('../functions/api/admin/metrics.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../../admin-preview/index.html',import.meta.url),'utf8');
 const js=readFileSync(new URL('../../admin-preview/dashboard.js',import.meta.url),'utf8');
 assert.ok(api.includes('await verifyAdmin(request,env)'));
 assert.ok(api.includes('v5TaskHealth:await readV5TaskHealth'));
 assert.ok(html.includes('id="v5-task-health-details"'));
 assert.ok(js.includes('renderV5TaskHealth()'));
 db.close();
});
